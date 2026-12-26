package com.medidispatch.core.engine;

import com.medidispatch.core.domain.Assignment;
import com.medidispatch.core.domain.AssignmentRole;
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
import com.medidispatch.core.memory.InMemoryAssignmentRepository;
import com.medidispatch.core.memory.InMemoryCaseQueue;
import com.medidispatch.core.memory.InMemoryCaseRepository;
import com.medidispatch.core.memory.InMemoryEventPublisher;
import com.medidispatch.core.memory.InMemoryPatientRepository;
import com.medidispatch.core.memory.InMemoryResourceClaimer;
import com.medidispatch.core.memory.InMemoryResourceRepository;
import com.medidispatch.core.response.LadderResponseDecider;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** A main crew that has gone silent with a second unit beside it: who arrives, who is lost and who is let go. */
class BackupTest {

    private static final Instant NOW = Instant.parse("2026-10-07T12:00:00Z");
    private static final Location ORIGIN = new Location(0, 0);
    private static final Location NEAR = new Location(0.01, 0);      // about 1.1 km
    private static final Location FAR = new Location(0.1, 0);        // about 11.1 km

    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    private final InMemoryCaseQueue queue = new InMemoryCaseQueue();
    private final InMemoryCaseRepository cases = new InMemoryCaseRepository();
    private final InMemoryPatientRepository patients = new InMemoryPatientRepository();
    private final InMemoryResourceRepository resources = new InMemoryResourceRepository();
    private final InMemoryResourceClaimer claimer = new InMemoryResourceClaimer();
    private final InMemoryAssignmentRepository assignments = new InMemoryAssignmentRepository();
    private final InMemoryEventPublisher events = new InMemoryEventPublisher();
    private final LadderResponseDecider decider = new LadderResponseDecider();

    private final CaseManager caseManager = new CaseManager(cases, queue, events, clock);
    private final Dispatcher dispatcher =
            new Dispatcher(queue, patients, resources, claimer, assignments, decider, events, clock, 20.0);
    private final AssignmentManager assignmentManager =
            new AssignmentManager(assignments, resources, claimer, events, clock);
    private final ResponseRecovery recovery = new ResponseRecovery(assignmentManager, caseManager);
    private final BackupDispatcher backups = new BackupDispatcher(cases, assignments, dispatcher);
    private final OperatorOverrides overrides = new OperatorOverrides(cases, queue, caseManager, assignments,
            assignmentManager, recovery, resources, claimer, patients, decider, events, clock);
    private final Preemptor preemptor =
            new Preemptor(assignments, cases, resources, patients, decider, recovery, 20.0);
    private final ResponseUpgrader upgrader =
            new ResponseUpgrader(assignments, resources, patients, decider, assignmentManager, caseManager);

    // ---------- helpers ----------

    private void addUnit(String id, ResourceType type, Location where) {
        resources.save(new Resource(id, type, where));
    }

    private Case openCase(String patientId, RiskBand band) {
        patients.save(new Patient(patientId, ORIGIN));
        return caseManager.handle(new RiskAssessment(patientId, 0, band, List.of(), NOW)).get();
    }

    private Assignment send() {
        Assignment a = dispatcher.dispatchNext().get();
        caseManager.onAssigned(a);
        return a;
    }

    // a main trip on its way and marked, with a backup sent beside it
    private Assignment[] silentPair(Case c) {
        Assignment main = send();
        assignmentManager.onEnRoute(main.id());
        assignmentManager.markContactLost(main.id());
        Assignment backup = backups.sendBackupFor(reload(main)).get();
        return new Assignment[] {main, backup};
    }

