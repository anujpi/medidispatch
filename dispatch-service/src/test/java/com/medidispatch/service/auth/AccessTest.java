package com.medidispatch.service.auth;

import com.jayway.jsonpath.JsonPath;
import com.medidispatch.service.DispatchService;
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

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Who may do what (SEC2a), over HTTP with real tokens: the control room everything, a hospital its own arrivals and
 * the patients brought to it (for 30 days), a crew its own unit and the patient on its trip. Refusals are 403 with a
 * reason code and words; looks at patient data land in the access log.
 *
 * <p>Each test builds its own small city ({@link #city}) in its own spot on the globe, so the background tick and
 * other tests cannot mix with it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabaseConfig.class)
class AccessTest {

    private static final AtomicInteger CITIES = new AtomicInteger();

    @Autowired
    private MockMvc http;

    @Autowired
    private TokenIssuer tokens;

    @Autowired
    private DispatchService service;

    @Autowired
    private AccessLog accessLog;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private DeviceKeys deviceKeys;

    @Autowired
    private PhoneDirectory directory;

    /**
     * A small city: hospital h1 with unit u1 bringing patient p1 in (TRANSPORTING), a far hospital h2 with idle unit
     * u2, and patient p2 with no case. Built by the control room over HTTP.
     */
    private record City(String h1, String h2, String u1, String u2, String p1, String p2, String caseId,
                        String tripId) {
    }

    private City city() throws Exception {
        int n = CITIES.incrementAndGet();
        String t = "acc" + n;
        double lat = -40 + n;                       // a spot of its own, far from every other test
        String operator = token(Role.OPERATOR, null, null);
        as(operator, post("/api/facilities"), """
                {"id": "%s-h1", "name": "Hospital %s-h1", "kind": "HOSPITAL",
                 "position": {"latitude": %s, "longitude": 100.0}, "capabilities": [], "phone": "+91 80 2345 6789"}
                """.formatted(t, t, lat)).andExpect(status().isCreated());
        as(operator, post("/api/facilities"), """
                {"id": "%s-h2", "name": "Hospital %s-h2", "kind": "HOSPITAL",
                 "position": {"latitude": %s, "longitude": 101.0}, "capabilities": [], "phone": "+91 80 2345 6790"}
                """.formatted(t, t, lat)).andExpect(status().isCreated());
        as(operator, post("/api/units"), """
                {"id": "%s-u1", "type": "AMBULANCE_ALS", "position": {"latitude": %s, "longitude": 100.001},
                 "baseId": "%s-h1", "driver": {"name": "Ravi Kumar", "phone": "+91 98450 12345"}}
                """.formatted(t, lat, t)).andExpect(status().isCreated());
        as(operator, post("/api/units"), """
                {"id": "%s-u2", "type": "AMBULANCE_ALS", "position": {"latitude": %s, "longitude": 101.001},
                 "baseId": "%s-h2", "driver": {"name": "Anil Rao", "phone": "+91 98450 12346"}}
                """.formatted(t, lat, t)).andExpect(status().isCreated());
        for (int i = 1; i <= 2; i++) {
            as(operator, post("/api/patients"), """
                    {"id": "%s-p%d", "home": {"latitude": %s, "longitude": 100.002}, "name": "Patient p%d",
                     "age": 68, "sex": "FEMALE", "phone": "%s"}
                    """.formatted(t, i, lat, i, patientPhone(n, i))).andExpect(status().isCreated());
        }
        String answer = as(operator, post("/api/readings"), """
                {"patientId": "%s-p1", "timeStamp": "%s", "heartRate": 150, "spo2": 80, "systolicBp": 80,
                 "diastolicBp": 50, "respRate": 35, "temperature": 39.5, "consciousness": "UNRESPONSIVE"}
                """.formatted(t, Instant.now())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String caseId = JsonPath.read(answer, "$.openCase.id");
        service.tick();
        String tripId = JsonPath.read(as(operator, get("/api/units/" + t + "-u1/trip"), null)
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id");
        as(operator, post("/api/trips/" + tripId + "/accept"), null).andExpect(status().isOk());
        as(operator, post("/api/trips/" + tripId + "/arrive"), null).andExpect(status().isOk());
        as(operator, post("/api/trips/" + tripId + "/transport"), "{\"needs\": []}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hospitalId").value(t + "-h1"));
        return new City(t + "-h1", t + "-h2", t + "-u1", t + "-u2", t + "-p1", t + "-p2", caseId, tripId);
    }

    // each city's patients get their own numbers: +91 71 then the city and the patient
    private static String patientPhone(int city, int patient) {
        return "+91 71" + String.format("%06d", city * 10 + patient) + "00";
    }

    private String patientToken(String patientId) {
        return tokens.issue(new Identity("7100000000", Role.PATIENT, null, null, patientId)).token();
    }

    private String token(Role role, String facilityId, String unitId) {
        String phone = "90000" + (10000 + CITIES.get() * 10 + role.ordinal());
        return tokens.issue(new Identity(phone, role, facilityId, unitId)).token();
    }

    private ResultActions as(String token, MockHttpServletRequestBuilder request, String json) throws Exception {
        if (token != null) {
            request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        }
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        return http.perform(request);
    }

    private static void refused(ResultActions answer, String reason) throws Exception {
        answer.andExpect(status().isForbidden())
                .andExpect(jsonPath("$.reason").value(reason))
                .andExpect(jsonPath("$.title").value("Not allowed"));
    }

    @Test
    void aHospitalReadsThePatientComingToItAndNobodyElses() throws Exception {
        City c = city();
        String mine = token(Role.HOSPITAL, c.h1(), null);
        String other = token(Role.HOSPITAL, c.h2(), null);

        for (String part : List.of("", "/vitals", "/record", "/news2", "/case")) {
            as(mine, get("/api/patients/" + c.p1() + part), null).andExpect(status().isOk());
        }
        as(mine, get("/api/cases/" + c.caseId()), null).andExpect(status().isOk());

        ResultActions answer = as(other, get("/api/patients/" + c.p1() + "/record"), null);
        refused(answer, "NOT_YOUR_PATIENT");
        answer.andExpect(jsonPath("$.detail").value(containsString("isn't coming to Hospital " + c.h2())));
        refused(as(other, get("/api/cases/" + c.caseId()), null), "NOT_YOUR_PATIENT");
        refused(as(mine, get("/api/patients/" + c.p2()), null), "NOT_YOUR_PATIENT");
    }

    @Test
    void onlyTheCrewOnTheWayAndTheControlRoomGetTheAddressAndPhone() throws Exception {
        City c = city();
        jdbc.sql("UPDATE patients SET address_text = ? WHERE id = ?").params("12 Test Road", c.p1()).update();
        String crew = token(Role.CREW, null, c.u1());

        for (String allowed : List.of(crew, token(Role.OPERATOR, null, null))) {
            as(allowed, get("/api/cases/" + c.caseId()), null)
                    .andExpect(jsonPath("$.address").value("12 Test Road"))
                    .andExpect(jsonPath("$.phone").value(org.hamcrest.Matchers.startsWith("+91")));
        }
        for (String other : List.of(token(Role.HOSPITAL, c.h1(), null), patientToken(c.p1()))) {
            as(other, get("/api/cases/" + c.caseId()), null).andExpect(status().isOk())
                    .andExpect(jsonPath("$.address").isEmpty())
                    .andExpect(jsonPath("$.phone").isEmpty());
        }
        refused(as(token(Role.CREW, null, c.u2()), get("/api/cases/" + c.caseId()), null), "NOT_YOUR_PATIENT");

        as(crew, post("/api/trips/" + c.tripId() + "/complete"), null).andExpect(status().isOk());
        refused(as(crew, get("/api/cases/" + c.caseId()), null), "NOT_YOUR_PATIENT");
    }

    @Test
    void onlyCrewsAndTheControlRoomAskForTheControlRoomNumber() throws Exception {
        City c = city();

        // none is configured in the tests, so there is no number to hand out
        as(token(Role.CREW, null, c.u1()), get("/api/control-room"), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.phone").isEmpty());
        refused(as(token(Role.HOSPITAL, c.h1(), null), get("/api/control-room"), null), "CREW_ONLY");
        refused(as(patientToken(c.p1()), get("/api/control-room"), null), "CREW_ONLY");
    }

    @Test
    void aHospitalKeepsReadingAPatientItReceivedFor30Days() throws Exception {
        City c = city();
        String mine = token(Role.HOSPITAL, c.h1(), null);
        as(token(Role.OPERATOR, null, null), post("/api/trips/" + c.tripId() + "/complete"), null)
                .andExpect(status().isOk());

        as(mine, get("/api/patients/" + c.p1()), null).andExpect(status().isOk());

        sentAgo(c.tripId(), Duration.ofDays(29));
        as(mine, get("/api/patients/" + c.p1()), null).andExpect(status().isOk());

        sentAgo(c.tripId(), Duration.ofDays(31));
        refused(as(mine, get("/api/patients/" + c.p1()), null), "NOT_YOUR_PATIENT");
    }

    private void sentAgo(String tripId, Duration age) {
        jdbc.sql("UPDATE assignments SET assigned_at = ? WHERE id = ?")
                .params(java.sql.Timestamp.from(Instant.now().minus(age)), tripId)
                .update();
    }

    @Test
    void aHospitalSeesAndSwitchesOnlyItsOwnHospital() throws Exception {
        City c = city();
        String mine = token(Role.HOSPITAL, c.h1(), null);

        as(mine, get("/api/facilities/" + c.h1() + "/inbound"), null).andExpect(status().isOk());
        as(mine, get("/api/facilities/" + c.h1() + "/units"), null).andExpect(status().isOk());
        as(mine, get("/api/trips/" + c.tripId()), null).andExpect(status().isOk());

        refused(as(mine, get("/api/facilities/" + c.h2() + "/inbound"), null), "NOT_YOUR_HOSPITAL");
        refused(as(mine, put("/api/facilities/" + c.h2() + "/accepting"), "{\"accepting\": false}"),
                "NOT_YOUR_HOSPITAL");
        refused(as(mine, post("/api/trips/" + c.tripId() + "/complete"), null), "NOT_YOUR_UNIT");
        refused(as(mine, get("/api/units/" + c.u1()), null), "NOT_YOUR_UNIT");
    }

    @Test
    void aCrewWorksItsOwnTripAndSeesItsPatientOnlyDuringIt() throws Exception {
        City c = city();
        String crew = token(Role.CREW, null, c.u1());
        String otherCrew = token(Role.CREW, null, c.u2());

        as(crew, get("/api/units/" + c.u1() + "/trip"), null).andExpect(status().isOk());
        as(crew, get("/api/patients/" + c.p1() + "/vitals"), null).andExpect(status().isOk());
        as(crew, get("/api/cases/" + c.caseId()), null).andExpect(status().isOk());
        refused(as(crew, get("/api/units/" + c.u2()), null), "NOT_YOUR_UNIT");
        refused(as(crew, get("/api/patients/" + c.p2()), null), "NOT_YOUR_PATIENT");
        refused(as(otherCrew, post("/api/trips/" + c.tripId() + "/complete"), null), "NOT_YOUR_UNIT");
        refused(as(otherCrew, get("/api/patients/" + c.p1()), null), "NOT_YOUR_PATIENT");

        as(crew, post("/api/trips/" + c.tripId() + "/complete"), null).andExpect(status().isOk());
        refused(as(crew, get("/api/patients/" + c.p1()), null), "NOT_YOUR_PATIENT");
        as(crew, get("/api/units/" + c.u1()), null).andExpect(status().isOk());
    }

    @Test
    void onlyTheUnitsOwnCrewAndTheControlRoomAskAboutItsBackup() throws Exception {
        City c = city();
        String crew = token(Role.CREW, null, c.u1());

        // no backup was sent: nothing to say
        as(crew, get("/api/units/" + c.u1() + "/backup"), null).andExpect(status().isNoContent());
        as(token(Role.OPERATOR, null, null), get("/api/units/" + c.u1() + "/backup"), null)
                .andExpect(status().isNoContent());
        as(token(Role.OPERATOR, null, null), get("/api/units/nope/backup"), null).andExpect(status().isNotFound());
        refused(as(crew, get("/api/units/" + c.u2() + "/backup"), null), "NOT_YOUR_UNIT");
        refused(as(token(Role.HOSPITAL, c.h1(), null), get("/api/units/" + c.u1() + "/backup"), null),
                "NOT_YOUR_UNIT");
    }

    @Test
    void theControlRoomsJobsAreTheControlRooms() throws Exception {
        City c = city();
        String hospital = token(Role.HOSPITAL, c.h1(), null);

        ResultActions live = as(hospital, get("/api/live"), null);
        refused(live, "CONTROL_ROOM_ONLY");
        live.andExpect(jsonPath("$.detail").value("Only the control room can see the live city map."));
        refused(as(hospital, post("/api/cases/" + c.caseId() + "/cancel"), "{\"reason\": \"test\"}"),
                "CONTROL_ROOM_ONLY");
        refused(as(hospital, post("/api/readings"), """
                {"patientId": "%s", "timeStamp": "%s", "heartRate": 80, "spo2": 98, "systolicBp": 120,
                 "diastolicBp": 80, "respRate": 14, "temperature": 36.8, "consciousness": "ALERT"}
                """.formatted(c.p2(), Instant.now())), "CONTROL_ROOM_ONLY");
        refused(as(token(Role.CREW, null, c.u1()), post("/api/incidents"), """
                {"id": "x", "position": {"latitude": 1, "longitude": 1}, "radiusMetres": 100, "speedFactor": 0}
                """), "CONTROL_ROOM_ONLY");

        as(hospital, get("/api/facilities"), null).andExpect(status().isOk());
        as(hospital, get("/api/facilities/" + c.h2()), null).andExpect(status().isOk());
        as(hospital, get("/api/incidents"), null).andExpect(status().isOk());
    }

    @Test
    void everyLookAtPatientDataIsLogged() throws Exception {
        City c = city();
        as(token(Role.HOSPITAL, c.h1(), null), get("/api/patients/" + c.p1() + "/record"), null)
                .andExpect(status().isOk());
        as(token(Role.HOSPITAL, c.h2(), null), get("/api/patients/" + c.p1() + "/vitals"), null)
                .andExpect(status().isForbidden());
        as(token(Role.OPERATOR, null, null), get("/api/patients/" + c.p1()), null).andExpect(status().isOk());

        List<AccessLog.Entry> log = accessLog.forPatient(c.p1());

        assertEquals(2, log.size(), "hospital and crew reads only; the control room's are not logged yet");
        assertEquals("vitals", log.get(0).what());
        assertFalse(log.get(0).allowed());
        assertEquals("record", log.get(1).what());
        assertTrue(log.get(1).allowed());
        assertEquals(Role.HOSPITAL, log.get(1).role());
    }

    // ---- SEC2b: patients ----

    @Test
    void aPatientSeesOnlyThemselvesAndOnlyReads() throws Exception {
        City c = city();
        String asha = patientToken(c.p1());

        for (String part : List.of("", "/vitals", "/record", "/news2", "/case", "/help")) {
            as(asha, get("/api/patients/" + c.p1() + part), null).andExpect(status().isOk());
        }
        ResultActions other = as(asha, get("/api/patients/" + c.p2()), null);
        refused(other, "NOT_YOUR_PATIENT");
        other.andExpect(jsonPath("$.detail").value("You can only see your own health record."));
        refused(as(asha, put("/api/patients/" + c.p1() + "/record"), """
                {"spo2TargetLowered": false, "bloodGroup": null, "allergies": [], "conditions": [],
                 "medicines": [], "reports": []}
                """), "CONTROL_ROOM_ONLY");
        refused(as(asha, get("/api/live"), null), "CONTROL_ROOM_ONLY");
        refused(as(asha, get("/api/facilities/" + c.h1() + "/inbound"), null), "NOT_YOUR_HOSPITAL");
        refused(as(asha, get("/api/units/" + c.u1()), null), "NOT_YOUR_UNIT");
        assertEquals(Role.PATIENT, accessLog.forPatient(c.p2()).get(0).role());
    }

    @Test
    void aPatientIsFoundByTheirOwnPhone() throws Exception {
        City c = city();

        Identity who = directory.find(patientPhone(CITIES.get(), 1)).orElseThrow();

        assertEquals(Role.PATIENT, who.role());
        assertEquals(c.p1(), who.patientId());
    }

    @Test
    void helpTellsThePatientWhatIsComingAndWhere() throws Exception {
        City c = city();

        as(patientToken(c.p1()), get("/api/patients/" + c.p1() + "/help"), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caseId").value(c.caseId()))
                .andExpect(jsonPath("$.unitType").value("AMBULANCE_ALS"))
                .andExpect(jsonPath("$.tripStatus").value("TRANSPORTING"))
                .andExpect(jsonPath("$.hospitalName").value("Hospital " + c.h1()))
                .andExpect(jsonPath("$.etaMinutes").isNumber());
        as(patientToken(c.p2()), get("/api/patients/" + c.p2() + "/help"), null)
                .andExpect(status().isNotFound());
    }

    // ---- SEC2b: device keys ----

    private String pair(String patientId) throws Exception {
        String answer = as(token(Role.OPERATOR, null, null), post("/api/patients/" + patientId + "/devices"), null)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patientId").value(patientId))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.key") + " " + JsonPath.read(answer, "$.deviceId");
    }

    private ResultActions sendReading(String key, String patientId) throws Exception {
        return http.perform(post("/api/readings").header(HttpHeaders.AUTHORIZATION, "Device " + key)
                .contentType(MediaType.APPLICATION_JSON).content("""
                        {"patientId": "%s", "timeStamp": "%s", "heartRate": 80, "spo2": 98, "systolicBp": 120,
                         "diastolicBp": 80, "respRate": 14, "temperature": 36.8, "consciousness": "ALERT"}
                        """.formatted(patientId, Instant.now())));
    }

    @Test
    void aPairedDeviceSendsItsOwnPatientsReadingsAndNothingElse() throws Exception {
        City c = city();
        String[] paired = pair(c.p2()).split(" ");
        String key = paired[0];

        sendReading(key, c.p2()).andExpect(status().isOk()).andExpect(jsonPath("$.outcome").value("ACCEPTED"));
        ResultActions other = sendReading(key, c.p1());
        refused(other, "NOT_YOUR_PATIENT");
        other.andExpect(jsonPath("$.detail").value("This device belongs to another patient."));
        for (String path : List.of("/api/facilities", "/api/patients/" + c.p2(), "/api/route?fromLat=1&fromLon=1&toLat=2&toLon=2")) {
            http.perform(get(path).header(HttpHeaders.AUTHORIZATION, "Device " + key))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.reason").value("READINGS_ONLY"));
        }
        assertNotNull(deviceKeys.of(c.p2()).get(0).lastSeenAt());
    }

    @Test
    void aSwitchedOffOrUnknownKeyIsNotSignedIn() throws Exception {
        City c = city();
        String[] paired = pair(c.p2()).split(" ");

        as(token(Role.OPERATOR, null, null), delete("/api/devices/" + paired[1]), null)
                .andExpect(status().isNoContent());
        sendReading(paired[0], c.p2())
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.reason").value("DEVICE_KEY"));
        sendReading("mdk_madeUp", c.p2()).andExpect(status().isUnauthorized());
        as(token(Role.OPERATOR, null, null), delete("/api/devices/" + paired[1]), null)
                .andExpect(status().isNotFound());
    }

    @Test
    void onlyTheControlRoomPairsAndSwitchesOffDevices() throws Exception {
        City c = city();
        String hospital = token(Role.HOSPITAL, c.h1(), null);

        refused(as(hospital, post("/api/patients/" + c.p1() + "/devices"), null), "CONTROL_ROOM_ONLY");
        refused(as(patientToken(c.p1()), get("/api/patients/" + c.p1() + "/devices"), null), "CONTROL_ROOM_ONLY");
        refused(as(hospital, delete("/api/devices/dev-x"), null), "CONTROL_ROOM_ONLY");
        refused(as(hospital, post("/api/readings"), """
                {"patientId": "%s", "timeStamp": "%s", "heartRate": 80, "spo2": 98, "systolicBp": 120,
                 "diastolicBp": 80, "respRate": 14, "temperature": 36.8, "consciousness": "ALERT"}
                """.formatted(c.p1(), Instant.now())), "CONTROL_ROOM_ONLY");
        as(token(Role.OPERATOR, null, null), post("/api/patients/nobody-here/devices"), null)
                .andExpect(status().isNotFound());
    }

    @Test
    void aMissingOrEndedSignInSaysWhich() throws Exception {
        as(null, get("/api/facilities"), null)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.reason").value("SIGN_IN"))
                .andExpect(jsonPath("$.detail").value("Sign in to continue."));
        as("not-a-token", get("/api/facilities"), null)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.reason").value("SIGN_IN_ENDED"));
    }
}
