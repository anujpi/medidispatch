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
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.event.UnitAssigned;
import com.medidispatch.core.memory.InMemoryAssignmentRepository;
import com.medidispatch.core.memory.InMemoryCaseQueue;
import com.medidispatch.core.memory.InMemoryEventPublisher;
import com.medidispatch.core.memory.InMemoryPatientRepository;
import com.medidispatch.core.memory.InMemoryResourceClaimer;
import com.medidispatch.core.memory.InMemoryResourceRepository;
import com.medidispatch.core.response.LadderResponseDecider;
import com.medidispatch.core.response.ResponseDecider;
import com.medidispatch.core.response.ResponsePlan;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

public class DispatcherTest {

    private static final Instant NOW = Instant.parse("2026-10-07T12:00:00Z");
    private static final Instant OPENED = Instant.parse("2026-10-07T11:50:00Z");

    // every patient is at the origin; units sit at increasing distances north of it
    private static final Location ORIGIN = new Location(0, 0);
    private static final Location NEAR = new Location(0.01, 0);      // about 1.1 km
    private static final Location FAR = new Location(0.1, 0);        // about 11.1 km
    private static final Location TOO_FAR = new Location(1, 0);      // about 111 km, outside the 20 km radius

    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    private final InMemoryCaseQueue queue = new InMemoryCaseQueue();
    private final InMemoryPatientRepository patients = new InMemoryPatientRepository();
    private final InMemoryResourceRepository resources = new InMemoryResourceRepository();
    private final InMemoryResourceClaimer claimer = new InMemoryResourceClaimer();
    private final InMemoryAssignmentRepository assignments = new InMemoryAssignmentRepository();
    private final InMemoryEventPublisher events = new InMemoryEventPublisher();
    private final Dispatcher dispatcher =
            new Dispatcher(queue, patients, resources, claimer, assignments, new LadderResponseDecider(), events, clock, 20.0);

    // ---------- helpers ----------

    private Case addCase(String id, RiskBand band) {
        patients.save(new Patient("patient-" + id, ORIGIN));
        Case c = new Case(id, "patient-" + id, band, OPENED);
        queue.enqueue(c);
        return c;
    }

    private Resource addResource(String id, ResourceType type, Location where) {
        Resource r = new Resource(id, type, where);
        resources.save(r);
        return r;
    }

    // ---------- nothing to do ----------

    @Test
    void emptyQueueReturnsNothing() {
        assertTrue(dispatcher.dispatchNext().isEmpty());
    }

    // ---------- a successful dispatch ----------

    @Test
    void criticalCaseGetsTheNearestAvailableAlsAmbulance() {
        addResource("als-far", ResourceType.AMBULANCE_ALS, FAR);
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        Assignment a = dispatcher.dispatchNext().get();

        assertEquals("case-1", a.caseId());
        assertEquals("als-near", a.resourceId());
        assertEquals(NOW, a.assignedAt());
        assertEquals(ResourceStatus.ASSIGNED, resources.findById("als-near").get().status());
        assertEquals("case-1", claimer.claimedBy("als-near").get());
        assertEquals(0, queue.size());                              // the case left the queue
    }

    @Test
    void theUnitsOfTheOtherCandidatesStayAvailable() {
        addResource("als-far", ResourceType.AMBULANCE_ALS, FAR);
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        dispatcher.dispatchNext();

        assertTrue(resources.findById("als-far").get().isAvailable());
        assertTrue(claimer.claimedBy("als-far").isEmpty());
    }

