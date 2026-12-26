package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentRole;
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
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The "no contact" mark through {@link DispatchService#tick()}, on the real database.
 *
 * <p>The engine runs on the system clock, so time is passed by moving every stored time into the past
 * ({@link #pass}). The checks then see the same ages they would after really waiting.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabaseConfig.class)
class ContactLostTest {

    // Two points in central Delhi, under 1 km apart.
    private static final Location HOME = new Location(28.6139, 77.2090);
    private static final Location NEARBY = new Location(28.6200, 77.2150);

    @Autowired
    private DispatchService service;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private MockMvc http;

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
    void aCrewStillMarkedAfterSixtySecondsGetsABackupBesideIt() {
        String tripId = silentCrew("p1", "u1");
        service.registerUnit("u2", ResourceType.AMBULANCE_ALS, NEARBY, null, null);

        pass(50);
        service.tick();
        assertEquals(1, service.snapshot().activeTrips().size(), "not before the mark is 60 seconds old");
        pass(11);
        service.tick();

        TripInfo backup = service.activeTripOf("u2").orElseThrow();
        assertEquals(AssignmentRole.BACKUP, backup.role());
        assertEquals(AssignmentStatus.ASSIGNED, backup.status());
        assertEquals("BACKUP", jdbc.sql("SELECT role FROM assignments WHERE id = ?")
                .param(backup.id()).query(String.class).single());
        TripInfo first = service.findTrip(tripId).orElseThrow();
        assertEquals(AssignmentRole.PRIMARY, first.role());
        assertEquals(AssignmentStatus.EN_ROUTE, first.status());
        assertStillResponding(first.caseId());
        assertEquals("u1", service.helpFor("p1").orElseThrow().unitId());
        assertEquals(List.of("U1 has been sent", "U1 is on its way"), chat());
    }

    @Test
    void theBackupThatArrivesFirstTakesTheCaseAndTheSilentUnitGoesOffline() {
        String tripId = silentCrew("p1", "u1");
        String backupId = backupFor("u2");
        String caseId = service.findTrip(tripId).orElseThrow().caseId();

        service.acceptTrip(backupId);
        service.tick();
        assertEquals("u1", service.helpFor("p1").orElseThrow().unitId());
        assertEquals(List.of("U1 has been sent", "U1 is on its way"), chat());

        service.arrive(backupId);
        service.tick();

        TripInfo main = onlyActiveTrip();
        assertEquals(backupId, main.id());
        assertEquals(AssignmentRole.PRIMARY, main.role());
        assertEquals(AssignmentStatus.ARRIVED, main.status());
        TripInfo first = service.findTrip(tripId).orElseThrow();
        assertEquals(AssignmentRole.BACKUP, first.role());
        assertEquals(AssignmentStatus.CANCELLED, first.status());
        assertEquals(ResourceStatus.OFFLINE, service.findUnit("u1").orElseThrow().status());
        assertStillResponding(caseId);
        assertEquals("u2", service.helpFor("p1").orElseThrow().unitId());
        assertEquals(List.of("U1 has been sent", "U1 is on its way", "U2 has arrived"), chat());
    }

    @Test
    void aUnitStillSilentAfterTenMinutesLosesTheTripToItsBackup() {
        String tripId = silentCrew("p1", "u1");
        String backupId = backupFor("u2");
        service.acceptTrip(backupId);

        pass(400);
        service.reportPosition("u2", HOME);
        service.tick();
        assertEquals(AssignmentStatus.EN_ROUTE, service.findTrip(tripId).orElseThrow().status(), "not yet 10 minutes");

        pass(200);
        service.reportPosition("u2", NEARBY);
        // twice: a tick that ran between the two lines above would have marked the backup, which the first one clears
        service.tick();
        service.tick();

        assertEquals(AssignmentStatus.FAILED, service.findTrip(tripId).orElseThrow().status());
        assertEquals(ResourceStatus.OFFLINE, service.findUnit("u1").orElseThrow().status());
        TripInfo main = onlyActiveTrip();
        assertEquals(backupId, main.id());
        assertEquals(AssignmentRole.PRIMARY, main.role());
        assertStillResponding(main.caseId());
        assertEquals("u2", service.helpFor("p1").orElseThrow().unitId());
        // the only new line is the one every failed main trip gets; nothing names the backup or the lost contact
        assertEquals(List.of("U1 has been sent", "U1 is on its way", "U1 can't make it; another unit is being sent"),
                chat());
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

    @Test
    void thePatientSeesASilentCrewAndThenTheBackup() {
        tripOnTheWay("p1", "u1");
        service.reportPosition("u1", NEARBY);
        HelpInfo help = help();
        assertNull(help.contactLost());
        assertNull(help.backup());
        assertNotNull(help.etaMinutes());

        pass(31);
        service.tick();

        help = help();
        assertEquals(HelpInfo.Kind.SILENT, help.contactLost().kind());
        assertEquals(service.findUnit("u1").orElseThrow().lastSeenAt(), help.contactLost().since());
        assertFalse(help.contactLost().noneFree());
        assertNull(help.etaMinutes());
        assertEquals(NEARBY.latitude(), help.unitLatitude());
        assertNull(help.backup());

        backupFor("u2");

        help = help();
        assertEquals("u1", help.unitId());
        assertFalse(help.contactLost().noneFree());
        HelpInfo.Backup backup = help.backup();
        assertEquals("u2", backup.unitId());
        assertEquals(ResourceType.AMBULANCE_ALS, backup.unitType());
        assertEquals(AssignmentStatus.ASSIGNED, backup.tripStatus());
        assertNotNull(backup.etaMinutes());
        assertEquals(NEARBY.latitude(), backup.unitLatitude());
        assertEquals(NEARBY.longitude(), backup.unitLongitude());
        assertFalse(backup.contactLost());
        assertNull(help.withoutPositions().backup().unitLatitude());
        assertNull(help.withoutPositions().backup().unitLongitude());
        assertEquals("u2", help.withoutPositions().backup().unitId());
        assertEquals(List.of("U1 has been sent", "U1 is on its way"), chat());
    }

    @Test
    void withNoUnitFreeThePatientIsToldOnceTheBackupIsOverdue() {
        silentCrew("p1", "u1");

        pass(65);
        service.tick();
        assertFalse(help().contactLost().noneFree(), "one more tick may still send a backup");

        pass(6);
        service.tick();
        assertTrue(help().contactLost().noneFree());
        assertNull(help().backup());
        assertEquals(List.of("U1 has been sent", "U1 is on its way"), chat());
    }

    @Test
    void aCrewNeverHeardIsMarkedSinceTheMark() {
        tripOnTheWay("p1", "u1");
        pass(31);
        service.tick();

        HelpInfo.ContactLost lost = help().contactLost();
        assertEquals(HelpInfo.Kind.NEVER, lost.kind());
        assertEquals(onlyActiveTrip().contactLostAt(), lost.since());
    }

    @Test
    void aCrewThatReportsButDoesNotMoveIsStill() {
        tripOnTheWay("p1", "u1");
        service.reportPosition("u1", HOME);
        pass(121);
        service.reportPosition("u1", HOME);
        service.tick();

        HelpInfo.ContactLost lost = help().contactLost();
        assertEquals(HelpInfo.Kind.STILL, lost.kind());
        assertEquals(onlyActiveTrip().contactLostAt(), lost.since());
    }

    @Test
    void aCrewHeardAgainIsNeverShownAsStopped() {
        silentCrew("p1", "u1");
        assertEquals(HelpInfo.Kind.SILENT, help().contactLost().kind());

        service.reportPosition("u1", HOME);                  // no tick yet: the mark may still be on the trip

        assertNull(help().contactLost());
        assertNotNull(help().etaMinutes());
    }

    @Test
    void bothCrewsOutOfContactLeavesNoMinutesAtAll() {
        silentCrew("p1", "u1");
        String backupId = backupFor("u2");
        service.acceptTrip(backupId);
        service.reportPosition("u2", NEARBY);
        pass(31);
        service.tick();

        HelpInfo help = help();
        assertNull(help.etaMinutes());
        assertTrue(help.backup().contactLost());
        assertNull(help.backup().etaMinutes());
        assertEquals(new CrewBackup("u2", null), service.crewBackupOf("u1").orElseThrow());
    }

    @Test
    void aFirstCrewThatIsBackHearsOfTheBackupStillComing() {
        silentCrew("p1", "u1");
        backupFor("u2");
        service.reportPosition("u1", HOME);
        service.tick();

        HelpInfo help = help();
        assertNull(help.contactLost());
        assertNotNull(help.etaMinutes());
        assertEquals("u2", help.backup().unitId());
        assertEquals(new CrewBackup("u2", help.backup().etaMinutes()), service.crewBackupOf("u1").orElseThrow());
        assertTrue(service.crewBackupOf("u2").isEmpty(), "the backup's own crew is told nothing");
    }

    @Test
    void aBackupThatArrivesFirstLeavesNeitherObject() {
        silentCrew("p1", "u1");
        String backupId = backupFor("u2");
        service.acceptTrip(backupId);
        service.arrive(backupId);
        service.tick();

        assertNull(help().contactLost());
        assertNull(help().backup());
        assertTrue(service.crewBackupOf("u1").isEmpty());
        assertTrue(service.crewBackupOf("u2").isEmpty());
    }

    @Test
    @WithMockUser(roles = "OPERATOR")
    void theCrewsBackupQuestionIsAnsweredOverHttp() throws Exception {
        silentCrew("p1", "u1");
        backupFor("u2");

        http.perform(get("/api/units/u1/backup")).andExpect(status().isOk())
                .andExpect(jsonPath("$.unitId").value("u2"))
                .andExpect(jsonPath("$.etaMinutes").isNumber());
        http.perform(get("/api/units/u2/backup")).andExpect(status().isNoContent());
    }

    private HelpInfo help() {
        return service.helpFor("p1").orElseThrow();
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

    // a trip on the way whose crew was heard once and then fell silent long enough to be marked
    private String silentCrew(String patientId, String unitId) {
        String tripId = tripOnTheWay(patientId, unitId);
        service.reportPosition(unitId, NEARBY);
        pass(31);
        service.tick();
        return tripId;
    }

    // registers a free unit, lets the mark grow old enough and returns the trip the unit was sent on
    private String backupFor(String unitId) {
        service.registerUnit(unitId, ResourceType.AMBULANCE_ALS, NEARBY, null, null);
        pass(61);
        service.tick();
        return service.activeTripOf(unitId).orElseThrow().id();
    }

    private void assertStillResponding(String caseId) {
        assertEquals(CaseStatus.RESPONDING, service.findCase(caseId).orElseThrow().status());
        assertFalse(jdbc.sql("SELECT queued FROM cases WHERE id = ?").param(caseId).query(Boolean.class).single(),
                "the case is never put back in the queue");
    }

    private List<String> chat() {
        return jdbc.sql("SELECT text FROM chat_messages ORDER BY seq").query(String.class).list();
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
