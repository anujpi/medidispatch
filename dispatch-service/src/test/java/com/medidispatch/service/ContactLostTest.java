package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.Consciousness;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.VitalsReading;
import com.medidispatch.service.persistence.TestDatabase;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The "no contact" mark through {@link DispatchService#tick()}, on the real database.
 *
 * <p>The engine runs on the system clock, so time is passed by moving every stored time into the past
 * ({@link #pass}). The checks then see the same ages they would after really waiting.
 */
@SpringBootTest
@Import(TestDatabaseConfig.class)
class ContactLostTest {

    // Two points in central Delhi, under 1 km apart.
    private static final Location HOME = new Location(28.6139, 77.2090);
    private static final Location NEARBY = new Location(28.6200, 77.2150);

    @Autowired
    private DispatchService service;

    @Autowired
    private JdbcClient jdbc;

    @BeforeEach
    void emptyTablesAndJudgeAtOnce() {
        TestDatabase.resetApp();
        service.setStartupGrace(Duration.ZERO);
    }

    // the service is shared with other test classes
    @AfterEach
    void restoreTheGrace() {
        service.setStartupGrace(DispatchService.STARTUP_GRACE);
    }

    @Test
    void aUnitSilentForThirtySecondsIsMarkedAndTheCaseStaysResponding() {
        String tripId = tripOnTheWay("p1", "u1");
        service.reportPosition("u1", NEARBY);
        int chatLines = chatLines();

        pass(31);
        service.tick();

        TripInfo trip = onlyActiveTrip();
        assertEquals(tripId, trip.id());
        assertEquals(AssignmentStatus.EN_ROUTE, trip.status());
        assertNotNull(trip.contactLostAt());
        assertEquals(CaseStatus.RESPONDING, service.findCase(trip.caseId()).orElseThrow().status());
        assertEquals(chatLines, chatLines(), "the patient is not told");
    }

    @Test
    void theMarkIsClearedWhenTheUnitIsHeardAgain() {
        tripOnTheWay("p1", "u1");
        service.reportPosition("u1", NEARBY);
        pass(31);
        service.tick();
        Instant statusSince = onlyActiveTrip().statusSince();
        int chatLines = chatLines();

        service.reportPosition("u1", NEARBY);
        service.tick();

        assertNull(onlyActiveTrip().contactLostAt());
        assertEquals(statusSince, onlyActiveTrip().statusSince());
        assertEquals(chatLines, chatLines(), "the patient is not told");
    }

    @Test
    void aUnitStillSilentAfterTwoMinutesLosesTheTrip() {
        String tripId = tripOnTheWay("p1", "u1");
        service.reportPosition("u1", NEARBY);
        pass(31);
        service.tick();

        pass(91);
        service.tick();

        assertEquals(AssignmentStatus.FAILED, service.findTrip(tripId).orElseThrow().status());
        assertEquals(ResourceStatus.OFFLINE, service.findUnit("u1").orElseThrow().status());
    }

    @Test
    void aUnitThatNeverSentAPositionIsMarkedButNotFailed() {
        String tripId = tripOnTheWay("p1", "u1");

        pass(31);
        service.tick();
        assertNotNull(onlyActiveTrip().contactLostAt());

        pass(600);
        service.tick();

        TripInfo trip = service.findTrip(tripId).orElseThrow();
        assertEquals(AssignmentStatus.EN_ROUTE, trip.status());
        assertNotNull(trip.contactLostAt());
    }

    /**
     * The older trip is checked first and its write fails (a database trigger refuses it). The newer trip must still
     * be marked: each trip is checked in its own transaction.
     */
    @Test
    void oneTripThatCannotBeCheckedDoesNotStopTheOthers() {
        String broken = tripOnTheWay("p1", "u1");
        pass(5);
        String healthy = tripOnTheWay("p2", "u2");
        jdbc.sql("""
                CREATE FUNCTION refuse_update() RETURNS trigger LANGUAGE plpgsql AS
                $$ BEGIN RAISE EXCEPTION 'this trip cannot be written'; END $$""").update();
        try {
            // refuses only the mark, so time can still pass for this trip. The id is a UUID the engine made, so it is
            // safe to put in the statement (triggers take no parameters)
            jdbc.sql("CREATE TRIGGER refuse_one_trip BEFORE UPDATE ON assignments FOR EACH ROW WHEN (OLD.id = '"
                    + broken + "' AND OLD.contact_lost_at IS DISTINCT FROM NEW.contact_lost_at) "
                    + "EXECUTE FUNCTION refuse_update()").update();

            pass(31);
            service.tick();

            assertNull(service.findTrip(broken).orElseThrow().contactLostAt());
            assertNotNull(service.findTrip(healthy).orElseThrow().contactLostAt());
        } finally {
            jdbc.sql("DROP FUNCTION refuse_update() CASCADE").update();
        }
    }

    // a new patient and unit, dispatched and accepted
    private String tripOnTheWay(String patientId, String unitId) {
        service.registerPatient(new Patient(patientId, HOME));
        service.registerUnit(unitId, ResourceType.AMBULANCE_ALS, NEARBY, null, null);
        // every vital far out of range: CRITICAL
        service.submitReading(new VitalsReading(patientId, Instant.now(), 150, 80, 80, 50, 35, 39.5,
                Consciousness.UNRESPONSIVE));
        service.tick();
        String tripId = service.activeTripOf(unitId).orElseThrow().id();
        service.acceptTrip(tripId);
        return tripId;
    }

    private TripInfo onlyActiveTrip() {
        List<TripInfo> trips = service.snapshot().activeTrips();
        assertEquals(1, trips.size());
        return trips.get(0);
    }

    // one statement, so the background tick never sees half the times moved
    private void pass(int seconds) {
        jdbc.sql("""
                        WITH trips AS (
                            UPDATE assignments SET assigned_at = assigned_at - make_interval(secs => :s),
                                status_since = status_since - make_interval(secs => :s),
                                contact_lost_at = contact_lost_at - make_interval(secs => :s))
                        UPDATE units SET last_seen_at = last_seen_at - make_interval(secs => :s),
                            last_moved_at = last_moved_at - make_interval(secs => :s)""")
                .param("s", seconds)
                .update();
    }

    private int chatLines() {
        return jdbc.sql("SELECT count(*) FROM chat_messages").query(Integer.class).single();
    }
}
