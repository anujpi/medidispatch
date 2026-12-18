package com.medidispatch.service;

import com.medidispatch.core.domain.Facility;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.service.persistence.TestDatabase;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import com.medidispatch.sim.HttpSimulation;
import com.medidispatch.sim.LiveConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.net.URI;
import java.time.Duration;

import static org.junit.jupiter.api.Assertions.*;

/**
 * End to end: the Bangalore simulator drives the REAL application over real HTTP, on a real Postgres.
 * <p>
 * {@code webEnvironment = RANDOM_PORT} starts the embedded web server on a free port ({@link LocalServerPort} says
 * which), so the simulator connects exactly like it would to a deployed service: readings, the live feed, the crews'
 * steps, all over the network stack.
 * <p>
 * A small city at the top speed, with no unit failures and many illnesses, so a case goes from the first reading to
 * CLOSED within seconds.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"medidispatch.security.demo-code=" + SimulatorOverHttpTest.CODE,
                "medidispatch.security.demo-code-for-staff=true",
                "medidispatch.security.operators=" + SimulatorOverHttpTest.OPERATOR})
@Import(TestDatabaseConfig.class)
class SimulatorOverHttpTest {

    /** The demo code and operator phone the simulator logs in with, set on the service for this test. */
    static final String CODE = "482913";
    static final String OPERATOR = "+91 90000 11111";

    /** 8 patients, 2 ALS, 2 BLS, 2 nurses, 1 doctor, 400 illnesses an hour, no failures, top speed. */
    private static final LiveConfig SMALL_FAST_CITY = new LiveConfig(42, 30, 8, 2, 2, 2, 1, 400, 0, 0, 0,
            Duration.ofMinutes(20), 300);

    private static final Duration WAIT = Duration.ofSeconds(90);

    @LocalServerPort
    private int port;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private DispatchService service;

    @BeforeEach
    void emptyDatabase() {
        TestDatabase.resetApp();
    }

    @Test
    void aSimulatedPatientIsServedFromFirstReadingToClosedCaseOverHttp() throws InterruptedException {
        HttpSimulation city = new HttpSimulation(SMALL_FAST_CITY, URI.create("http://localhost:" + port), OPERATOR, CODE);
        city.setUp();
        city.start();
        try {
            long deadline = System.nanoTime() + WAIT.toNanos();
            while (closedCases() == 0 && System.nanoTime() < deadline) {
                Thread.sleep(250);
            }
            assertTrue(closedCases() > 0, "no case was closed within " + WAIT + ": " + city.status());
            assertTrue(city.readingsSent() > 0);
            assertTrue(city.tripsFinished() > 0);
            assertEquals(0, city.errors(), city.status());
        } finally {
            city.stop();
        }
        assertEquals(10, service.facilities().size());            // the six hospitals and four clinics
        // SEC2b: every patient has a phone and a paired wearable, and the readings came in with the device keys
        assertEquals(8, jdbc.sql("SELECT count(*) FROM patients WHERE phone IS NOT NULL").query(Integer.class).single());
        assertEquals(8, jdbc.sql("SELECT count(*) FROM devices WHERE revoked_at IS NULL").query(Integer.class).single());
        assertTrue(jdbc.sql("SELECT count(*) FROM devices WHERE last_seen_at IS NOT NULL").query(Integer.class).single() > 0);
        assertEquals("p001", service.findPatientByPhone("7000000001").orElseThrow().id());
    }

    /**
     * Scene to hospital over HTTP: a crew takes a serious patient in, the service picks the hospital, the ambulance
     * drives there and hands over. The trip then holds its hospital and is DONE, and its case is CLOSED.
     */
    @Test
    void aSimulatedPatientIsTakenToHospitalAndHandedOver() throws InterruptedException {
        HttpSimulation city = new HttpSimulation(SMALL_FAST_CITY, URI.create("http://localhost:" + port), OPERATOR, CODE);
        city.setUp();
        city.start();
        try {
            long deadline = System.nanoTime() + WAIT.toNanos();
            while (handedOver() == 0 && System.nanoTime() < deadline) {
                Thread.sleep(250);
            }
            assertTrue(handedOver() > 0, "nobody was handed over at a hospital within " + WAIT + ": " + city.status());
            assertTrue(city.transported() > 0);
            assertEquals(0, city.errors(), city.status());
            String hospital = jdbc.sql("""
                    SELECT a.hospital_id FROM assignments a JOIN cases c ON c.id = a.case_id
                    WHERE a.hospital_id IS NOT NULL AND a.status = 'DONE' AND c.status = 'CLOSED' LIMIT 1
                    """).query(String.class).single();
            assertTrue(hospital.startsWith("blr-h-"), hospital);  // a hospital, never a clinic
        } finally {
            city.stop();
        }
    }

    /**
     * A second run carries on with the city the first one registered: nothing is registered twice (that would be
     * refused), and a unit taken off duty while no simulator ran is back in service.
     */
    @Test
    void aSecondRunCarriesOnWithTheSameCity() {
        URI url = URI.create("http://localhost:" + port);
        HttpSimulation first = new HttpSimulation(SMALL_FAST_CITY, url, OPERATOR, CODE);
        assertFalse(first.setUp());                                   // an empty database: registered
        first.stop();
        long facilities = count("facilities");
        long patients = count("patients");
        String unitId = jdbc.sql("SELECT id FROM units ORDER BY id LIMIT 1").query(String.class).single();
        service.takeOutOfService(unitId, "flat tyre");

        HttpSimulation second = new HttpSimulation(SMALL_FAST_CITY, url, OPERATOR, CODE);
        assertTrue(second.setUp());                                   // the same city: carried on with
        second.stop();

        assertEquals(facilities, count("facilities"));
        assertEquals(patients, count("patients"));
        assertEquals(ResourceStatus.AVAILABLE, service.findUnit(unitId).orElseThrow().status());
    }

    /** A different city on top of this one would collide on ids, so set-up refuses it and says how to start afresh. */
    @Test
    void setUpRefusesADifferentCity() {
        service.registerFacility(Facility.clinic("old-clinic", "Left Over", new Location(12.97, 77.59)));
        HttpSimulation city = new HttpSimulation(SMALL_FAST_CITY, URI.create("http://localhost:" + port), OPERATOR, CODE);

        IllegalStateException refused = assertThrows(IllegalStateException.class, () -> city.setUp());

        assertTrue(refused.getMessage().contains("docker compose down -v"), refused.getMessage());
        city.stop();
    }

    private long count(String table) {
        return jdbc.sql("SELECT count(*) FROM " + table).query(Long.class).single();
    }

    private long handedOver() {
        return jdbc.sql("SELECT count(*) FROM assignments WHERE hospital_id IS NOT NULL AND status = 'DONE'")
                .query(Long.class).single();
    }

    private long closedCases() {
        return jdbc.sql("SELECT count(*) FROM cases WHERE status = 'CLOSED'").query(Long.class).single();
    }
}
