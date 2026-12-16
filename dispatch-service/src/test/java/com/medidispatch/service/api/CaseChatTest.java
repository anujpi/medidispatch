package com.medidispatch.service.api;

import com.jayway.jsonpath.JsonPath;
import com.medidispatch.service.CaseChat;
import com.medidispatch.service.CaseInfo;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.auth.Identity;
import com.medidispatch.service.auth.Role;
import com.medidispatch.service.auth.TokenIssuer;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The case chat (step 5) over HTTP with real tokens: who is in a thread and who is not, the rules for a message,
 * reading from a cursor, and the lines the app writes itself when a unit is sent and sets off.
 *
 * <p>Each test builds its own small city ({@link #city}) far from every other test's, so the background tick cannot
 * mix them.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabaseConfig.class)
class CaseChatTest {

    private static final AtomicInteger CITIES = new AtomicInteger();

    @Autowired
    private MockMvc http;

    @Autowired
    private TokenIssuer tokens;

    @Autowired
    private DispatchService service;

    @Autowired
    private JdbcClient jdbc;

    /**
     * Asha (p1) has an open case with unit u1 on its way; Priya (p2) is connected to her in My people; Kiran (p3) is
     * not; u2 is a unit with nothing to do; h1 a hospital.
     */
    private record City(String caseId, String p1, String p2, String p3, String u1, String u2, String h1, int n) {
    }

    private City city() throws Exception {
        int n = CITIES.incrementAndGet();
        String t = "chat" + n;
        double lat = 60 + n;
        String operator = operator(n);
        as(operator, post("/api/facilities"), """
                {"id": "%s-h1", "name": "Hospital %s", "kind": "HOSPITAL",
                 "position": {"latitude": %s, "longitude": -150.0}, "capabilities": [], "phone": "+91 80 2345 6789"}
                """.formatted(t, t, lat)).andExpect(status().isCreated());
        as(operator, post("/api/units"), """
                {"id": "%s-u1", "type": "AMBULANCE_ALS", "position": {"latitude": %s, "longitude": -150.001},
                 "baseId": "%s-h1", "driver": {"name": "Suresh Kumar", "phone": "+91 98860 4%04d"}}
                """.formatted(t, lat, t, n)).andExpect(status().isCreated());
        as(operator, post("/api/units"), """
                {"id": "%s-u2", "type": "AMBULANCE_BLS", "position": {"latitude": %s, "longitude": -151.0},
                 "baseId": "%s-h1", "driver": {"name": "Anil Rao", "phone": "+91 98860 5%04d"}}
                """.formatted(t, lat + 1, t, n)).andExpect(status().isCreated());
        String[] names = {"Asha Rao", "Priya Rao", "Kiran Shah"};
        for (int i = 1; i <= 3; i++) {
            as(operator, post("/api/patients"), """
                    {"id": "%s-p%d", "home": {"latitude": %s, "longitude": -150.002}, "name": "%s",
                     "age": 40, "sex": "FEMALE", "phone": "%s"}
                    """.formatted(t, i, lat, names[i - 1], phone(n, i))).andExpect(status().isCreated());
        }
        jdbc.sql("INSERT INTO shares (from_patient, to_patient, location, record, insurance) VALUES (?, ?, true, false, false), (?, ?, true, false, false)")
                .params(t + "-p1", t + "-p2", t + "-p2", t + "-p1")
                .update();
        String answer = as(operator, post("/api/readings"), """
                {"patientId": "%s-p1", "timeStamp": "%s", "heartRate": 150, "spo2": 80, "systolicBp": 80,
                 "diastolicBp": 50, "respRate": 35, "temperature": 39.5, "consciousness": "UNRESPONSIVE"}
                """.formatted(t, Instant.now())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String caseId = JsonPath.read(answer, "$.openCase.id");
        service.tick();
        String tripId = JsonPath.read(as(operator, get("/api/units/" + t + "-u1/trip"), null)
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id");
        as(operator, post("/api/trips/" + tripId + "/accept"), null).andExpect(status().isOk());
        return new City(caseId, t + "-p1", t + "-p2", t + "-p3", t + "-u1", t + "-u2", t + "-h1", n);
    }

    private static String phone(int city, int patient) {
        return "72" + String.format("%06d", city * 10 + patient) + "00";
    }

    private String operator(int n) {
        return tokens.issue(new Identity("9000020" + String.format("%03d", n), Role.OPERATOR, null, null)).token();
    }

    private String patient(City c, int which) {
        return tokens.issue(new Identity(phone(c.n(), which), Role.PATIENT, null, null,
                List.of(c.p1(), c.p2(), c.p3()).get(which - 1))).token();
    }

    private String crew(City c, String unitId) {
        String phone = unitId.equals(c.u1()) ? "98860" + "4" + String.format("%04d", c.n()) : "98860" + "5" + String.format("%04d", c.n());
        return tokens.issue(new Identity(phone, Role.CREW, null, unitId)).token();
    }

    private ResultActions as(String token, MockHttpServletRequestBuilder request, String json) throws Exception {
        request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        return http.perform(request);
    }

    private ResultActions say(String token, City c, String text) throws Exception {
        return as(token, post("/api/cases/" + c.caseId() + "/chat"), "{\"text\": \"" + text + "\"}");
    }

    @Test
    void thePatientTheirPeopleTheCrewAndTheControlRoomShareOneThread() throws Exception {
        City c = city();
        say(patient(c, 1), c, "  Door is open ").andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Asha"))
                .andExpect(jsonPath("$.role").value("PATIENT"))
                .andExpect(jsonPath("$.text").value("Door is open"))
                .andExpect(jsonPath("$.mine").value(true));
        say(crew(c, c.u1()), c, "2 min away").andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Suresh, driver"));
        say(patient(c, 2), c, "On my way").andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Priya"))
                .andExpect(jsonPath("$.role").value("CIRCLE"));
        say(operator(c.n()), c, "Stay where you are").andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Control room"));

        as(patient(c, 2), get("/api/cases/" + c.caseId() + "/chat"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.open").value(true))
                .andExpect(jsonPath("$.messages[?(@.kind == 'TEXT')].text",
                        contains("Door is open", "2 min away", "On my way", "Stay where you are")))
                .andExpect(jsonPath("$.messages[?(@.text == 'On my way')].mine", contains(true)))
                .andExpect(jsonPath("$.messages[?(@.text == 'Door is open')].mine", contains(false)));
        assertTrue(jdbc.sql("SELECT count(*) FROM access_log WHERE patient_id = ? AND what = 'chat' AND allowed")
                .param(c.p1()).query(Integer.class).single() > 0);
    }

    @Test
    void strangersTheHospitalAndAnotherCrewAreNotInIt() throws Exception {
        City c = city();
        String hospital = tokens.issue(new Identity("9000030" + String.format("%03d", c.n()), Role.HOSPITAL, c.h1(), null)).token();
        for (String outsider : List.of(patient(c, 3), hospital, crew(c, c.u2()))) {
            as(outsider, get("/api/cases/" + c.caseId() + "/chat"), null).andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.reason").value("NOT_IN_THIS_CHAT"));
            say(outsider, c, "hello").andExpect(status().isForbidden());
        }
        as(operator(c.n()), get("/api/cases/no-such-case/chat"), null).andExpect(status().isNotFound());
    }

    @Test
    void emptyTooLongAndTooManyMessagesAreRefused() throws Exception {
        City c = city();
        String asha = patient(c, 1);
        say(asha, c, "   ").andExpect(status().isBadRequest());
        say(asha, c, "x".repeat(CaseChat.MAX_LENGTH + 1)).andExpect(status().isBadRequest());
        for (int i = 0; i < CaseChat.PER_MINUTE; i++) {
            say(asha, c, "message " + i).andExpect(status().isCreated());
        }
        say(asha, c, "one too many").andExpect(status().isTooManyRequests());
        say(patient(c, 2), c, "someone else can still write").andExpect(status().isCreated());
    }

    @Test
    void onlyThePatientsIFeelWorseIsUrgent() throws Exception {
        City c = city();
        say(patient(c, 1), c, "I feel worse").andExpect(jsonPath("$.urgent").value(true));
        say(patient(c, 2), c, "I feel worse").andExpect(jsonPath("$.urgent").value(false));
    }

    @Test
    void theLivePictureCarriesContactHelpAndUnansweredUrgentMessages() throws Exception {
        City c = city();
        jdbc.sql("UPDATE patients SET address_text = '12 MG Road' WHERE id = ?").param(c.p1()).update();
        CaseInfo live = live(c);
        assertEquals("12 MG Road", live.address());
        assertEquals("+91" + phone(c.n(), 1), live.phone());
        assertFalse(live.askedForHelp());
        assertFalse(live.urgentMessage());

        service.askForHelp(c.p1(), null);
        say(patient(c, 1), c, "I feel worse").andExpect(status().isCreated());
        say(crew(c, c.u1()), c, "2 min away").andExpect(status().isCreated());
        assertTrue(live(c).askedForHelp());
        assertTrue(live(c).urgentMessage(), "only an operator's reply answers it");

        say(operator(c.n()), c, "Stay where you are").andExpect(status().isCreated());
        assertFalse(live(c).urgentMessage());
        say(patient(c, 1), c, "I feel worse").andExpect(status().isCreated());
        assertTrue(live(c).urgentMessage(), "a new one after the reply");

        // one case: the crew on the way gets the contact too, the patient's own read does not
        as(crew(c, c.u1()), get("/api/cases/" + c.caseId()), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.askedForHelp").value(true))
                .andExpect(jsonPath("$.address").value("12 MG Road"))
                .andExpect(jsonPath("$.phone").value("+91" + phone(c.n(), 1)))
                .andExpect(jsonPath("$.urgentMessage").value(false));
        as(patient(c, 1), get("/api/cases/" + c.caseId()), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.address").value(nullValue()))
                .andExpect(jsonPath("$.phone").value(nullValue()));
    }

    private CaseInfo live(City c) {
        for (CaseInfo info : service.snapshot().openCases()) {
            if (info.id().equals(c.caseId())) {
                return info;
            }
        }
        throw new AssertionError("case is not in the live picture");
    }

    @Test
    void aPhoneReadsOnlyWhatIsNewAfterItsCursor() throws Exception {
        City c = city();
        String asha = patient(c, 1);
        String first = say(asha, c, "first").andReturn().getResponse().getContentAsString();
        long seq = ((Number) JsonPath.read(first, "$.seq")).longValue();
        say(asha, c, "second");

        as(asha, get("/api/cases/" + c.caseId() + "/chat?after=" + seq), null)
                .andExpect(jsonPath("$.messages.length()").value(1))
                .andExpect(jsonPath("$.messages[0].text").value("second"));
    }

    @Test
    void theAppWritesWhatHappensAndAClosedCaseIsReadOnly() throws Exception {
        City c = city();
        String asha = patient(c, 1);
        as(asha, get("/api/cases/" + c.caseId() + "/chat"), null)
                .andExpect(jsonPath("$.messages[?(@.kind == 'EVENT')].text", hasItem(c.u1().toUpperCase() + " has been sent")))
                .andExpect(jsonPath("$.messages[?(@.kind == 'EVENT')].text", hasItem(c.u1().toUpperCase() + " is on its way")))
                .andExpect(jsonPath("$.messages[?(@.kind == 'EVENT')].name", hasItem("MediDispatch")));

        as(operator(c.n()), post("/api/cases/" + c.caseId() + "/cancel"), "{\"reason\": \"test\"}")
                .andExpect(status().isOk());
        say(asha, c, "still there?").andExpect(status().isConflict());
        as(asha, get("/api/cases/" + c.caseId() + "/chat"), null)
                .andExpect(jsonPath("$.open").value(false))
                .andExpect(jsonPath("$.messages[?(@.kind == 'EVENT')].text", hasItem("Help was called off.")));
    }
}
