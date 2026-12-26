package com.medidispatch.core.engine;

import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.Assignment;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.Case;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.RiskAssessment;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.event.AssignmentRoleChanged;
import com.medidispatch.core.event.AssignmentStatusChanged;
import com.medidispatch.core.event.CaseStatusChanged;
import com.medidispatch.core.event.ContactLost;
import com.medidispatch.core.event.ContactRegained;
import com.medidispatch.core.event.DomainEvent;
import com.medidispatch.core.memory.InMemoryAssignmentRepository;
import com.medidispatch.core.memory.InMemoryCaseQueue;
import com.medidispatch.core.memory.InMemoryCaseRepository;
import com.medidispatch.core.memory.InMemoryEventPublisher;
import com.medidispatch.core.memory.InMemoryPatientRepository;
import com.medidispatch.core.memory.InMemoryResourceClaimer;
import com.medidispatch.core.memory.InMemoryResourceRepository;
import com.medidispatch.core.port.AssignmentRepository;
import com.medidispatch.core.port.ResourceRepository;
import com.medidispatch.core.response.LadderResponseDecider;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

public class TripMonitorTest {

    private static final Instant START = Instant.parse("2026-10-07T12:00:00Z");
    private static final Duration SIGNAL = Duration.ofSeconds(30);
    private static final Duration STALL = Duration.ofSeconds(120);
    private static final Duration BACKUP_AFTER = Duration.ofSeconds(60);
    private static final Duration FAIL_AFTER = Duration.ofMinutes(10);

    private static final Location ORIGIN = new Location(0, 0);
    private static final Location NEAR = new Location(0.01, 0);      // about 1.1 km
    private static final Location FAR = new Location(0.1, 0);        // about 11.1 km
    private static final Location NEAR_JITTER = new Location(0.0101, 0);   // 11 m from NEAR: GPS noise

    private final MutableClock clock = new MutableClock(START);
    private final InMemoryCaseQueue queue = new InMemoryCaseQueue();
    private final InMemoryCaseRepository cases = new InMemoryCaseRepository();
    private final InMemoryPatientRepository patients = new InMemoryPatientRepository();
    private final InMemoryResourceRepository resources = new InMemoryResourceRepository();
    private final InMemoryResourceClaimer claimer = new InMemoryResourceClaimer();
    private final InMemoryAssignmentRepository assignments = new InMemoryAssignmentRepository();
    private final InMemoryEventPublisher events = new InMemoryEventPublisher();

    private final CaseManager caseManager = new CaseManager(cases, queue, events, clock);
    private final Dispatcher dispatcher =
            new Dispatcher(queue, patients, resources, claimer, assignments, new LadderResponseDecider(), events, clock, 20.0);
    private final AssignmentManager assignmentManager =
            new AssignmentManager(assignments, resources, claimer, events, clock);
    private final ResponseRecovery recovery = new ResponseRecovery(assignmentManager, caseManager);
    private final UnitTracker tracker = new UnitTracker(resources, clock);
    private final BackupDispatcher backups = new BackupDispatcher(cases, assignments, dispatcher);
    private final TripMonitor monitor = new TripMonitor(assignments, resources, assignmentManager, recovery, backups,
            clock, SIGNAL, STALL, BACKUP_AFTER, FAIL_AFTER);

    // ---------- helpers ----------

    private void addUnit(String id, Location where) {
        resources.save(new Resource(id, ResourceType.AMBULANCE_ALS, where));
    }

    private Case criticalCase(String patientId) {
        patients.save(new Patient(patientId, ORIGIN));
        RiskAssessment a = new RiskAssessment(patientId, 0, RiskBand.CRITICAL, List.of(), clock.instant());
        return caseManager.handle(a).get();
    }

    private Assignment dispatchAndAssign() {
        Assignment a = dispatcher.dispatchNext().get();
        caseManager.onAssigned(a);
        return a;
    }

    // a case, a unit sent to it, and the crew has set off
    private Assignment enRouteTrip(Case c) {
        Assignment a = dispatchAndAssign();
        assignmentManager.onEnRoute(tripOf(c.id()));
        return a;
    }

