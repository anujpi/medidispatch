package com.medidispatch.service.api;

import com.jayway.jsonpath.JsonPath;
import com.medidispatch.core.domain.Facility;
import com.medidispatch.core.domain.Location;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Tests the REST API the way a phone would use it: real HTTP requests (methods, paths, JSON bodies) checked for
 * their status codes and JSON answers.
 *
 * <p>{@code @SpringBootTest} starts the whole application; {@code @AutoConfigureMockMvc} adds {@link MockMvc}, a
 * fake HTTP client that hands requests straight to Spring, so no real network port is opened.
 *
 * <p>All tests share ONE running application (Spring keeps the context between tests), and the scheduled tick
 * runs in the background. So every test uses its own ids, and the only test that dispatches works in another
 * city (Mumbai, over 1,000 km away), so no test can steal another test's unit.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabaseConfig.class)
@WithMockUser(roles = "OPERATOR")   // the control room, who may do everything: these tests are about the API's behaviour; who may do what is AccessTest's job
class ApiTest {

    @Autowired
    private MockMvc http;

    @Autowired
    private DispatchService service;

    /** The clinic every test unit belongs to (a unit needs an owner). Far out at sea, so no test ever picks it. */
    private static final String BASE = "api-base";

    /**
     * Makes sure the shared base exists. Not once per class: other test classes empty the same database between
     * this class's tests, and a clinic is never a hospital destination, so it never changes a test's outcome.
     */
    @BeforeEach
    void baseClinic() {
        if (service.findFacility(BASE).isEmpty()) {
            service.registerFacility(Facility.clinic(BASE, "Test Base", new Location(0, 0)).withPhone("+91 80 1111 2222"));
        }
    }

    // Text blocks (""" ... """) are multi-line strings; formatted(...) fills in each %s / %d in order.
    private static String patient(String id, double latitude, double longitude) {
        return """
                {"id": "%s", "home": {"latitude": %s, "longitude": %s}, "name": "Patient %s", "age": 68,
                 "sex": "FEMALE"}
                """.formatted(id, latitude, longitude, id);
    }

    private static String unit(String id, String type, double latitude, double longitude) {
        return """
                {"id": "%s", "type": "%s", "position": {"latitude": %s, "longitude": %s}, "baseId": "%s",
                 "driver": {"name": "Ravi Kumar", "phone": "+91 98450 12345"}}
                """.formatted(id, type, latitude, longitude, BASE);
    }

    private static String hospital(String id, double latitude, double longitude, String capabilities) {
        return """
                {"id": "%s", "name": "Hospital %s", "kind": "HOSPITAL",
                 "position": {"latitude": %s, "longitude": %s}, "capabilities": %s, "phone": "+91 80 2345 6789"}
                """.formatted(id, id, latitude, longitude, capabilities);
    }

    private static String reading(String patientId, Instant at, int heartRate, int spo2, String consciousness) {
        return """
                {"patientId": "%s", "timeStamp": "%s", "heartRate": %d, "spo2": %d, "systolicBp": 120,
                 "diastolicBp": 80, "respRate": 14, "temperature": 36.8, "consciousness": "%s"}
                """.formatted(patientId, at, heartRate, spo2, consciousness);
    }

    private static String criticalReading(String patientId) {
        return """
                {"patientId": "%s", "timeStamp": "%s", "heartRate": 150, "spo2": 80, "systolicBp": 80,
                 "diastolicBp": 50, "respRate": 35, "temperature": 39.5, "consciousness": "UNRESPONSIVE"}
                """.formatted(patientId, Instant.now());
    }

