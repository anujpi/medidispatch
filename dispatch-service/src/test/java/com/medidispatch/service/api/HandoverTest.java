package com.medidispatch.service.api;

import com.jayway.jsonpath.JsonPath;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Step 4 over HTTP with real tokens: the crew's SBAR handover (written on scene or on the way in, read by the
 * hospital the patient is going to and by no other) and the hospital's "patient received", which ends the trip and
 * closes the case.
 *
 * <p>Each test builds its own small city ({@link #city}) far from every other test's, so the background tick cannot
 * mix them.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabaseConfig.class)
class HandoverTest {

    private static final AtomicInteger CITIES = new AtomicInteger();

    private static final String HANDOVER = """
            {"situation": "68 F, possible sepsis, NEWS2 13", "background": "COPD, on tiotropium",
             "assessment": "Confused, BP 92/58, SpO2 88% on air", "recommendation": "Sepsis bundle on arrival",
             "treatments": "Oxygen 2 L, IV fluids 500 ml"}
            """;

    @Autowired
    private MockMvc http;

    @Autowired
    private TokenIssuer tokens;

    @Autowired
    private DispatchService service;

    /** Asha (p1)'s case with ambulance u1 on scene; h1 is the hospital near her, h2 one far away. */
    private record City(String caseId, String tripId, String u1, String h1, String h2, int n) {
    }

    private City city() throws Exception {
        int n = CITIES.incrementAndGet();
        String t = "hand" + n;
        double lat = 70 + n;
        String operator = operator(n);
        as(operator, post("/api/facilities"), """
                {"id": "%s-h1", "name": "Near %s", "kind": "HOSPITAL",
                 "position": {"latitude": %s, "longitude": -120.0}, "capabilities": [], "phone": "+91 80 2345 6789"}
                """.formatted(t, t, lat)).andExpect(status().isCreated());
        as(operator, post("/api/facilities"), """
                {"id": "%s-h2", "name": "Far %s", "kind": "HOSPITAL",
                 "position": {"latitude": %s, "longitude": -121.0}, "capabilities": [], "phone": "+91 80 2345 6780"}
                """.formatted(t, t, lat)).andExpect(status().isCreated());
        as(operator, post("/api/units"), """
                {"id": "%s-u1", "type": "AMBULANCE_ALS", "position": {"latitude": %s, "longitude": -120.001},
                 "baseId": "%s-h1", "driver": {"name": "Suresh Kumar", "phone": "+91 98861 4%04d"}}
                """.formatted(t, lat, t, n)).andExpect(status().isCreated());
        as(operator, post("/api/patients"), """
                {"id": "%s-p1", "home": {"latitude": %s, "longitude": -120.002}, "name": "Asha Rao",
                 "age": 68, "sex": "FEMALE"}
                """.formatted(t, lat)).andExpect(status().isCreated());
        String answer = as(operator, post("/api/readings"), """
                {"patientId": "%s-p1", "timeStamp": "%s", "heartRate": 150, "spo2": 80, "systolicBp": 80,
                 "diastolicBp": 50, "respRate": 35, "temperature": 39.5, "consciousness": "UNRESPONSIVE"}
                """.formatted(t, Instant.now())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String caseId = JsonPath.read(answer, "$.openCase.id");
        service.tick();
        String tripId = JsonPath.read(as(operator, get("/api/units/" + t + "-u1/trip"), null)
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id");
        as(operator, post("/api/trips/" + tripId + "/accept"), null).andExpect(status().isOk());
        return new City(caseId, tripId, t + "-u1", t + "-h1", t + "-h2", n);
    }

    private String operator(int n) {
        return tokens.issue(new Identity("9000030" + String.format("%03d", n), Role.OPERATOR, null, null)).token();
    }

    private String crew(City c) {
        return tokens.issue(new Identity("988614" + String.format("%04d", c.n()), Role.CREW, null, c.u1())).token();
    }

    private String hospital(String facilityId) {
        return tokens.issue(new Identity("8023456789", Role.HOSPITAL, facilityId, null)).token();
    }

    private ResultActions as(String token, MockHttpServletRequestBuilder request, String json) throws Exception {
        request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        return http.perform(request);
    }

    @Test
    void theCrewWritesTheHandoverAndOnlyTheReceivingHospitalReadsIt() throws Exception {
        City c = city();
        String handover = "/api/trips/" + c.tripId() + "/handover";
        as(crew(c), put(handover), HANDOVER).andExpect(status().isConflict());           // not there yet
        as(crew(c), post("/api/trips/" + c.tripId() + "/arrive"), null).andExpect(status().isOk());
        as(crew(c), put(handover), "{\"situation\": \"  \"}").andExpect(status().isBadRequest());
        as(crew(c), get(handover), null).andExpect(status().isNoContent());             // nothing written yet

        as(crew(c), put(handover), HANDOVER).andExpect(status().isOk())
                .andExpect(jsonPath("$.situation").value("68 F, possible sepsis, NEWS2 13"));
        as(crew(c), post("/api/trips/" + c.tripId() + "/transport"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.hospitalId").value(c.h1()));
        as(crew(c), put(handover), HANDOVER.replace("500 ml", "1 L")).andExpect(status().isOk());   // added on the way

        as(hospital(c.h1()), get(handover), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.treatments").value("Oxygen 2 L, IV fluids 1 L"))
                .andExpect(jsonPath("$.recommendation").value("Sepsis bundle on arrival"));
        as(hospital(c.h2()), get(handover), null).andExpect(status().isForbidden());
        as(hospital(c.h1()), put(handover), HANDOVER).andExpect(status().isForbidden());   // only the crew writes
    }

    @Test
    void theReceivingHospitalTakesThePatientAndTheCaseCloses() throws Exception {
        City c = city();
        String received = "/api/trips/" + c.tripId() + "/received";
        as(crew(c), post("/api/trips/" + c.tripId() + "/arrive"), null).andExpect(status().isOk());
        as(operator(c.n()), post(received), null).andExpect(status().isConflict());       // still on scene
        as(crew(c), post("/api/trips/" + c.tripId() + "/transport"), null).andExpect(status().isOk());

        as(hospital(c.h2()), post(received), null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.reason").value("NOT_YOUR_HOSPITAL"));
        as(hospital(c.h1()), post(received), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DONE"));
        as(hospital(c.h1()), post(received), null).andExpect(status().isOk());             // a repeat is harmless

        as(operator(c.n()), get("/api/cases/" + c.caseId()), null).andExpect(jsonPath("$.status").value("CLOSED"));
        as(operator(c.n()), get("/api/units/" + c.u1()), null).andExpect(jsonPath("$.status").value("AVAILABLE"));
        as(hospital(c.h1()), get("/api/facilities/" + c.h1() + "/inbound"), null)
                .andExpect(jsonPath("$.length()").value(0));
    }
}