    private void report(String unitId, Location where) {
        tracker.onLocationReported(unitId, where);
    }

    private AssignmentStatus tripStatus(Assignment a) {
        return assignments.findById(a.id()).get().status();
    }

    private ResourceStatus unitStatus(String id) {
        return resources.findById(id).get().status();
    }

    private Case reload(Case c) {
        return cases.findById(c.id()).get();
    }

    // the id of the case's active trip; for a case with none, an id that matches no trip, so refused calls fail the same way
    private String tripOf(String caseId) {
        if (caseId == null || caseId.isBlank()) {
            return caseId;                                            // let the manager reject it as before
        }
        List<Assignment> active = assignments.findActiveByCaseId(caseId);
        return active.isEmpty() ? "no-trip-for-" + caseId : active.get(0).id();
    }

    private boolean marked(Assignment a) {
        return assignments.findById(a.id()).get().contactLostAt().isPresent();
    }

    // the case's active backup; fails the test if there is none
    private Assignment backupOf(Case c) {
        for (Assignment a : assignments.findActiveByCaseId(c.id())) {
            if (a.role() == AssignmentRole.BACKUP) {
                return a;
            }
        }
        return fail("no backup for case " + c.id());
    }

    private AssignmentRole role(Assignment a) {
        return assignments.findById(a.id()).get().role();
    }

    // als-1 sent and set off, als-2 free: the usual start of a backup story
    private Assignment silentAfterOneReport(Case c) {
        Assignment a = enRouteTrip(c);
        wait(1);
        report("als-1", NEAR);
        return a;
    }

    private void wait(int seconds) {
        clock.advance(Duration.ofSeconds(seconds));
    }

    // lets time pass in 10 s steps with the unit reporting from the same spot and the monitor running each time
    private void reportAndCheckFor(int seconds, String unitId, Location where) {
        for (int i = 10; i <= seconds; i += 10) {
            wait(10);
            report(unitId, where);
            monitor.checkTrips();
        }
    }

    private long count(Class<? extends DomainEvent> type) {
        long n = 0;
        for (DomainEvent e : events.published()) {
            if (type.isInstance(e)) {
                n++;
            }
        }
        return n;
    }

    // ---------- nothing wrong ----------

    @Test
    void noTripsMeansNothingToDo() {
        assertEquals(0, monitor.checkTrips());
    }