    /**
     * The whole story over HTTP, including the weak-network cases: a step out of order is a 409, and a repeated
     * step is a 200 that changes nothing.
     */
    @Test
    void aPatientIsServedOverHttp() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content(patient("mumbai-p1", 19.0760, 72.8777)))
                .andExpect(status().isCreated());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content(unit("mumbai-u1", "AMBULANCE_ALS", 19.0800, 72.8800)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("AVAILABLE"));

        String readingAnswer = http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON)
                        .content(criticalReading("mumbai-p1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("ACCEPTED"))
                .andExpect(jsonPath("$.openCase.band").value("CRITICAL"))
                .andReturn().getResponse().getContentAsString();
        // JsonPath.read pulls one value out of a JSON string, like jsonPath(...) above but for use in the test.
        String caseId = JsonPath.read(readingAnswer, "$.openCase.id");

        // Run the dispatch loop now instead of waiting up to a second for the scheduled one.
        service.tick();

        String tripAnswer = http.perform(get("/api/units/mumbai-u1/trip"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ASSIGNED"))
                .andExpect(jsonPath("$.caseId").value(caseId))
                .andReturn().getResponse().getContentAsString();
        String tripId = JsonPath.read(tripAnswer, "$.id");

        http.perform(post("/api/trips/" + tripId + "/arrive"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));

        http.perform(post("/api/trips/" + tripId + "/accept"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("EN_ROUTE"));
        http.perform(post("/api/trips/" + tripId + "/accept"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("EN_ROUTE"));

        http.perform(put("/api/units/mumbai-u1/position").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"latitude": 19.0770, "longitude": 72.8780}
                                """))
                .andExpect(status().isNoContent());

        http.perform(post("/api/trips/" + tripId + "/arrive"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ARRIVED"));
        http.perform(post("/api/trips/" + tripId + "/complete"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DONE"));
        http.perform(post("/api/trips/" + tripId + "/complete"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DONE"));

        http.perform(get("/api/cases/" + caseId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CLOSED"));
        http.perform(get("/api/patients/mumbai-p1/case"))
                .andExpect(status().isNotFound());
        http.perform(get("/api/units/mumbai-u1/trip"))
                .andExpect(status().isNoContent());
    }

    /** A device resending the same reading gets 200 DUPLICATE, not an error, so it stops resending. */
    @Test
    void aReadingSentTwiceIsADuplicateNotAnError() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content(patient("dup-p1", 28.6139, 77.2090)))
                .andExpect(status().isCreated());
        String healthy = reading("dup-p1", Instant.now(), 72, 98, "ALERT");

        http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON).content(healthy))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("ACCEPTED"));
        http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON).content(healthy))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("DUPLICATE"));
    }

    /** Registering an id that already exists is a 409 with a ProblemDetail body. */
    @Test
    void registeringTheSameIdTwiceIsAConflict() throws Exception {
        String body = patient("twice-p1", 28.6139, 77.2090);
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated());
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.detail").value("Patient twice-p1 already exists"));
    }

    /** "No job right now" is 204, not an error. */
    @Test
    void aNewUnitHasNoTrip() throws Exception {
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content(unit("idle-u1", "NURSE", 28.6200, 77.2150)))
                .andExpect(status().isCreated());
        http.perform(get("/api/units/idle-u1/trip"))
                .andExpect(status().isNoContent());
        http.perform(get("/api/units/idle-u1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.type").value("NURSE"))
                .andExpect(jsonPath("$.latitude").value(28.62));
    }

    /** Every unknown id is a 404, on reads and on actions. */
    @Test
    void unknownThingsAreNotFound() throws Exception {
        http.perform(get("/api/trips/nope")).andExpect(status().isNotFound());
        http.perform(post("/api/trips/nope/accept")).andExpect(status().isNotFound());
        http.perform(post("/api/trips/nope/arrive")).andExpect(status().isNotFound());
        http.perform(post("/api/trips/nope/complete")).andExpect(status().isNotFound());
        http.perform(get("/api/units/nope")).andExpect(status().isNotFound());
        http.perform(get("/api/units/nope/trip")).andExpect(status().isNotFound());
        http.perform(post("/api/units/nope/back-in-service")).andExpect(status().isNotFound());
        http.perform(put("/api/units/nope/position").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"latitude": 28.6, "longitude": 77.2}
                                """))
                .andExpect(status().isNotFound());
        http.perform(get("/api/cases/nope")).andExpect(status().isNotFound());
        http.perform(get("/api/patients/nope/case")).andExpect(status().isNotFound());
    }

    /** Bodies that are broken or hold impossible values are a 400, and nothing is created. */
    @Test
    void badRequestsAreRejected() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON).content("{not json"))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "bad-p1"}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "bad-p2", "home": {"latitude": 28.6}}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content(patient("bad-p3", 200, 77.2)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content(patient(" ", 28.6, 77.2)))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content(unit("bad-u1", "TRUCK", 28.6, 77.2)))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON)
                        .content(reading("bad-p4", Instant.now(), 999, 98, "ALERT")))
                .andExpect(status().isBadRequest());

        http.perform(get("/api/units/bad-u1")).andExpect(status().isNotFound());
    }

    // ---- hospitals and clinics (H3b) ----

    /** Register, list, find, switch diversion with PUT (twice is harmless), and the error codes around them. */
    @Test
    void facilitiesOverHttp() throws Exception {
        http.perform(post("/api/facilities").contentType(MediaType.APPLICATION_JSON)
                        .content(hospital("api-h1", 13.0827, 80.2707, "[\"CARDIAC\"]")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.kind").value("HOSPITAL"))
                .andExpect(jsonPath("$.capabilities[0]").value("CARDIAC"))
                .andExpect(jsonPath("$.accepting").value(true));
        http.perform(post("/api/facilities").contentType(MediaType.APPLICATION_JSON)
                        .content(hospital("api-h1", 13.0827, 80.2707, "[]")))
                .andExpect(status().isConflict());

        http.perform(get("/api/facilities/api-h1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Hospital api-h1"));
        http.perform(get("/api/facilities"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == 'api-h1')]").exists());
        http.perform(get("/api/facilities/api-nowhere")).andExpect(status().isNotFound());

        for (int i = 0; i < 2; i++) {
            http.perform(put("/api/facilities/api-h1/accepting").contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"accepting": false}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.accepting").value(false));
        }
        http.perform(put("/api/facilities/api-nowhere/accepting").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accepting": true}
                                """))
                .andExpect(status().isNotFound());
    }

    /** The domain's rules surface as 400s: a clinic that accepts, an unknown capability or kind, an unknown base. */
    @Test
    void badFacilityRequestsAreRejected() throws Exception {
        http.perform(post("/api/facilities").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "api-c1", "name": "Lane Clinic", "kind": "CLINIC",
                                 "position": {"latitude": 13.08, "longitude": 80.27}, "accepting": true}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/facilities").contentType(MediaType.APPLICATION_JSON)
                        .content(hospital("api-h2", 13.08, 80.27, "[\"DENTIST\"]")))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/facilities").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "api-h3", "name": "X", "kind": "SPA", "position": {"latitude": 13.08, "longitude": 80.27}}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "api-u-nobase", "type": "NURSE", "position": {"latitude": 13.08, "longitude": 80.27},
                                 "baseId": "api-nowhere", "driver": {"name": "Ravi Kumar", "phone": "+91 98450 12345"}}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(get("/api/units/api-u-nobase")).andExpect(status().isNotFound());
    }

    /**
     * Scene to hospital over HTTP, in Kolkata (far from every other test): the ambulance belongs to the hospital,
     * the crew asks for transport with STROKE, the trip answers with the hospital and needs, a repeat is a 200, and
     * complete closes the case. A trip that has not arrived is a 409.
     */
    @Test
    void aPatientIsTakenToHospitalOverHttp() throws Exception {
        http.perform(post("/api/facilities").contentType(MediaType.APPLICATION_JSON)
                        .content(hospital("kol-h1", 22.5800, 88.3700, "[\"STROKE\"]")))
                .andExpect(status().isCreated());
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content(patient("kol-p1", 22.5726, 88.3639)))
                .andExpect(status().isCreated());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "kol-u1", "type": "AMBULANCE_ALS",
                                 "position": {"latitude": 22.5750, "longitude": 88.3650}, "baseId": "kol-h1", "driver": {"name": "Ravi Kumar", "phone": "+91 98450 12345"}}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.baseId").value("kol-h1"));

        String readingAnswer = http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON)
                        .content(criticalReading("kol-p1")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String caseId = JsonPath.read(readingAnswer, "$.openCase.id");
        service.tick();
        String tripId = JsonPath.read(http.perform(get("/api/units/kol-u1/trip"))
                .andReturn().getResponse().getContentAsString(), "$.id");

        http.perform(post("/api/trips/" + tripId + "/transport")).andExpect(status().isConflict());

        http.perform(post("/api/trips/" + tripId + "/accept")).andExpect(status().isOk());
        http.perform(post("/api/trips/" + tripId + "/arrive")).andExpect(status().isOk());
        for (int i = 0; i < 2; i++) {
            http.perform(post("/api/trips/" + tripId + "/transport").contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"needs": ["STROKE"]}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("TRANSPORTING"))
                    .andExpect(jsonPath("$.hospitalId").value("kol-h1"))
                    .andExpect(jsonPath("$.needs[0]").value("STROKE"));
        }
        http.perform(get("/api/cases/" + caseId))
                .andExpect(jsonPath("$.status").value("TRANSPORTING"));

        http.perform(post("/api/trips/" + tripId + "/complete"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DONE"));
        http.perform(get("/api/cases/" + caseId))
                .andExpect(jsonPath("$.status").value("CLOSED"));
    }

    // ---- the hospital's own views (H3c) ----

    /**
     * In Pune (far from every other test): the hospital's fleet, then the pre-alert while its ambulance brings a
     * patient in (band, needs, ETA, newest vitals), and an empty pre-alert after the handover. Unknown ids are 404.
     */
    @Test
    void aHospitalSeesItsFleetAndThePatientsComingOverHttp() throws Exception {
        http.perform(post("/api/facilities").contentType(MediaType.APPLICATION_JSON)
                        .content(hospital("pune-h1", 18.5300, 73.8600, "[\"CARDIAC\"]")))
                .andExpect(status().isCreated());
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content(patient("pune-p1", 18.5204, 73.8567)))
                .andExpect(status().isCreated());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "pune-u1", "type": "AMBULANCE_ALS",
                                 "position": {"latitude": 18.5210, "longitude": 73.8570}, "baseId": "pune-h1", "driver": {"name": "Ravi Kumar", "phone": "+91 98450 12345"}}
                                """))
                .andExpect(status().isCreated());

        http.perform(get("/api/facilities/pune-h1/units"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value("pune-u1"));
        http.perform(get("/api/facilities/pune-h1/inbound"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON)
                        .content(criticalReading("pune-p1")))
                .andExpect(status().isOk());
        service.tick();
        String tripId = JsonPath.read(http.perform(get("/api/units/pune-u1/trip"))
                .andReturn().getResponse().getContentAsString(), "$.id");
        http.perform(post("/api/trips/" + tripId + "/accept")).andExpect(status().isOk());
        http.perform(post("/api/trips/" + tripId + "/arrive")).andExpect(status().isOk());
        http.perform(post("/api/trips/" + tripId + "/transport").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"needs": ["CARDIAC"]}
                                """))
                .andExpect(status().isOk());

        http.perform(get("/api/facilities/pune-h1/inbound"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].patientId").value("pune-p1"))
                .andExpect(jsonPath("$[0].band").value("CRITICAL"))
                .andExpect(jsonPath("$[0].needs[0]").value("CARDIAC"))
                .andExpect(jsonPath("$[0].unitId").value("pune-u1"))
                .andExpect(jsonPath("$[0].etaMinutes").value(2))             // 1.05 km at 40 km/h = 1.6 min, rounded up
                .andExpect(jsonPath("$[0].latestVitals.heartRate").value(150));

        http.perform(post("/api/trips/" + tripId + "/complete")).andExpect(status().isOk());
        http.perform(get("/api/facilities/pune-h1/inbound"))
                .andExpect(jsonPath("$.length()").value(0));

        http.perform(get("/api/facilities/pune-nowhere/units")).andExpect(status().isNotFound());
        http.perform(get("/api/facilities/pune-nowhere/inbound")).andExpect(status().isNotFound());
    }

    // ---- people (B1) ----

    /** The full patient record over HTTP, emergency contact included; an unknown patient is 404. */
    @Test
    void aPatientsRecordOverHttp() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "rec-p1", "home": {"latitude": 12.93, "longitude": 77.62}, "name": "Asha Rao",
                                 "age": 68, "sex": "FEMALE",
                                 "emergencyContact": {"name": "Vikram Rao", "phone": "+91 98450 12345"}}
                                """))
                .andExpect(status().isCreated());

        http.perform(get("/api/patients/rec-p1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Asha Rao"))
                .andExpect(jsonPath("$.age").value(68))
                .andExpect(jsonPath("$.sex").value("FEMALE"))
                .andExpect(jsonPath("$.emergencyContact.phone").value("+91 98450 12345"));
        http.perform(get("/api/patients/rec-nobody")).andExpect(status().isNotFound());
    }

    /** What the API requires: a patient's name, age and sex; a unit's base and driver; a facility's phone. */
    @Test
    void missingPeopleDataIsRejected() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "req-p1", "home": {"latitude": 12.93, "longitude": 77.62}, "age": 68, "sex": "FEMALE"}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "req-p2", "home": {"latitude": 12.93, "longitude": 77.62}, "name": "Asha",
                                 "age": 150, "sex": "FEMALE"}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "req-u1", "type": "NURSE", "position": {"latitude": 12.93, "longitude": 77.62},
                                 "baseId": "api-base"}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "req-u2", "type": "NURSE", "position": {"latitude": 12.93, "longitude": 77.62},
                                 "driver": {"name": "Ravi Kumar", "phone": "+91 98450 12345"}}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "req-u3", "type": "NURSE", "position": {"latitude": 12.93, "longitude": 77.62},
                                 "baseId": "api-base", "driver": {"name": "Ravi Kumar", "phone": "not a phone"}}
                                """))
                .andExpect(status().isBadRequest());
        http.perform(post("/api/facilities").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"id": "req-h1", "name": "No Phone", "kind": "HOSPITAL",
                                 "position": {"latitude": 12.93, "longitude": 77.62}}
                                """))
                .andExpect(status().isBadRequest());

        http.perform(get("/api/units/req-u1")).andExpect(status().isNotFound());
        http.perform(get("/api/facilities/req-h1")).andExpect(status().isNotFound());
    }

    /** A complete unit shows its owner and its driver's name, but never the driver's own phone. */
    @Test
    void aUnitShowsItsDriverButNotTheirPhone() throws Exception {
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                        .content(unit("drv-u1", "AMBULANCE_BLS", 12.93, 77.62)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.baseId").value(BASE))
                .andExpect(jsonPath("$.driverName").value("Ravi Kumar"))
                .andExpect(jsonPath("$.driver").doesNotExist());
        http.perform(get("/api/units/drv-u1"))
                .andExpect(jsonPath("$.driverName").value("Ravi Kumar"))
                .andExpect(jsonPath("$.driver").doesNotExist());
    }

    /**
     * The hover card over HTTP: before a profile, the driver on file is the only person; the control room sets a
     * profile; one line rings one unit; bad lines and unknown units are refused.
     */
    @Test
    void aUnitCardShowsTheProfileAndOneLineRingsOneUnit() throws Exception {
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                .content(unit("card-u1", "AMBULANCE_ALS", 12.93, 77.62))).andExpect(status().isCreated());
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                .content(unit("card-u2", "AMBULANCE_BLS", 12.93, 77.62))).andExpect(status().isCreated());

        http.perform(get("/api/units/card-u1/card"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.baseName").value("Test Base"))
                .andExpect(jsonPath("$.staff[0].name").value("Ravi Kumar"))
                .andExpect(jsonPath("$.staff[0].role").value("DRIVER"))
                .andExpect(jsonPath("$.staff[0].phone").doesNotExist())
                .andExpect(jsonPath("$.driverPhone").value("+91 98450 12345"))   // operators only
                .andExpect(jsonPath("$.connectLine").doesNotExist())
                .andExpect(jsonPath("$.trip").doesNotExist())
                .andExpect(jsonPath("$.tripsToday").value(0));

        String profile = """
                {"vehicleNumber": "KA 01 AB 1234", "connectLine": "+91 80 4700 9001",
                 "staff": [{"name": "Ravi Kumar", "role": "DRIVER"},
                           {"name": "Meena S", "role": "PARAMEDIC", "qualification": "Diploma in Paramedicine"}],
                 "equipment": ["Defibrillator", "Oxygen"]}
                """;
        http.perform(put("/api/units/card-u1/profile").contentType(MediaType.APPLICATION_JSON).content(profile))
                .andExpect(status().isOk());
        http.perform(put("/api/units/card-u1/profile").contentType(MediaType.APPLICATION_JSON).content(profile))
                .andExpect(status().isOk());                                    // PUT twice: same result

        http.perform(get("/api/units/card-u1/card"))
                .andExpect(jsonPath("$.vehicleNumber").value("KA 01 AB 1234"))
                .andExpect(jsonPath("$.connectLine").value("+91 80 4700 9001"))
                .andExpect(jsonPath("$.staff.length()").value(2))
                .andExpect(jsonPath("$.staff[1].qualification").value("Diploma in Paramedicine"))
                .andExpect(jsonPath("$.equipment[0]").value("Defibrillator"));

        http.perform(put("/api/units/card-u2/profile").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"connectLine\": \"+91 80 4700 9001\"}"))
                .andExpect(status().isConflict());
        http.perform(put("/api/units/card-u2/profile").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"connectLine\": \"call the depot\"}"))
                .andExpect(status().isBadRequest());
        http.perform(put("/api/units/card-u2/profile").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"staff\": [{\"name\": \"Anil\", \"role\": \"PILOT\"}]}"))
                .andExpect(status().isBadRequest());
        http.perform(get("/api/units/nobody/card")).andExpect(status().isNotFound());
        http.perform(put("/api/units/nobody/profile").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isNotFound());
    }

    /** The tests run without the road graph: the route is the straight line at 40 km/h, start and end only. */
    @Test
    void aRouteOverHttpIsTheStraightLineWithoutTheRoadGraph() throws Exception {
        Location from = new Location(12.97, 77.59);
        Location to = new Location(13.07, 77.59);

        String body = http.perform(get("/api/route").param("fromLat", "12.97").param("fromLon", "77.59")
                        .param("toLat", "13.07").param("toLon", "77.59").param("emergency", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.points.length()").value(2))
                .andExpect(jsonPath("$.points[0][0]").value(12.97))
                .andExpect(jsonPath("$.points[1][0]").value(13.07))
                .andReturn().getResponse().getContentAsString();

        double km = from.distanceKmTo(to);
        assertEquals(km * 1000, ((Number) JsonPath.read(body, "$.metres")).doubleValue(), 1e-6);
        assertEquals(km / 40 * 3600, ((Number) JsonPath.read(body, "$.seconds")).doubleValue(), 1e-6);
    }

    @Test
    void aBadRouteQuestionIs400() throws Exception {
        http.perform(get("/api/route").param("fromLat", "12.97").param("fromLon", "77.59").param("toLat", "13.07"))
                .andExpect(status().isBadRequest());
        http.perform(get("/api/route").param("fromLat", "95").param("fromLon", "77.59")
                        .param("toLat", "13.07").param("toLon", "77.59"))
                .andExpect(status().isBadRequest());
        http.perform(get("/api/route").param("fromLat", "abc").param("fromLon", "77.59")
                        .param("toLat", "13.07").param("toLon", "77.59"))
                .andExpect(status().isBadRequest());
    }

    /** Add, replace, list, remove (twice: safe to repeat). */
    @Test
    void incidentsCanBeAddedListedAndRemoved() throws Exception {
        String jam = """
                {"id": "api-silk-board", "position": {"latitude": 12.917, "longitude": 77.623},
                 "radiusMetres": 300, "speedFactor": 0.2}""";
        String closed = jam.replace("0.2", "0");
        http.perform(post("/api/incidents").contentType(MediaType.APPLICATION_JSON).content(jam))
                .andExpect(status().isCreated());
        http.perform(post("/api/incidents").contentType(MediaType.APPLICATION_JSON).content(closed))
                .andExpect(status().isCreated());

        http.perform(get("/api/incidents"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == 'api-silk-board')].speedFactor").value(0.0))
                .andExpect(jsonPath("$[?(@.id == 'api-silk-board')].centre.latitude").value(12.917))
                .andExpect(jsonPath("$[?(@.id == 'api-silk-board')].radiusMetres").value(300.0));

        http.perform(delete("/api/incidents/api-silk-board")).andExpect(status().isNoContent());
        http.perform(delete("/api/incidents/api-silk-board")).andExpect(status().isNoContent());
        http.perform(get("/api/incidents"))
                .andExpect(jsonPath("$[?(@.id == 'api-silk-board')]").isEmpty());
    }

    @Test
    void aBadIncidentIs400() throws Exception {
        String[] bad = {
                "{\"id\": \"x\", \"radiusMetres\": 300, \"speedFactor\": 0.2}",
                "{\"id\": \"x\", \"position\": {\"latitude\": 12.9, \"longitude\": 77.6}, \"radiusMetres\": 0, \"speedFactor\": 0.2}",
                "{\"id\": \"x\", \"position\": {\"latitude\": 12.9, \"longitude\": 77.6}, \"radiusMetres\": 300, \"speedFactor\": 1}",
                "{\"id\": \" \", \"position\": {\"latitude\": 12.9, \"longitude\": 77.6}, \"radiusMetres\": 300, \"speedFactor\": 0.2}"
        };
        for (String body : bad) {
            http.perform(post("/api/incidents").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
    }

    // ---------- the dispatcher's overrides (A2c); each in its own city, so the background tick cannot mix them ----------

    // registers a patient, sends a critical reading and returns the new case's id
    private String criticalCase(String patientId, double latitude, double longitude) throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                .content(patient(patientId, latitude, longitude))).andExpect(status().isCreated());
        String answer = http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON)
                        .content(criticalReading(patientId)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.openCase.id");
    }

    private void addUnit(String id, String type, double latitude, double longitude) throws Exception {
        http.perform(post("/api/units").contentType(MediaType.APPLICATION_JSON)
                .content(unit(id, type, latitude, longitude))).andExpect(status().isCreated());
    }

    private static String reason(String text) {
        return "{\"reason\": \"%s\"}".formatted(text);
    }

    private static String send(String unitId, String text) {
        return "{\"unitId\": \"%s\", \"reason\": \"%s\"}".formatted(unitId, text);
    }

    @Test
    void aDispatcherCancelsACaseAndItsUnitIsFree() throws Exception {
        addUnit("chennai-u1", "AMBULANCE_ALS", 13.0850, 80.2750);
        String caseId = criticalCase("chennai-p1", 13.0827, 80.2707);
        service.tick();
        http.perform(get("/api/units/chennai-u1")).andExpect(jsonPath("$.status").value("ASSIGNED"));

        http.perform(post("/api/cases/" + caseId + "/cancel").contentType(MediaType.APPLICATION_JSON)
                        .content(reason("the son called, she is fine")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        http.perform(post("/api/cases/" + caseId + "/cancel").contentType(MediaType.APPLICATION_JSON)
                        .content(reason("again")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        http.perform(get("/api/units/chennai-u1")).andExpect(jsonPath("$.status").value("AVAILABLE"));
        http.perform(post("/api/cases/no-such-case/cancel").contentType(MediaType.APPLICATION_JSON)
                .content(reason("why"))).andExpect(status().isNotFound());
    }

    @Test
    void anOverrideWithoutAReasonIs400() throws Exception {
        String[] bad = {"{}", "{\"reason\": \" \"}", "{\"reason\": \"" + "x".repeat(201) + "\"}"};
        for (String body : bad) {
            http.perform(post("/api/cases/any/cancel").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
            http.perform(post("/api/units/any/out-of-service").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        http.perform(post("/api/cases/any/send").contentType(MediaType.APPLICATION_JSON).content(reason("no unit")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aDispatcherSendsAnotherUnitInsteadOfTheEnginesChoice() throws Exception {
        addUnit("kolkata-near", "AMBULANCE_ALS", 22.5730, 88.3640);
        addUnit("kolkata-far", "AMBULANCE_ALS", 22.6200, 88.4000);
        addUnit("kolkata-nurse", "NURSE", 22.6000, 88.3639);        // farther than the ambulance: not sent as a first responder
        String caseId = criticalCase("kolkata-p1", 22.5726, 88.3639);
        service.tick();
        http.perform(get("/api/units/kolkata-near")).andExpect(jsonPath("$.status").value("ASSIGNED"));

        // a nurse cannot carry a critical patient to hospital
        http.perform(post("/api/cases/" + caseId + "/send").contentType(MediaType.APPLICATION_JSON)
                        .content(send("kolkata-nurse", "closest")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("send one of: AMBULANCE_ALS, AMBULANCE_BLS")));

        String trip = http.perform(post("/api/cases/" + caseId + "/send").contentType(MediaType.APPLICATION_JSON)
                        .content(send("kolkata-far", "near crew is new")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unitId").value("kolkata-far"))
                .andExpect(jsonPath("$.role").value("PRIMARY"))
                .andReturn().getResponse().getContentAsString();
        String tripId = JsonPath.read(trip, "$.id");
        http.perform(post("/api/cases/" + caseId + "/send").contentType(MediaType.APPLICATION_JSON)
                        .content(send("kolkata-far", "again")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(tripId));

        http.perform(get("/api/units/kolkata-near")).andExpect(jsonPath("$.status").value("AVAILABLE"));
        http.perform(get("/api/cases/" + caseId)).andExpect(jsonPath("$.status").value("RESPONDING"));
        http.perform(post("/api/cases/" + caseId + "/send").contentType(MediaType.APPLICATION_JSON)
                .content(send("no-such-unit", "why"))).andExpect(status().isNotFound());
    }

    @Test
    void aUnitTakenOutOfServiceIsReplacedAndCanComeBack() throws Exception {
        addUnit("hyderabad-u1", "AMBULANCE_ALS", 17.3860, 78.4870);
        addUnit("hyderabad-u2", "AMBULANCE_ALS", 17.4400, 78.5200);
        String caseId = criticalCase("hyderabad-p1", 17.3850, 78.4867);
        service.tick();
        http.perform(get("/api/units/hyderabad-u1")).andExpect(jsonPath("$.status").value("ASSIGNED"));

        http.perform(post("/api/units/hyderabad-u1/out-of-service").contentType(MediaType.APPLICATION_JSON)
                        .content(reason("flat tyre")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OFFLINE"));
        http.perform(post("/api/units/hyderabad-u1/out-of-service").contentType(MediaType.APPLICATION_JSON)
                        .content(reason("again")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OFFLINE"));

        service.tick();                                 // the case waits again, and the next-best unit is sent
        http.perform(get("/api/units/hyderabad-u2/trip"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.caseId").value(caseId));

        http.perform(post("/api/units/hyderabad-u1/back-in-service"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AVAILABLE"));
        http.perform(post("/api/units/no-such-unit/out-of-service").contentType(MediaType.APPLICATION_JSON)
                .content(reason("why"))).andExpect(status().isNotFound());
    }

    @Test
    void aPatientsVitalsComeBackOldestFirst() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                .content(patient("trend-p1", 18.5204, 73.8567))).andExpect(status().isCreated());
        Instant now = Instant.now();
        for (int minutesAgo : new int[] {5, 1}) {                        // the time window: JdbcVitalsRepositoryTest
            http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON)
                    .content(reading("trend-p1", now.minusSeconds(minutesAgo * 60L), 70 + minutesAgo % 10, 97, "ALERT")))
                    .andExpect(status().isOk());
        }

        http.perform(get("/api/patients/trend-p1/vitals"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].heartRate").value(75))           // 5 min ago
                .andExpect(jsonPath("$[1].heartRate").value(71));          // 1 min ago
        http.perform(get("/api/patients/trend-p1/vitals?hours=0")).andExpect(status().isBadRequest());
        http.perform(get("/api/patients/trend-p1/vitals?hours=73")).andExpect(status().isBadRequest());
        http.perform(get("/api/patients/nobody/vitals")).andExpect(status().isNotFound());
    }

    @Test
    void aReadingCanSayThePatientIsOnOxygen() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                .content(patient("oxygen-p1", 26.9124, 75.7873))).andExpect(status().isCreated());
        String onOxygen = """
                {"patientId": "oxygen-p1", "timeStamp": "%s", "heartRate": 80, "spo2": 95, "systolicBp": 120,
                 "diastolicBp": 80, "respRate": 16, "temperature": 37.0, "consciousness": "ALERT", "onOxygen": true}
                """.formatted(Instant.now());

        http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON).content(onOxygen))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("ACCEPTED"));
        http.perform(get("/api/patients/oxygen-p1/vitals"))
                .andExpect(jsonPath("$[0].onOxygen").value(true));
    }

    // ---------- the medical record (2b) ----------

    private static final String COPD_RECORD = """
            {"bloodGroup": "O+", "spo2TargetLowered": true,
             "allergies": [{"substance": "Sulfa drugs", "reaction": "Hives"}],
             "conditions": [{"name": "COPD", "sinceYear": 2015}],
             "medicines": [{"name": "Tiotropium inhaler", "dose": "18 mcg", "howOften": "Once a day"}],
             "reports": [{"title": "Spirometry", "date": "2026-10-02", "finding": "Severe obstruction"}]}
            """;

    @Test
    void aMedicalRecordIsStoredWholeAndCanBeSentAgain() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                .content(patient("record-p1", 15.2993, 74.1240))).andExpect(status().isCreated());
        http.perform(get("/api/patients/record-p1/record"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.spo2TargetLowered").value(false))
                .andExpect(jsonPath("$.allergies").isEmpty());

        for (int i = 0; i < 2; i++) {                                       // PUT is safe to repeat
            http.perform(put("/api/patients/record-p1/record").contentType(MediaType.APPLICATION_JSON).content(COPD_RECORD))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.bloodGroup").value("O+"));
        }

        http.perform(get("/api/patients/record-p1/record"))
                .andExpect(jsonPath("$.spo2TargetLowered").value(true))
                .andExpect(jsonPath("$.allergies[0].substance").value("Sulfa drugs"))
                .andExpect(jsonPath("$.conditions[0].sinceYear").value(2015))
                .andExpect(jsonPath("$.medicines[0].howOften").value("Once a day"))
                .andExpect(jsonPath("$.reports[0].date").value("2026-10-02"));
    }

    @Test
    void aBrokenRecordIs400AndAnUnknownPatient404() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                .content(patient("record-p2", 15.30, 74.13))).andExpect(status().isCreated());
        String[] bad = {
                "{\"bloodGroup\": \"C+\"}",
                "{\"allergies\": [{\"reaction\": \"Rash\"}]}",
                "{\"reports\": [{\"title\": \"ECG\"}]}",
                "{\"conditions\": [{\"name\": \"Asthma\", \"sinceYear\": 1800}]}"
        };
        for (String body : bad) {
            http.perform(put("/api/patients/record-p2/record").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        http.perform(get("/api/patients/nobody/record")).andExpect(status().isNotFound());
        http.perform(put("/api/patients/nobody/record").contentType(MediaType.APPLICATION_JSON).content(COPD_RECORD))
                .andExpect(status().isNotFound());
    }

    @Test
    void news2IsScoredOnScale2OnceTheOxygenTargetIsLowered() throws Exception {
        http.perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON)
                .content(patient("copd-p1", 15.31, 74.12))).andExpect(status().isCreated());
        http.perform(get("/api/patients/copd-p1/news2")).andExpect(status().isNotFound());   // no readings yet

        http.perform(post("/api/readings").contentType(MediaType.APPLICATION_JSON)
                .content(reading("copd-p1", Instant.now(), 75, 89, "ALERT"))).andExpect(status().isOk());
        http.perform(get("/api/patients/copd-p1/news2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.score").value(3))
                .andExpect(jsonPath("$.band").value("MEDIUM"))
                .andExpect(jsonPath("$.spo2Scale").value(1))
                .andExpect(jsonPath("$.factors[0]").value("SpO2 89: 91 or less (+3)"));

        http.perform(put("/api/patients/copd-p1/record").contentType(MediaType.APPLICATION_JSON).content(COPD_RECORD))
                .andExpect(status().isOk());
        http.perform(get("/api/patients/copd-p1/news2"))
                .andExpect(jsonPath("$.score").value(0))
                .andExpect(jsonPath("$.band").value("LOW"))
                .andExpect(jsonPath("$.spo2Scale").value(2));
    }
}
