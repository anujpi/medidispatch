package com.medidispatch.service.api;

import com.jayway.jsonpath.JsonPath;
import com.medidispatch.core.domain.Consciousness;
import com.medidispatch.core.domain.VitalsReading;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.auth.AuthTest;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.concurrent.ThreadLocalRandom;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Making an account (A1) over HTTP, the way the app does: prove a new phone, make the account with the newcomer
 * token, then use the patient token it gives back.
 */
@SpringBootTest(properties = "medidispatch.security.codes-per-address-hour=1000")
@AutoConfigureMockMvc
@Import({TestDatabaseConfig.class, AuthTest.CatchCodes.class})
class MeTest {

    private static final String ASHA = """
            {"name": "Asha Rao", "dateOfBirth": "1957-03-14", "sex": "FEMALE", "bloodGroup": "B+",
             "home": {"latitude": 12.93, "longitude": 77.62}, "address": "12 MG Road",
             "allergies": ["Penicillin"], "conditions": ["Type 2 diabetes"],
             "insuranceProvider": "Star Health", "insurancePolicy": "P-123", "insuranceValidUntil": "2027-03-31"}""";

    @Autowired
    private MockMvc http;

    @Autowired
    private DispatchService service;

    /** @return a phone no other test (or earlier run on the same database) has used */
    private static String newPhone() {
        return "7" + (100000000 + ThreadLocalRandom.current().nextInt(899999999));
    }

    private String tokenFor(String phone) throws Exception {
        http.perform(post("/api/auth/code").contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\": \"" + phone + "\"}")).andExpect(status().isAccepted());
        String code = AuthTest.CatchCodes.SENT.get(phone);
        String answer = http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"" + phone + "\", \"code\": \"" + code + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.token");
    }

    private String signUp(String newcomer) throws Exception {
        String answer = http.perform(post("/api/me").header("Authorization", "Bearer " + newcomer)
                        .contentType(MediaType.APPLICATION_JSON).content(ASHA))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("PATIENT"))
                .andExpect(jsonPath("$.patientId").exists())
                .andReturn().getResponse().getContentAsString();
        return answer;
    }

    @Test
    void aNewcomerMakesAnAccountAndThePatientTokenOpensTheirOwnFile() throws Exception {
        String phone = newPhone();
        String answer = signUp(tokenFor(phone));
        String token = JsonPath.read(answer, "$.token");
        String id = JsonPath.read(answer, "$.patientId");

        http.perform(get("/api/patients/" + id).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Asha Rao"));
        http.perform(get("/api/patients/" + id + "/record").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bloodGroup").value("B+"))
                .andExpect(jsonPath("$.allergies[0].substance").value("Penicillin"));

        http.perform(put("/api/me/emergency-contact").header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Priya Rao\", \"phone\": \"+91 98450 22222\"}"))
                .andExpect(status().isNoContent());
        http.perform(get("/api/patients/" + id).header("Authorization", "Bearer " + token))
                .andExpect(jsonPath("$.emergencyContact.name").value("Priya Rao"));

        // signing in again with the same phone now gives the patient, not a newcomer
        String again = tokenFor(phone);
        http.perform(get("/api/patients/" + id).header("Authorization", "Bearer " + again)).andExpect(status().isOk());
    }

    @Test
    void oneAccountPerPhone() throws Exception {
        String newcomer = tokenFor(newPhone());
        signUp(newcomer);

        http.perform(post("/api/me").header("Authorization", "Bearer " + newcomer)
                        .contentType(MediaType.APPLICATION_JSON).content(ASHA))
                .andExpect(status().isConflict());
    }

    @Test
    void aBadBodyIs400AndOnlyANewcomerCanSignUp() throws Exception {
        String newcomer = tokenFor(newPhone());
        http.perform(post("/api/me").header("Authorization", "Bearer " + newcomer)
                        .contentType(MediaType.APPLICATION_JSON).content(ASHA.replace("1957-03-14", "2999-01-01")))
                .andExpect(status().isBadRequest());

        String patient = JsonPath.read(signUp(newcomer), "$.token");
        http.perform(post("/api/me").header("Authorization", "Bearer " + patient)
                        .contentType(MediaType.APPLICATION_JSON).content(ASHA))
                .andExpect(status().isForbidden());
        http.perform(post("/api/me").contentType(MediaType.APPLICATION_JSON).content(ASHA))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void theBandsListShowsWhichAreApproved() throws Exception {
        http.perform(get("/api/bands").header("Authorization", "Bearer " + tokenFor(newPhone())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4))
                .andExpect(jsonPath("$[0].id").value("medidispatch-demo"))
                .andExpect(jsonPath("$[0].approved").value(true))
                .andExpect(jsonPath("$[1].approved").value(false))
                .andExpect(jsonPath("$[0].measures[0]").value("HEART_RATE"));
    }

    @Test
    void aMemberAsksForHelpFromWhereTheyAreAndACalmReadingDoesNotCallItOff() throws Exception {
        service.registerFacility(com.medidispatch.core.domain.Facility.clinic("bl-" + java.util.UUID.randomUUID(), "Clinic",
                new com.medidispatch.core.domain.Location(12.96, 77.6)));
        String answer = signUp(tokenFor(newPhone()));
        String token = JsonPath.read(answer, "$.token");
        String id = JsonPath.read(answer, "$.patientId");

        http.perform(post("/api/me/help").header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"latitude\": 12.97, \"longitude\": 77.59}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ALERTED"))
                .andExpect(jsonPath("$.band").value("HIGH"))
                .andExpect(jsonPath("$.askedForHelp").value(true))
                .andExpect(jsonPath("$.patientLatitude").value(12.97));

        service.submitReading(new VitalsReading(id, Instant.now(), 72, 98, 120, 80, 14, 36.8, Consciousness.ALERT));

        http.perform(get("/api/patients/" + id + "/help").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ALERTED"))
                .andExpect(jsonPath("$.band").value("HIGH"));
    }

    @Test
    void aMemberCanCallTheirHelpOff() throws Exception {
        String answer = signUp(tokenFor(newPhone()));
        String token = JsonPath.read(answer, "$.token");
        String id = JsonPath.read(answer, "$.patientId");
        http.perform(post("/api/me/help").header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patientLatitude").value(12.93));        // no location sent: home

        http.perform(delete("/api/me/help").header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());

        http.perform(get("/api/patients/" + id + "/help").header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());
        http.perform(delete("/api/me/help").header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());
    }

    @Test
    void halfALocationIs400AndANewcomerCannotAskForHelp() throws Exception {
        String newcomer = tokenFor(newPhone());
        http.perform(post("/api/me/help").header("Authorization", "Bearer " + newcomer))
                .andExpect(status().isForbidden());

        String token = JsonPath.read(signUp(newcomer), "$.token");
        http.perform(post("/api/me/help").header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"latitude\": 12.97}"))
                .andExpect(status().isBadRequest());
    }
}