    @Test
    void aHealthyMovingTripIsLeftAlone() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);

        for (int i = 1; i <= 30; i++) {                               // 5 minutes, a report every 10 s
            clock.advance(Duration.ofSeconds(10));
            report("als-1", new Location(0.01 - i * 0.0003, 0));      // 33 m closer each time
            assertEquals(0, monitor.checkTrips());
        }

        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
    }

    // ---------- silent ----------

    @Test
    void aUnitThatWentSilentIsMarkedAtTheSignalTimeoutAndKeepsItsTrip() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(1);
        report("als-1", NEAR);                                        // one report, then silence

        wait(29);
        assertEquals(0, monitor.checkTrips());
        assertFalse(marked(a));

        wait(1);                                                      // exactly 30 s: counts as expired
        assertEquals(0, monitor.checkTrips());

        assertTrue(marked(a));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(ResourceStatus.ASSIGNED, unitStatus("als-1"));
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
        assertEquals(0, queue.size());
    }

    @Test
    void aUnitHeardAgainLosesTheMarkWithOneEventEachWay() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(1);
        report("als-1", NEAR);
        events.clear();
        wait(30);
        monitor.checkTrips();
        Instant lost = clock.instant();

        wait(5);
        report("als-1", new Location(0.009, 0));
        assertTrue(marked(a));                                        // a report alone does not take it off
        monitor.checkTrips();
        monitor.checkTrips();

        assertFalse(marked(a));
        assertEquals(List.of(
                        new ContactLost(a.id(), c.id(), "als-1", lost),
                        new ContactRegained(a.id(), c.id(), "als-1", clock.instant())),
                events.published());
    }

    @Test
    void fortySecondsOfSilenceCostsNothing() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(1);
        report("als-1", NEAR);
        for (int i = 0; i < 4; i++) {
            wait(10);
            monitor.checkTrips();
        }
        report("als-1", new Location(0.009, 0));
        monitor.checkTrips();

        assertFalse(marked(a));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
        assertEquals(0, queue.size());
    }

    @Test
    void afterTenMinutesASilentCrewWithABackupIsGivenUpAndTheBackupTakesTheCase() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();                                         // marked at 31 s
        wait(60);
        monitor.checkTrips();                                         // backup sent
        Assignment b = backupOf(c);

        wait(539);                                                    // the mark is 599 s old
        assertEquals(0, monitor.checkTrips());
        wait(1);
        assertEquals(1, monitor.checkTrips());

        assertEquals(AssignmentStatus.FAILED, tripStatus(a));
        assertFalse(marked(a));
        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
        assertTrue(claimer.claimedBy("als-1").isEmpty());
        assertEquals(AssignmentRole.PRIMARY, role(b));
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
        assertEquals(0, queue.size());                                // never queued again
    }

    @Test
    void silenceIsMeasuredFromTheLastReportNotFromTheTripStart() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(10);
        report("als-1", new Location(0.009, 0));                      // moving, then goes quiet

        wait(29);
        monitor.checkTrips();
        assertFalse(marked(a));                                       // 29 s since the last report

        wait(1);
        monitor.checkTrips();
        assertTrue(marked(a));                                        // 30 s since the last report
    }

    @Test
    void silenceIsCountedFromSettingOffNotFromTheAssignment() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = dispatchAndAssign();
        wait(50);                                                     // the crew takes a while to accept
        assignmentManager.onEnRoute(tripOf(c.id()));

        wait(29);
        monitor.checkTrips();
        assertFalse(marked(a));

        wait(1);
        monitor.checkTrips();
        assertTrue(marked(a));
    }

    // ---------- never heard ----------

    @Test
    void aCrewThatNeverReportsIsMarkedButNeverFailed() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);                                // a phone app that never sends GPS
        events.clear();

        wait(30);
        monitor.checkTrips();
        assertTrue(marked(a));

        for (int i = 0; i < 180; i++) {                               // 30 more minutes
            wait(10);
            assertEquals(0, monitor.checkTrips());
        }

        assertTrue(marked(a));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
        assertEquals(1, count(ContactLost.class));
        assertEquals(1, events.published().size());
    }

    @Test
    void theFirstReportFromANeverHeardCrewTakesTheMarkOff() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(60);
        monitor.checkTrips();

        report("als-1", NEAR);
        monitor.checkTrips();

        assertFalse(marked(a));
    }

    @Test
    void aLateFirstReportFromTheSameSpotIsNotFailedBeforeTheStallLimit() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(30);
        monitor.checkTrips();                                         // marked, never heard
        wait(60);
        monitor.checkTrips();                                         // backup sent at 90 s

        wait(60);                                                     // first report at 150 s, not moved
        report("als-1", NEAR);
        assertEquals(0, monitor.checkTrips());
        assertTrue(marked(a));
        reportAndCheckFor(560, "als-1", NEAR);                        // 710 s
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));

        wait(10);                                                     // 720 s: stalled for 120 s + 10 minutes
        report("als-1", NEAR);
        assertEquals(1, monitor.checkTrips());
    }

    // ---------- stalled ----------

    @Test
    void aUnitThatKeepsReportingFromTheSameSpotIsMarkedThenFailed() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        events.clear();

        reportAndCheckFor(110, "als-1", NEAR);                        // alive, but parked
        assertFalse(marked(a));

        reportAndCheckFor(10, "als-1", NEAR);                         // 120 s: exactly the stall timeout
        assertTrue(marked(a));

        reportAndCheckFor(590, "als-1", NEAR);                        // 710 s
        assertTrue(marked(a));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(1, count(ContactLost.class));
        assertEquals(0, count(ContactRegained.class));

        wait(10);                                                     // 720 s
        report("als-1", NEAR);
        assertEquals(1, monitor.checkTrips());

        assertEquals(AssignmentStatus.FAILED, tripStatus(a));
        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
    }

    @Test
    void aStalledUnitThatMovesAgainLosesTheMark() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        reportAndCheckFor(130, "als-1", NEAR);
        assertTrue(marked(a));

        reportAndCheckFor(10, "als-1", new Location(0.009, 0));

        assertFalse(marked(a));
        assertEquals(1, count(ContactRegained.class));
    }

    @Test
    void gpsJitterDoesNotTakeTheMarkOff() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);

        for (int i = 1; i <= 14; i++) {                               // 140 s
            wait(10);
            report("als-1", i % 2 == 0 ? NEAR : NEAR_JITTER);         // wobbling by 11 m, going nowhere
            monitor.checkTrips();
        }

        assertTrue(marked(a));
        assertEquals(0, count(ContactRegained.class));
    }

    @Test
    void movementBeforeTheTripDoesNotCountAsProgress() {
        addUnit("als-1", FAR);
        report("als-1", NEAR);                                        // moved long ago, lastMovedAt = START
        clock.advance(Duration.ofHours(1));
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);                                // the trip starts an hour later

        clock.advance(Duration.ofSeconds(20));
        report("als-1", NEAR);                                        // alive, parked, but only for 20 s

        assertEquals(0, monitor.checkTrips());                        // not judged stalled for the whole hour
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
    }

    // ---------- trips the monitor must not touch ----------

    @Test
    void aTripThatIsOnlyAssignedIsLeftToTheTimeoutMonitor() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = dispatchAndAssign();                           // never set off

        clock.advance(Duration.ofMinutes(10));

        assertEquals(0, monitor.checkTrips());
        assertEquals(AssignmentStatus.ASSIGNED, tripStatus(a));
        assertFalse(marked(a));
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
    }

    @Test
    void aUnitThatHasArrivedIsAllowedToStandStill() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        assignmentManager.onArrived(tripOf(c.id()));

        clock.advance(Duration.ofMinutes(10));

        assertEquals(0, monitor.checkTrips());
        assertEquals(AssignmentStatus.ARRIVED, tripStatus(a));
        assertFalse(marked(a));
    }

    /** Breakdown during transport is not handled yet (BACKLOG), so the monitor leaves a transporting trip alone. */
    @Test
    void aTransportingTripIsNotChecked() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        assignmentManager.onArrived(tripOf(c.id()));
        caseManager.onTransporting(c.id());
        assignmentManager.startTransport(tripOf(c.id()), "h-apollo", Set.of());

        clock.advance(Duration.ofMinutes(10));                        // silent far past both timeouts

        assertEquals(0, monitor.checkTrips());
        assertEquals(AssignmentStatus.TRANSPORTING, tripStatus(a));
        assertFalse(marked(a));
    }

    @Test
    void theSameTripIsNotHandledTwice() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();                                         // marked
        wait(60);
        monitor.checkTrips();                                         // backup sent
        wait(540);

        assertEquals(1, monitor.checkTrips());
        assertEquals(0, monitor.checkTrips());
        assertEquals(1, assignments.findActiveByCaseId(c.id()).size());
    }

    // ---------- only the bad trip ----------

    @Test
    void onlyTheStuckTripIsFailedAndTheMovingOneContinues() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case first = criticalCase("pa");
        Assignment a = enRouteTrip(first);                            // als-1, the nearest
        Case second = criticalCase("pb");
        Assignment b = enRouteTrip(second);                           // als-2
        addUnit("als-3", FAR);                                        // free, to back up whoever gets stuck

        int failed = 0;
        for (int i = 1; i <= 72; i++) {                               // 720 s
            wait(10);
            report("als-1", new Location(0.01 - i * 0.0003, 0));      // moving
            report("als-2", FAR);                                     // parked
            failed += monitor.checkTrips();
        }

        assertEquals(1, failed);
        assertFalse(marked(a));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(AssignmentStatus.FAILED, tripStatus(b));
        assertEquals("als-3", assignments.findActiveByCaseId(second.id()).get(0).resourceId());
        assertEquals(CaseStatus.RESPONDING, reload(first).status());
        assertEquals(CaseStatus.RESPONDING, reload(second).status());
    }

    // ---------- giving up ----------

    @Test
    void theGivenUpUnitIsNeverPickedAgain() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();
        wait(60);
        monitor.checkTrips();
        wait(540);
        assertEquals(1, monitor.checkTrips());

        criticalCase("p2");

        assertTrue(dispatcher.dispatchNext().isEmpty());              // als-1 is offline, als-2 is busy
        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
    }

    // ---------- events ----------

    @Test
    void givingUpIsAnnouncedAsATripChangeThenARoleChange() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();                                         // marked
        wait(60);
        monitor.checkTrips();                                         // backup sent
        Assignment b = backupOf(c);
        events.clear();

        wait(540);
        Instant later = clock.instant();
        monitor.checkTrips();

        assertEquals(List.of(
                        new AssignmentStatusChanged(a.id(), c.id(), "als-1",
                                AssignmentStatus.EN_ROUTE, AssignmentStatus.FAILED, later),
                        new AssignmentRoleChanged(b.id(), c.id(), "als-2",
                                AssignmentRole.BACKUP, AssignmentRole.PRIMARY, later)),
                events.published());
    }

    @Test
    void nothingIsAnnouncedWhenAllTripsAreHealthy() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        enRouteTrip(c);
        events.clear();

        clock.advance(Duration.ofSeconds(10));
        report("als-1", new Location(0.009, 0));
        monitor.checkTrips();

        assertTrue(events.published().isEmpty());
    }

    // ---------- bad data and construction ----------

    @Test
    void aCrewThatReportedOnceAndThenWentSilentIsStillFailed() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment trip = enRouteTrip(c);
        wait(5);
        report("als-1", FAR);
        wait(31);
        monitor.checkTrips();
        wait(60);
        monitor.checkTrips();
        wait(540);

        assertEquals(1, monitor.checkTrips());
        assertEquals(AssignmentStatus.FAILED, tripStatus(trip));
    }

    // ---------- one trip at a time ----------

    @Test
    void checkingAnUnknownOrEndedTripDoesNothing() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        assignmentManager.cancel(a.id());
        events.clear();
        wait(600);

        assertFalse(monitor.checkTrip(a.id()));
        assertFalse(monitor.checkTrip("no-such-trip"));
        assertTrue(events.published().isEmpty());
    }

    @Test
    void checkingOneTripSaysWhetherItWasFailed() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = silentAfterOneReport(c);
        wait(30);
        assertFalse(monitor.checkTrip(a.id()));
        assertTrue(marked(a));
        wait(60);
        assertFalse(monitor.checkTrip(a.id()));
        wait(540);

        assertTrue(monitor.checkTrip(a.id()));
    }

    @Test
    void aTripWhoseUnitIsMissingIsAnError() {
        Assignment orphan = new Assignment("case-1", "ghost", AssignmentRole.PRIMARY, clock.instant());
        orphan.transitionTo(AssignmentStatus.EN_ROUTE, clock.instant());
        assignments.save(orphan);

        assertThrows(IllegalStateException.class, () -> monitor.checkTrips());
    }

    @Test
    void constructorRejectsMissingCollaboratorsAndBadTimeouts() {
        Object[] good = {assignments, resources, assignmentManager, recovery, backups, clock,
                SIGNAL, STALL, BACKUP_AFTER, FAIL_AFTER};
        for (int i = 0; i < good.length; i++) {
            Object[] args = good.clone();
            args[i] = null;
            assertThrows(IllegalArgumentException.class, () -> monitorOf(args));
        }
        for (int i = 6; i < good.length; i++) {                       // the four durations
            for (Duration bad : List.of(Duration.ZERO, Duration.ofSeconds(-1))) {
                Object[] args = good.clone();
                args[i] = bad;
                assertThrows(IllegalArgumentException.class, () -> monitorOf(args));
            }
        }
    }

    private static TripMonitor monitorOf(Object[] args) {
        return new TripMonitor((AssignmentRepository) args[0], (ResourceRepository) args[1],
                (AssignmentManager) args[2], (ResponseRecovery) args[3], (BackupDispatcher) args[4], (Clock) args[5],
                (Duration) args[6], (Duration) args[7], (Duration) args[8], (Duration) args[9]);
    }

    // ---------- the backup ----------

    @Test
    void aBackupIsSentSixtySecondsAfterTheMarkAndNotBefore() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();                                         // marked

        wait(59);
        monitor.checkTrips();
        assertEquals(1, assignments.findActiveByCaseId(c.id()).size());
        wait(1);
        monitor.checkTrips();

        Assignment b = backupOf(c);
        assertEquals("als-2", b.resourceId());
        assertEquals(AssignmentStatus.ASSIGNED, b.status());
        assertEquals(AssignmentRole.PRIMARY, role(a));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
        assertEquals(0, queue.size());
    }

    @Test
    void withNoUnitFreeNothingHappensUntilOneFrees() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();
        wait(60);
        monitor.checkTrips();
        assertEquals(1, assignments.findActiveByCaseId(c.id()).size());
        assertEquals(0, queue.size());

        addUnit("als-2", FAR);
        wait(10);
        monitor.checkTrips();

        assertEquals("als-2", backupOf(c).resourceId());
    }

    @Test
    void theBackupKeepsComingWhenTheFirstCrewIsHeardAgain() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();
        wait(60);
        monitor.checkTrips();

        report("als-1", new Location(0.009, 0));
        monitor.checkTrips();

        assertFalse(marked(a));
        assertEquals(AssignmentStatus.ASSIGNED, backupOf(c).status());
    }

    @Test
    void thereIsNeverASecondBackupWhileOneIsActive() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        addUnit("als-3", FAR);
        Case c = criticalCase("p1");
        silentAfterOneReport(c);
        for (int i = 0; i < 20; i++) {
            wait(10);
            monitor.checkTrips();
        }

        assertEquals(2, assignments.findActiveByCaseId(c.id()).size());
        assertEquals(ResourceStatus.AVAILABLE, unitStatus("als-3"));
    }

    @Test
    void aLostBackupIsReplacedByAnother() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        addUnit("als-3", FAR);
        Case c = criticalCase("p1");
        Assignment a = silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();
        wait(60);
        monitor.checkTrips();
        Assignment b = backupOf(c);

        recovery.onFailed(b.id());
        assertEquals(AssignmentRole.PRIMARY, role(a));
        assertEquals(0, queue.size());
        monitor.checkTrips();

        assertEquals("als-3", backupOf(c).resourceId());
    }

    @Test
    void aMainCrewIsNotGivenUpWhileItsBackupIsSilentToo() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();
        wait(60);
        monitor.checkTrips();
        Assignment b = backupOf(c);
        assignmentManager.onEnRoute(b.id());                          // sets off and is never heard
        wait(30);
        monitor.checkTrips();
        assertTrue(marked(b));

        wait(600);

        assertEquals(0, monitor.checkTrips());
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertTrue(marked(a));
    }

    @Test
    void aSilentBackupIsFailedWithoutNeedingAnotherBehindIt() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = silentAfterOneReport(c);
        wait(30);
        monitor.checkTrips();
        wait(60);
        monitor.checkTrips();
        Assignment b = backupOf(c);
        assignmentManager.onEnRoute(b.id());
        wait(1);
        report("als-2", FAR);
        wait(30);
        monitor.checkTrips();                                         // backup marked

        wait(600);

        assertEquals(1, monitor.checkTrips());
        assertEquals(AssignmentStatus.FAILED, tripStatus(b));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
    }

    @Test
    void aCrewThatNeverReportsGetsABackupButIsNeverFailed() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);

        for (int i = 0; i < 180; i++) {                               // 30 minutes
            wait(10);
            assertEquals(0, monitor.checkTrips());
        }

        assertEquals("als-2", backupOf(c).resourceId());
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
    }

    @Test
    void aPatientWhoNowNeedsNoUnitGetsNoBackup() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        silentAfterOneReport(c);
        caseManager.handle(new RiskAssessment("p1", 0, RiskBand.LOW, List.of(), clock.instant()));
        wait(30);
        monitor.checkTrips();
        wait(60);

        assertEquals(0, monitor.checkTrips());
        assertEquals(1, assignments.findActiveByCaseId(c.id()).size());
        assertEquals(ResourceStatus.AVAILABLE, unitStatus("als-2"));
    }
}
