package com.medidispatch.service.api;

import com.jayway.jsonpath.JsonPath;
import com.medidispatch.service.auth.AuthTest;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * My people (step 4) over HTTP: invites to numbers with and without an account, sharing cut on the server, and
 * leaving.
 */
@SpringBootTest(properties = "medidispatch.security.codes-per-address-hour=1000")
@AutoConfigureMockMvc
@Import({TestDatabaseConfig.class, AuthTest.CatchCodes.class})
class CircleTest {

    private static final String ME = """
            {"name": "%s", "dateOfBirth": "1957-03-14", "sex": "FEMALE", "bloodGroup": "O+",
             "home": {"latitude": 12.94, "longitude": 77.57}, "allergies": ["Sulfa drugs"], "conditions": ["COPD"],
             "insuranceProvider": "Star Health", "insurancePolicy": "P-884421"}""";

    @Autowired
    private MockMvc http;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private com.medidispatch.service.DispatchService service;

    private record Member(String phone, String token, String id) {}

    private static String newPhone() {
        return "7" + (100000000 + ThreadLocalRandom.current().nextInt(899999999));
    }

    private String tokenFor(String phone) throws Exception {
        http.perform(post("/api/auth/code").contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\": \"" + phone + "\"}")).andExpect(status().isAccepted());
        String answer = http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"" + phone + "\", \"code\": \"" + AuthTest.CatchCodes.SENT.get(phone) + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.token");
    }

    private Member member(String name) throws Exception {
        return signUp(newPhone(), name);
    }

    private Member signUp(String phone, String name) throws Exception {
        String answer = http.perform(post("/api/me").header("Authorization", "Bearer " + tokenFor(phone))
                        .contentType(MediaType.APPLICATION_JSON).content(ME.formatted(name)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return new Member(phone, JsonPath.read(answer, "$.token"), JsonPath.read(answer, "$.patientId"));
    }

    private ResultActions as(Member m, org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder r)
            throws Exception {
        return http.perform(r.header("Authorization", "Bearer " + m.token()).contentType(MediaType.APPLICATION_JSON));
    }

    private String invite(Member from, String phone, boolean record) throws Exception {
        String answer = as(from, post("/api/me/invites").content(
                "{\"phone\": \"" + phone + "\", \"location\": true, \"record\": " + record + ", \"insurance\": false}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.id");
    }

    private void accept(Member m, String invite) throws Exception {
        as(m, post("/api/me/invites/" + invite + "/accept").content("{\"location\": false, \"record\": false, \"insurance\": false}"))
                .andExpect(status().isNoContent());
    }

    @Test
    void anInviteToANumberWithNoAccountWaitsUntilTheySignUpAndAccept() throws Exception {
        Member asha = member("Asha Rao");
        String raviPhone = newPhone();
        String invite = invite(asha, "+91 " + raviPhone, false);

        Member ravi = signUp(raviPhone, "Ravi Kumar");
        as(ravi, get("/api/me/invites")).andExpect(status().isOk())
                .andExpect(jsonPath("$.received[0].fromName").value("Asha Rao"));
        as(asha, get("/api/me/invites")).andExpect(jsonPath("$.sent[0].phone").value(raviPhone));
        accept(ravi, invite);

        as(ravi, get("/api/me/people")).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Asha Rao"))
                .andExpect(jsonPath("$[0].phone").value(asha.phone()))
                .andExpect(jsonPath("$[0].place.latitude").value(12.94));
        as(asha, get("/api/me/people"))
                .andExpect(jsonPath("$[0].name").value("Ravi Kumar"))
                .andExpect(jsonPath("$[0].place").doesNotExist());
        as(ravi, get("/api/me/invites")).andExpect(jsonPath("$.received.length()").value(0));
    }

    @Test
    void theRecordAndInsuranceShowOnlyWhenSharedAndEveryLookIsLogged() throws Exception {
        Member asha = member("Asha Rao");
        Member ravi = member("Ravi Kumar");
        accept(ravi, invite(asha, ravi.phone(), false));

        as(ravi, get("/api/me/people/" + asha.id())).andExpect(status().isOk())
                .andExpect(jsonPath("$.record").doesNotExist())
                .andExpect(jsonPath("$.insurance").doesNotExist());
        as(asha, put("/api/me/people/" + ravi.id() + "/sharing").content("{\"location\": true, \"record\": true, \"insurance\": true}"))
                .andExpect(status().isNoContent());
        as(ravi, get("/api/me/people/" + asha.id()))
                .andExpect(jsonPath("$.record.allergies[0].substance").value("Sulfa drugs"))
                .andExpect(jsonPath("$.insurance.policyEnding").value("4421"))
                .andExpect(jsonPath("$.theyShare.record").value(true))
                .andExpect(jsonPath("$.youShare.record").value(false));

        assertEquals(2, jdbc.sql("SELECT count(*) FROM access_log WHERE patient_id = ? AND what = 'circle: person'")
                .param(asha.id()).query(Integer.class).single());
    }

    @Test
    void aStrangerGets404AndNeverThePatientFile() throws Exception {
        Member asha = member("Asha Rao");
        Member stranger = member("Someone Else");
        as(stranger, get("/api/me/people/" + asha.id())).andExpect(status().isNotFound());

        Member ravi = member("Ravi Kumar");
        accept(ravi, invite(asha, ravi.phone(), true));
        as(ravi, get("/api/patients/" + asha.id())).andExpect(status().isForbidden());
    }

    @Test
    void removingEndsItForBoth() throws Exception {
        Member asha = member("Asha Rao");
        Member ravi = member("Ravi Kumar");
        accept(ravi, invite(asha, ravi.phone(), false));

        as(ravi, delete("/api/me/people/" + asha.id())).andExpect(status().isNoContent());
        as(asha, get("/api/me/people")).andExpect(jsonPath("$.length()").value(0));
        as(ravi, get("/api/me/people")).andExpect(jsonPath("$.length()").value(0));
        as(asha, get("/api/me/people/" + ravi.id())).andExpect(status().isNotFound());
    }

    @Test
    void yourOwnNumberASecondInviteAndSomeoneElsesInviteAreRefused() throws Exception {
        Member asha = member("Asha Rao");
        as(asha, post("/api/me/invites").content("{\"phone\": \"" + asha.phone() + "\"}")).andExpect(status().isBadRequest());
        as(asha, post("/api/me/invites").content("{\"phone\": \"12345\"}")).andExpect(status().isBadRequest());

        String phone = newPhone();
        String invite = invite(asha, phone, false);
        as(asha, post("/api/me/invites").content("{\"phone\": \"" + phone + "\"}")).andExpect(status().isConflict());

        Member other = member("Not Them");
        as(other, post("/api/me/invites/" + invite + "/accept")
                .content("{\"location\": true, \"record\": false, \"insurance\": false}")).andExpect(status().isNotFound());
        as(asha, delete("/api/me/invites/" + invite)).andExpect(status().isNoContent());
        as(asha, get("/api/me/invites")).andExpect(jsonPath("$.sent.length()").value(0));
    }

    @Test
    void anAmbulanceRaisedByTheBandAlertsTheCircleButKeepsThePlacePrivate() throws Exception {
        Member asha = member("Asha Rao");
        Member ravi = member("Ravi Kumar");
        accept(ravi, invite(asha, ravi.phone(), false));
        openCase(asha, "RESPONDING", "HIGH");

        as(ravi, get("/api/me/people")).andExpect(jsonPath("$[0].alarm").value(true))
                .andExpect(jsonPath("$[0].help.askedForHelp").value(false))
                .andExpect(jsonPath("$[0].place.help").value(true));

        as(asha, put("/api/me/people/" + ravi.id() + "/sharing").content("{\"location\": false, \"record\": false, \"insurance\": false}"))
                .andExpect(status().isNoContent());
        as(ravi, get("/api/me/people")).andExpect(jsonPath("$[0].alarm").value(true))
                .andExpect(jsonPath("$[0].place").doesNotExist())
                .andExpect(jsonPath("$[0].help.patientLatitude").isEmpty())
                .andExpect(jsonPath("$[0].help.patientLongitude").isEmpty());
    }

    @Test
    void aWatchedCaseOrOneThatNeedsNoAmbulanceStaysQuiet() throws Exception {
        Member asha = member("Asha Rao");
        Member ravi = member("Ravi Kumar");
        accept(ravi, invite(asha, ravi.phone(), false));

        openCase(asha, "MONITORING", "HIGH");
        as(ravi, get("/api/me/people")).andExpect(jsonPath("$[0].help.status").value("MONITORING"))
                .andExpect(jsonPath("$[0].alarm").value(false));
        jdbc.sql("UPDATE cases SET status = 'ALERTED', band = 'MEDIUM' WHERE patient_id = ?").param(asha.id()).update();
        as(ravi, get("/api/me/people")).andExpect(jsonPath("$[0].alarm").value(false));
    }

    // a case as a band reading would leave it; written straight in, so the dispatch loop (not queued) leaves it alone
    // help is refused when no facility is within 100 km, and other tests leave Delhi ones behind
    private void nearbyClinic() {
        service.registerFacility(com.medidispatch.core.domain.Facility.clinic("bl-" + java.util.UUID.randomUUID(), "Clinic",
                new com.medidispatch.core.domain.Location(12.96, 77.6)));
    }

    private void openCase(Member m, String status, String band) {
        jdbc.sql("INSERT INTO cases (id, patient_id, status, band, opened_at) VALUES (?, ?, ?, ?, now())")
                .params("c-" + m.id(), m.id(), status, band).update();
    }

    @Test
    void aPersonSeesYourCallForHelpAndWhereItWasSent() throws Exception {
        nearbyClinic();
        Member asha = member("Asha Rao");
        Member ravi = member("Ravi Kumar");
        accept(ravi, invite(asha, ravi.phone(), false));
        as(asha, put("/api/me/people/" + ravi.id() + "/sharing").content("{\"location\": false, \"record\": false, \"insurance\": false}"))
                .andExpect(status().isNoContent());

        as(asha, post("/api/me/help").content("{\"latitude\": 12.95, \"longitude\": 77.6}")).andExpect(status().isCreated());
        as(ravi, get("/api/me/people"))
                .andExpect(jsonPath("$[0].help.askedForHelp").value(true))
                .andExpect(jsonPath("$[0].place.help").value(true))
                .andExpect(jsonPath("$[0].place.latitude").value(12.95));
    }
}
