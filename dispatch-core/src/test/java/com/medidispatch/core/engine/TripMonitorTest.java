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
import com.medidispatch.core.response.LadderResponseDecider;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

public class TripMonitorTest {

    private static final Instant START = Instant.parse("2026-10-07T12:00:00Z");
    private static final Duration SIGNAL = Duration.ofSeconds(30);
    private static final Duration STALL = Duration.ofSeconds(120);
    private static final Duration FAIL_AFTER = Duration.ofSeconds(90);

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
    private final TripMonitor monitor =
            new TripMonitor(assignments, resources, assignmentManager, recovery, clock, SIGNAL, STALL, FAIL_AFTER);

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
    void aUnitSilentForTwoMinutesIsFailedAndTheCaseQueuedAgain() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(1);
        report("als-1", NEAR);
        wait(30);
        monitor.checkTrips();

        wait(89);                                                     // 119 s of silence
        assertEquals(0, monitor.checkTrips());
        wait(1);                                                      // exactly 120 s
        assertEquals(1, monitor.checkTrips());

        assertEquals(AssignmentStatus.FAILED, tripStatus(a));
        assertFalse(marked(a));
        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
        assertTrue(claimer.claimedBy("als-1").isEmpty());
        assertEquals(CaseStatus.ALERTED, reload(c).status());
        assertEquals(1, queue.size());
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
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(30);
        monitor.checkTrips();                                         // marked, never heard

        wait(120);                                                    // first report at 150 s, not moved
        report("als-1", NEAR);
        assertEquals(0, monitor.checkTrips());
        assertTrue(marked(a));
        reportAndCheckFor(50, "als-1", NEAR);                         // 200 s
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));

        wait(10);                                                     // 210 s
        report("als-1", NEAR);
        assertEquals(1, monitor.checkTrips());
    }

    // ---------- stalled ----------

    @Test
    void aUnitThatKeepsReportingFromTheSameSpotIsMarkedThenFailed() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        events.clear();

        reportAndCheckFor(110, "als-1", NEAR);                        // alive, but parked
        assertFalse(marked(a));

        reportAndCheckFor(10, "als-1", NEAR);                         // 120 s: exactly the stall timeout
        assertTrue(marked(a));

        reportAndCheckFor(80, "als-1", NEAR);                         // 200 s
        assertTrue(marked(a));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(1, count(ContactLost.class));
        assertEquals(0, count(ContactRegained.class));

        wait(10);                                                     // 210 s
        report("als-1", NEAR);
        assertEquals(1, monitor.checkTrips());

        assertEquals(AssignmentStatus.FAILED, tripStatus(a));
        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
        assertEquals(CaseStatus.ALERTED, reload(c).status());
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
        Case c = criticalCase("p1");
        enRouteTrip(c);
        clock.advance(Duration.ofSeconds(1));
        report("als-1", NEAR);
        wait(30);
        monitor.checkTrips();                                         // marked
        wait(90);

        assertEquals(1, monitor.checkTrips());
        assertEquals(0, monitor.checkTrips());
        assertEquals(1, queue.size());                                // queued once, not twice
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

        int failed = 0;
        for (int i = 1; i <= 21; i++) {                               // 210 s
            wait(10);
            report("als-1", new Location(0.01 - i * 0.0003, 0));      // moving
            report("als-2", FAR);                                     // parked
            failed += monitor.checkTrips();
        }

        assertEquals(1, failed);
        assertFalse(marked(a));
        assertEquals(AssignmentStatus.EN_ROUTE, tripStatus(a));
        assertEquals(AssignmentStatus.FAILED, tripStatus(b));
        assertEquals(CaseStatus.RESPONDING, reload(first).status());
        assertEquals(CaseStatus.ALERTED, reload(second).status());
    }

    // ---------- reassignment ----------

    @Test
    void afterTheFailureTheNextUnitIsSentAndTheDeadOneIsNeverPickedAgain() {
        addUnit("als-1", NEAR);
        addUnit("als-2", FAR);
        Case c = criticalCase("p1");
        Assignment first = enRouteTrip(c);
        assertEquals("als-1", first.resourceId());

        clock.advance(Duration.ofSeconds(1));
        report("als-1", NEAR);
        wait(30);                                                     // als-1 goes silent
        monitor.checkTrips();
        wait(90);
        assertEquals(1, monitor.checkTrips());
        Assignment second = dispatchAndAssign();

        assertEquals("als-2", second.resourceId());
        assertEquals(c.id(), second.caseId());
        assertEquals(CaseStatus.RESPONDING, reload(c).status());
        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
        assertEquals(ResourceStatus.ASSIGNED, unitStatus("als-2"));
    }

    // ---------- events ----------

    @Test
    void aFailedTripIsAnnouncedAsATripChangeThenACaseChange() {
        addUnit("als-1", NEAR);
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        clock.advance(Duration.ofSeconds(1));
        report("als-1", NEAR);
        wait(30);
        monitor.checkTrips();                                         // marked
        events.clear();

        wait(90);
        Instant later = clock.instant();
        monitor.checkTrips();

        assertEquals(List.of(
                        new AssignmentStatusChanged(a.id(), c.id(), "als-1",
                                AssignmentStatus.EN_ROUTE, AssignmentStatus.FAILED, later),
                        new CaseStatusChanged(c.id(), "p1",
                                CaseStatus.RESPONDING, CaseStatus.ALERTED, later)),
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
        Case c = criticalCase("p1");
        Assignment trip = enRouteTrip(c);
        wait(5);
        report("als-1", FAR);
        wait(31);
        monitor.checkTrips();
        wait(90);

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
        Case c = criticalCase("p1");
        Assignment a = enRouteTrip(c);
        wait(1);
        report("als-1", NEAR);
        wait(30);
        assertFalse(monitor.checkTrip(a.id()));
        assertTrue(marked(a));
        wait(90);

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
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                null, resources, assignmentManager, recovery, clock, SIGNAL, STALL, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, null, assignmentManager, recovery, clock, SIGNAL, STALL, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, null, recovery, clock, SIGNAL, STALL, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, null, clock, SIGNAL, STALL, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, null, SIGNAL, STALL, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, null, STALL, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, SIGNAL, null, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, SIGNAL, STALL, null));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, Duration.ZERO, STALL, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, Duration.ofSeconds(-1), STALL, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, SIGNAL, Duration.ZERO, FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, SIGNAL, Duration.ofSeconds(-1), FAIL_AFTER));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, SIGNAL, STALL, Duration.ZERO));
        assertThrows(IllegalArgumentException.class, () -> new TripMonitor(
                assignments, resources, assignmentManager, recovery, clock, SIGNAL, STALL, Duration.ofSeconds(-1)));
    }
}