    @Test
    void theAssignmentIsStoredAndFindableByCase() {
        addResource("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        Assignment a = dispatcher.dispatchNext().get();

        Assignment stored = assignments.findActiveByCaseId("case-1").get(0);
        assertEquals(a.id(), stored.id());
        assertEquals(AssignmentStatus.ASSIGNED, stored.status());
    }

    // ---------- events ----------

    @Test
    void aDispatchPublishesExactlyOneUnitAssignedEvent() {
        addResource("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        Assignment a = dispatcher.dispatchNext().get();

        assertEquals(List.of(new UnitAssigned(a.id(), "case-1", "als-1", AssignmentRole.PRIMARY, NOW)), events.published());
    }

    @Test
    void aFailedDispatchPublishesNothing() {
        addCase("case-1", RiskBand.CRITICAL);                       // no units exist

        dispatcher.dispatchNext();

        assertTrue(events.published().isEmpty());
    }

    // ---------- resource types ----------

    @Test
    void criticalCaseNeedsAnAlsAmbulanceEvenIfABlsOneIsNearer() {
        addResource("bls-near", ResourceType.AMBULANCE_BLS, NEAR);
        addResource("als-far", ResourceType.AMBULANCE_ALS, FAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertEquals("als-far", dispatcher.dispatchNext().get().resourceId());
    }

    @Test
    void highCaseCanUseABlsAmbulance() {
        addResource("bls-near", ResourceType.AMBULANCE_BLS, NEAR);
        addCase("case-1", RiskBand.HIGH);

        assertEquals("bls-near", dispatcher.dispatchNext().get().resourceId());
    }

    @Test
    void mediumCaseGetsANurseNotAnAmbulance() {
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addResource("nurse-far", ResourceType.NURSE, FAR);
        addCase("case-1", RiskBand.MEDIUM);

        assertEquals("nurse-far", dispatcher.dispatchNext().get().resourceId());
    }

    // ---------- priority ----------

    @Test
    void theMoreUrgentCaseWinsTheOnlyAmbulance() {
        addResource("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        addCase("high-case", RiskBand.HIGH);                        // queued first on purpose
        addCase("critical-case", RiskBand.CRITICAL);

        Assignment first = dispatcher.dispatchNext().get();
        Optional<Assignment> second = dispatcher.dispatchNext();

        assertEquals("critical-case", first.caseId());
        assertTrue(second.isEmpty());                               // no unit left for the other case
        assertEquals(1, queue.size());                              // it is still waiting
    }

    // ---------- the claim fallback ----------

    @Test
    void aCandidateAlreadyClaimedByAnotherCaseIsSkipped() {
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addResource("als-far", ResourceType.AMBULANCE_ALS, FAR);
        claimer.tryClaim("als-near", "some-other-case");            // someone got there first
        addCase("case-1", RiskBand.CRITICAL);

        Assignment a = dispatcher.dispatchNext().get();

        assertEquals("als-far", a.resourceId());
        assertEquals("some-other-case", claimer.claimedBy("als-near").get());   // untouched
    }

    @Test
    void ifEveryCandidateIsClaimedTheCaseWaits() {
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        claimer.tryClaim("als-near", "some-other-case");
        addCase("case-1", RiskBand.CRITICAL);

        assertTrue(dispatcher.dispatchNext().isEmpty());

        assertEquals(1, queue.size());
    }

    // ---------- nobody suitable ----------

    @Test
    void noResourcesMeansNoAssignmentAndTheCaseIsKept() {
        addCase("case-1", RiskBand.CRITICAL);

        assertTrue(dispatcher.dispatchNext().isEmpty());

        assertEquals(1, queue.size());
    }

    @Test
    void nothingIsStoredWhenNothingWasDispatched() {
        addCase("case-1", RiskBand.CRITICAL);                       // no units exist

        dispatcher.dispatchNext();

        assertTrue(assignments.findActiveByCaseId("case-1").isEmpty());
    }

    @Test
    void aResourceOfTheWrongTypeIsNotUsed() {
        addResource("nurse-1", ResourceType.NURSE, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertTrue(dispatcher.dispatchNext().isEmpty());

        assertEquals(1, queue.size());
    }

    @Test
    void aResourceOutsideTheRadiusIsNotUsed() {
        addResource("als-remote", ResourceType.AMBULANCE_ALS, TOO_FAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertTrue(dispatcher.dispatchNext().isEmpty());

        assertEquals(1, queue.size());
    }

    @Test
    void anAssignedUnitIsNotUsedAgain() {
        addResource("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        addCase("case-1", RiskBand.CRITICAL);
        addCase("case-2", RiskBand.CRITICAL);

        assertTrue(dispatcher.dispatchNext().isPresent());
        assertTrue(dispatcher.dispatchNext().isEmpty());            // the only unit is taken

        assertEquals(1, queue.size());
    }

    @Test
    void aWaitingCaseIsDispatchedOnceAUnitAppears() {
        addCase("case-1", RiskBand.CRITICAL);
        assertTrue(dispatcher.dispatchNext().isEmpty());            // nothing available yet

        addResource("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        Optional<Assignment> retry = dispatcher.dispatchNext();

        assertEquals("als-1", retry.get().resourceId());
        assertEquals(0, queue.size());
    }

    // ---------- errors and boundaries ----------

    @Test
    void aMissingPatientThrowsButTheCaseIsNotLost() {
        queue.enqueue(new Case("case-1", "ghost-patient", RiskBand.CRITICAL, OPENED));

        assertThrows(IllegalStateException.class, () -> dispatcher.dispatchNext());

        assertEquals(1, queue.size());
    }

    @Test
    void theDispatcherDoesNotChangeTheCaseStatus() {
        addResource("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        Case c = addCase("case-1", RiskBand.CRITICAL);

        dispatcher.dispatchNext();

        assertEquals(CaseStatus.MONITORING, c.status());            // the CaseManager owns that later
    }

    @Test
    void constructorRejectsMissingCollaboratorsAndBadRadius() {
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(null, patients, resources, claimer, assignments, new LadderResponseDecider(), events, clock, 20));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, null, resources, claimer, assignments, new LadderResponseDecider(), events, clock, 20));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, patients, null, claimer, assignments, new LadderResponseDecider(), events, clock, 20));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, patients, resources, null, assignments, new LadderResponseDecider(), events, clock, 20));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, patients, resources, claimer, null, new LadderResponseDecider(), events, clock, 20));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, patients, resources, claimer, assignments, null, events, clock, 20));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, patients, resources, claimer, assignments, new LadderResponseDecider(), null, clock, 20));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, patients, resources, claimer, assignments, new LadderResponseDecider(), events, null, 20));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, patients, resources, claimer, assignments, new LadderResponseDecider(), events, clock, 0));
        assertThrows(IllegalArgumentException.class,
                () -> new Dispatcher(queue, patients, resources, claimer, assignments, new LadderResponseDecider(), events, clock, -5));
    }

    // ---------- search rings ----------

    @Test
    void aUnitBeyondTheFirstRingsIsFoundByWidening() {
        addResource("als-far", ResourceType.AMBULANCE_ALS, FAR);      // 11 km: the 2, 4 and 8 km rings come back empty
        addCase("case-1", RiskBand.CRITICAL);

        Assignment a = dispatcher.dispatchNext().get();

        assertEquals("als-far", a.resourceId());
    }

    @Test
    void aClaimLostInAnInnerRingFallsThroughToALaterRing() {
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addResource("als-far", ResourceType.AMBULANCE_ALS, FAR);
        claimer.tryClaim("als-near", "another-case");                 // someone else already holds the near unit
        addCase("case-1", RiskBand.CRITICAL);

        Assignment a = dispatcher.dispatchNext().get();

        assertEquals("als-far", a.resourceId());
        assertEquals("another-case", claimer.claimedBy("als-near").get());
    }

    @Test
    void aUnitOutsideTheMaximumRadiusIsNeverUsedHoweverFarTheRingsWiden() {
        addResource("als-way-off", ResourceType.AMBULANCE_ALS, TOO_FAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertTrue(dispatcher.dispatchNext().isEmpty());

        assertEquals(1, queue.size());                                // the case waits
        assertEquals(ResourceStatus.AVAILABLE, resources.findById("als-way-off").get().status());
    }

    @Test
    void aMaximumRadiusSmallerThanTheFirstRingIsRespected() {
        Dispatcher tight = new Dispatcher(queue, patients, resources, claimer, assignments, new LadderResponseDecider(), events, clock, 1.0);
        addResource("als-close", ResourceType.AMBULANCE_ALS, new Location(0.005, 0));   // about 0.6 km
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);                      // about 1.1 km: outside 1 km
        addCase("case-1", RiskBand.CRITICAL);

        assertEquals("als-close", tight.dispatchNext().get().resourceId());

        addCase("case-2", RiskBand.CRITICAL);
        assertTrue(tight.dispatchNext().isEmpty());                   // als-near is outside the 1 km limit
    }

    // ---------- the response ladder ----------

    @Test
    void highCasePrefersABlsEvenWhenAnAlsIsNearer() {
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addResource("bls-far", ResourceType.AMBULANCE_BLS, FAR);
        addCase("case-1", RiskBand.HIGH);

        assertEquals("bls-far", dispatcher.dispatchNext().get().resourceId());

        assertEquals(ResourceStatus.AVAILABLE, resources.findById("als-near").get().status());   // kept free
    }

    @Test
    void highCaseFallsBackToAnAlsWhenNoBlsIsInRange() {
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addResource("bls-way-off", ResourceType.AMBULANCE_BLS, TOO_FAR);
        addCase("case-1", RiskBand.HIGH);

        assertEquals("als-near", dispatcher.dispatchNext().get().resourceId());
    }

    @Test
    void highCaseFallsBackToAnAlsWhenTheOnlyBlsIsClaimedByAnotherCase() {
        addResource("bls-near", ResourceType.AMBULANCE_BLS, NEAR);
        addResource("als-far", ResourceType.AMBULANCE_ALS, FAR);
        claimer.tryClaim("bls-near", "another-case");
        addCase("case-1", RiskBand.HIGH);

        assertEquals("als-far", dispatcher.dispatchNext().get().resourceId());
    }

    @Test
    void theAlsIsStillFreeForTheCriticalCaseThatArrivesNext() {
        addResource("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        addResource("bls-1", ResourceType.AMBULANCE_BLS, FAR);
        addCase("high-case", RiskBand.HIGH);
        Assignment forHigh = dispatcher.dispatchNext().get();

        addCase("critical-case", RiskBand.CRITICAL);
        Assignment forCritical = dispatcher.dispatchNext().get();

        assertEquals("bls-1", forHigh.resourceId());
        assertEquals("als-1", forCritical.resourceId());
    }

    @Test
    void criticalCaseFallsBackToABlsWhenNoAlsExists() {
        addResource("bls-near", ResourceType.AMBULANCE_BLS, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertEquals("bls-near", dispatcher.dispatchNext().get().resourceId());
        assertEquals(0, queue.size());
    }

    @Test
    void criticalCaseWithNoAmbulanceAtAllWaits() {
        addResource("nurse-1", ResourceType.NURSE, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertTrue(dispatcher.dispatchNext().isEmpty());

        assertEquals(1, queue.size());
    }

    @Test
    void theDispatcherFollowsWhateverOrderTheDeciderGives() {
        ResponseDecider nurseFirst = (c, p) -> new ResponsePlan(List.of(ResourceType.NURSE, ResourceType.AMBULANCE_ALS));
        Dispatcher custom = new Dispatcher(queue, patients, resources, claimer, assignments, nurseFirst, events, clock, 20.0);
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addResource("nurse-far", ResourceType.NURSE, FAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertEquals("nurse-far", custom.dispatchNext().get().resourceId());
    }

    @Test
    void aQueuedCaseWhosePlanSendsNoUnitIsADataErrorAndTheCaseIsKept() {
        ResponseDecider nobody = (c, p) -> new ResponsePlan(List.of());
        Dispatcher broken = new Dispatcher(queue, patients, resources, claimer, assignments, nobody, events, clock, 20.0);
        addResource("als-near", ResourceType.AMBULANCE_ALS, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertThrows(IllegalStateException.class, () -> broken.dispatchNext());

        assertEquals(1, queue.size());                                // not lost
        assertEquals(ResourceStatus.AVAILABLE, resources.findById("als-near").get().status());
    }

    // ---------- travel time: nearest is not always soonest there (R4) ----------

    // both inside the first 2-km ring, so the ring search returns them together, nearest first
    private static final Location NEAR_ACROSS_THE_LAKE = new Location(0.010, 0);   // about 1.1 km
    private static final Location FARTHER_ON_THE_ROAD = new Location(0.015, 0);    // about 1.7 km

    private Dispatcher dispatcherWith(FixedTravelTime travel) {
        return new Dispatcher(queue, patients, resources, claimer, assignments, new LadderResponseDecider(), events,
                clock, 20.0, travel);
    }

    @Test
    void theUnitThatGetsThereSoonestIsSentEvenIfItIsFarther() {
        addResource("als-lake", ResourceType.AMBULANCE_ALS, NEAR_ACROSS_THE_LAKE);
        addResource("als-road", ResourceType.AMBULANCE_ALS, FARTHER_ON_THE_ROAD);
        addCase("c1", RiskBand.CRITICAL);
        FixedTravelTime roads = new FixedTravelTime()
                .from(NEAR_ACROSS_THE_LAKE, 900)                  // 15 minutes around the lake
                .from(FARTHER_ON_THE_ROAD, 300);                  // 5 minutes straight down the road

        Assignment sent = dispatcherWith(roads).dispatchNext().orElseThrow();

        assertEquals("als-road", sent.resourceId());
    }

    /** A unit the road model cannot route is tried last, but still tried: better than no unit at all. */
    @Test
    void aUnitThatCannotReachThePatientIsTriedLast() {
        addResource("als-cut-off", ResourceType.AMBULANCE_ALS, NEAR_ACROSS_THE_LAKE);
        addResource("als-road", ResourceType.AMBULANCE_ALS, FARTHER_ON_THE_ROAD);
        FixedTravelTime roads = new FixedTravelTime().unreachable(NEAR_ACROSS_THE_LAKE).from(FARTHER_ON_THE_ROAD, 600);
        Dispatcher withRoads = dispatcherWith(roads);

        addCase("c1", RiskBand.CRITICAL);
        assertEquals("als-road", withRoads.dispatchNext().orElseThrow().resourceId());
        addCase("c2", RiskBand.CRITICAL);
        assertEquals("als-cut-off", withRoads.dispatchNext().orElseThrow().resourceId());
    }

    /**
     * Only the nearest five are timed (each costs a route): the sixth keeps its place after them even if it would be
     * fastest, and equal times keep the database's order.
     */
    @Test
    void onlyTheNearestFiveAreRankedAndTiesKeepTheirOrder() {
        List<Resource> nearestFirst = new java.util.ArrayList<>();
        FixedTravelTime roads = new FixedTravelTime();
        for (int i = 1; i <= 6; i++) {
            Location where = new Location(0.009 + i * 0.001, 0);
            nearestFirst.add(addResource("als-" + i, ResourceType.AMBULANCE_ALS, where));
            roads.from(where, i == 6 ? 10 : 500);                // the sixth would be the fastest by far
        }

        List<Resource> order = dispatcherWith(roads).fastestFirst(nearestFirst, ORIGIN);

        List<String> ids = new java.util.ArrayList<>();
        for (Resource r : order) {
            ids.add(r.id());
        }
        assertEquals(List.of("als-1", "als-2", "als-3", "als-4", "als-5", "als-6"), ids);
    }

    /** With the straight-line default, ranking by time changes nothing: the nearest is sent, as before. */
    @Test
    void theDefaultStillSendsTheNearest() {
        addResource("als-lake", ResourceType.AMBULANCE_ALS, NEAR_ACROSS_THE_LAKE);
        addResource("als-road", ResourceType.AMBULANCE_ALS, FARTHER_ON_THE_ROAD);
        addCase("c1", RiskBand.CRITICAL);

        assertEquals("als-lake", dispatcher.dispatchNext().orElseThrow().resourceId());
    }

    @Test
    void aMissingTravelTimeIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> new Dispatcher(queue, patients, resources, claimer,
                assignments, new LadderResponseDecider(), events, clock, 20.0, null));
    }

    // ---------- the queue never stops behind one case ----------

    @Test
    void aCaseNobodyCanServeDoesNotBlockTheCasesBehindIt() {
        patients.save(new Patient("patient-far", new Location(45, 10)));       // thousands of km from every unit
        queue.enqueue(new Case("far", "patient-far", RiskBand.CRITICAL, OPENED));
        addCase("ok", RiskBand.HIGH);
        addResource("bls-1", ResourceType.AMBULANCE_BLS, NEAR);

        Optional<Assignment> sent = dispatcher.dispatchNext();

        assertEquals("ok", sent.get().caseId());
        assertEquals(1, queue.size());                                          // the far case still waits
        assertEquals("far", queue.peekNext().get().id());
    }

    @Test
    void whenNobodyCanBeServedEveryCaseStaysInTheQueue() {
        patients.save(new Patient("patient-far", new Location(45, 10)));
        queue.enqueue(new Case("far", "patient-far", RiskBand.CRITICAL, OPENED));
        addCase("ok", RiskBand.HIGH);

        assertTrue(dispatcher.dispatchNext().isEmpty());

        assertEquals(2, queue.size());
        assertEquals("far", queue.peekNext().get().id());                      // order kept: most urgent first
    }

    // ---------- CRITICAL falls back to BLS ----------

    @Test
    void aCriticalCaseGetsABlsAmbulanceWhenNoAlsIsFree() {
        addResource("bls-1", ResourceType.AMBULANCE_BLS, NEAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertEquals("bls-1", dispatcher.dispatchNext().get().resourceId());
    }

    @Test
    void aCriticalCaseStillPrefersAlsOverANearerBls() {
        addResource("bls-1", ResourceType.AMBULANCE_BLS, NEAR);
        addResource("als-1", ResourceType.AMBULANCE_ALS, FAR);
        addCase("case-1", RiskBand.CRITICAL);

        assertEquals("als-1", dispatcher.dispatchNext().get().resourceId());
    }

    // ---------- help from where the patient is now ----------

    @Test
    void helpGoesToThePlaceOnTheCaseNotTheSavedHome() {
        patients.save(new Patient("patient-x", new Location(45, 10)));         // home is far away
        Case c = new Case("x", "patient-x", RiskBand.HIGH, OPENED);
        c.setHelpLocation(ORIGIN);                                              // but the phone says: here
        queue.enqueue(c);
        addResource("bls-1", ResourceType.AMBULANCE_BLS, NEAR);

        assertEquals("bls-1", dispatcher.dispatchNext().get().resourceId());
    }
}