    private Case criticalWithTwoAmbulances() {
        addUnit("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        Case c = openCase("p1", RiskBand.CRITICAL);
        addUnit("als-2", ResourceType.AMBULANCE_ALS, FAR);
        return c;
    }

    private Assignment reload(Assignment a) {
        return assignments.findById(a.id()).get();
    }

    private ResourceStatus unitStatus(String id) {
        return resources.findById(id).get().status();
    }

    private CaseStatus caseStatus(Case c) {
        return cases.findById(c.id()).get().status();
    }

    // ---------- arriving ----------

    @Test
    void whenTheMainCrewArrivesFirstTheBackupIsCalledOffAndFreed() {
        Case c = criticalWithTwoAmbulances();
        Assignment[] t = silentPair(c);

        assignmentManager.onArrived(t[0].id());

        assertEquals(AssignmentStatus.CANCELLED, reload(t[1]).status());
        assertEquals(ResourceStatus.AVAILABLE, unitStatus("als-2"));
        assertTrue(claimer.claimedBy("als-2").isEmpty());
    }

    @Test
    void whenTheBackupArrivesFirstTheRolesSwapAndTheSilentUnitGoesOffline() {
        Case c = criticalWithTwoAmbulances();
        Assignment[] t = silentPair(c);
        assignmentManager.onEnRoute(t[1].id());
        events.clear();

        Assignment arrived = assignmentManager.onArrived(t[1].id());

        assertEquals(AssignmentRole.PRIMARY, arrived.role());
        assertEquals(AssignmentStatus.ARRIVED, reload(t[1]).status());
        assertEquals(AssignmentRole.BACKUP, reload(t[0]).role());
        assertEquals(AssignmentStatus.CANCELLED, reload(t[0]).status());
        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
        assertTrue(claimer.claimedBy("als-1").isEmpty());
        assertTrue(events.published().contains(new AssignmentRoleChanged(t[0].id(), c.id(), "als-1",
                AssignmentRole.PRIMARY, AssignmentRole.BACKUP, NOW)));
        assertTrue(events.published().contains(new AssignmentRoleChanged(t[1].id(), c.id(), "als-2",
                AssignmentRole.BACKUP, AssignmentRole.PRIMARY, NOW)));
    }

    @Test
    void anOldMainCrewThatWasHeardAgainIsFreedWhenTheBackupArrivesFirst() {
        Case c = criticalWithTwoAmbulances();
        Assignment[] t = silentPair(c);
        assignmentManager.markContactRegained(t[0].id());
        assignmentManager.onEnRoute(t[1].id());

        assignmentManager.onArrived(t[1].id());

        assertEquals(ResourceStatus.AVAILABLE, unitStatus("als-1"));
    }

    @Test
    void anIllegalArriveChangesNoRole() {
        Case c = criticalWithTwoAmbulances();
        Assignment[] t = silentPair(c);                            // the backup is still only ASSIGNED
        events.clear();

        assertThrows(IllegalStateException.class, () -> assignmentManager.onArrived(t[1].id()));

        assertEquals(AssignmentRole.PRIMARY, reload(t[0]).role());
        assertEquals(AssignmentRole.BACKUP, reload(t[1]).role());
        assertTrue(events.published().isEmpty());
    }

    // ---------- losing a trip ----------

    @Test
    void aMainTripThatFailsPromotesTheBackupWithoutQueueingTheCase() {
        Case c = criticalWithTwoAmbulances();
        Assignment[] t = silentPair(c);

        recovery.onFailed(t[0].id());                                 // also what "take out of service" does

        assertEquals(AssignmentRole.PRIMARY, reload(t[1]).role());
        assertEquals(CaseStatus.RESPONDING, caseStatus(c));
        assertEquals(0, queue.size());
    }

    @Test
    void aMainTripThatTimesOutPromotesTheBackup() {
        Case c = criticalWithTwoAmbulances();
        Assignment main = send();
        Assignment backup = backups.sendBackupFor(main).get();

        recovery.onTimedOut(main.id());

        assertEquals(AssignmentRole.PRIMARY, reload(backup).role());
        assertEquals(0, queue.size());
    }

    @Test
    void takingTheMainUnitOutOfServicePromotesTheBackup() {
        Case c = criticalWithTwoAmbulances();
        Assignment[] t = silentPair(c);

        overrides.takeOutOfService("als-1", "flat tyre");

        assertEquals(AssignmentRole.PRIMARY, reload(t[1]).role());
        assertEquals(CaseStatus.RESPONDING, caseStatus(c));
    }

    @Test
    void aPreemptedMainTripPromotesTheBackup() {
        Case c = criticalWithTwoAmbulances();
        Assignment[] t = silentPair(c);
        assignmentManager.markContactRegained(t[0].id());

        recovery.onPreempted(t[0].id());

        assertEquals(AssignmentRole.PRIMARY, reload(t[1]).role());
        assertEquals(ResourceStatus.AVAILABLE, unitStatus("als-1"));
        assertEquals(0, queue.size());
    }

    // ---------- marked units that are cancelled ----------

    @Test
    void cancellingTheCaseLeavesTheSilentUnitOfflineAndFreesTheBackup() {
        Case c = criticalWithTwoAmbulances();
        silentPair(c);

        overrides.cancelCase(c.id(), "false alarm");

        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
        assertEquals(ResourceStatus.AVAILABLE, unitStatus("als-2"));
    }

    @Test
    void replacingASilentUnitByHandLeavesItOfflineAndKeepsTheBackup() {
        Case c = criticalWithTwoAmbulances();
        Assignment[] t = silentPair(c);
        addUnit("als-3", ResourceType.AMBULANCE_ALS, FAR);

        overrides.sendUnit(c.id(), "als-3", "crew not answering");

        assertEquals(ResourceStatus.OFFLINE, unitStatus("als-1"));
        assertEquals(AssignmentStatus.ASSIGNED, reload(t[1]).status());
    }

    @Test
    void sendingTheBackupUnitByHandIsRefused() {
        Case c = criticalWithTwoAmbulances();
        silentPair(c);

        IllegalStateException refused = assertThrows(IllegalStateException.class,
                () -> overrides.sendUnit(c.id(), "als-2", "send it"));

        assertEquals("als-2 is already on its way to this case as the backup", refused.getMessage());
    }

    // ---------- preempting ----------

    @Test
    void aSilentUnitIsNeverPreemptedButAHealthyBackupMayBe() {
        addUnit("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        Case c = openCase("p1", RiskBand.HIGH);
        addUnit("als-2", ResourceType.AMBULANCE_ALS, FAR);
        Assignment[] t = silentPair(c);
        Case worse = openCase("p2", RiskBand.CRITICAL);

        assertTrue(preemptor.makeRoomFor(worse));

        assertEquals(AssignmentStatus.EN_ROUTE, reload(t[0]).status());
        assertEquals(AssignmentStatus.CANCELLED, reload(t[1]).status());
        assertFalse(preemptor.makeRoomFor(worse));                    // only the silent one is left
    }

    // ---------- a patient who gets worse ----------

    @Test
    void aBackupOfTheWrongTypeIsCancelledWhenTheCaseGetsWorse() {
        addUnit("als-1", ResourceType.AMBULANCE_ALS, NEAR);
        addUnit("nurse-1", ResourceType.NURSE, FAR);
        Case c = openCase("p1", RiskBand.MEDIUM);
        Assignment main = overrides.sendUnit(c.id(), "als-1", "send an ambulance");
        assignmentManager.onEnRoute(main.id());
        assignmentManager.markContactLost(main.id());
        Assignment backup = backups.sendBackupFor(reload(main)).get();   // a nurse, as MEDIUM asks
        Case worse = caseManager.handle(new RiskAssessment("p1", 0, RiskBand.HIGH, List.of(), NOW)).get();

        assertFalse(upgrader.upgradeIfWorse(worse, RiskBand.MEDIUM));   // the main ALS is still right

        assertEquals(AssignmentStatus.CANCELLED, reload(backup).status());
        assertEquals(ResourceStatus.AVAILABLE, unitStatus("nurse-1"));
        assertEquals(AssignmentRole.PRIMARY, reload(main).role());
    }

    @Test
    void demotingTheMainUnitCancelsTheBackupToo() {
        addUnit("nurse-1", ResourceType.NURSE, NEAR);
        Case c = openCase("p1", RiskBand.MEDIUM);
        addUnit("nurse-2", ResourceType.NURSE, FAR);
        Assignment[] t = silentPair(c);
        Case worse = caseManager.handle(new RiskAssessment("p1", 0, RiskBand.CRITICAL, List.of(), NOW)).get();

        assertTrue(upgrader.upgradeIfWorse(worse, RiskBand.MEDIUM));

        assertEquals(AssignmentRole.SUPPORT, reload(t[0]).role());
        assertEquals(AssignmentStatus.CANCELLED, reload(t[1]).status());
        assertEquals(1, queue.size());
    }
}
