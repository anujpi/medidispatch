package com.medidispatch.core.domain;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

public class AssignmentTest {

    private static final Instant ASSIGNED_AT = Instant.parse("2026-10-07T12:00:00Z");

    private Assignment newAssignment() {
        return new Assignment("case-1", "r1", AssignmentRole.PRIMARY, ASSIGNED_AT);
    }

    // ---------- construction ----------

    @Test
    void newAssignmentIsAssignedWithTheGivenValues() {
        Assignment a = newAssignment();

        assertEquals("case-1", a.caseId());
        assertEquals("r1", a.resourceId());
        assertEquals(ASSIGNED_AT, a.assignedAt());
        assertEquals(AssignmentStatus.ASSIGNED, a.status());
    }

    @Test
    void everyAssignmentGetsItsOwnId() {
        Assignment a = newAssignment();
        Assignment b = newAssignment();

        assertFalse(a.id().isBlank());
        assertNotEquals(a.id(), b.id());
    }

    @Test
    void nullOrBlankCaseIdIsRejected() {
        assertThrows(IllegalArgumentException.class, () -> new Assignment(null, "r1", AssignmentRole.PRIMARY, ASSIGNED_AT));
        assertThrows(IllegalArgumentException.class, () -> new Assignment("  ", "r1", AssignmentRole.PRIMARY, ASSIGNED_AT));
    }

    @Test
    void nullOrBlankResourceIdIsRejected() {
        assertThrows(IllegalArgumentException.class, () -> new Assignment("case-1", null, AssignmentRole.PRIMARY, ASSIGNED_AT));
        assertThrows(IllegalArgumentException.class, () -> new Assignment("case-1", " ", AssignmentRole.PRIMARY, ASSIGNED_AT));
    }

    @Test
    void nullAssignedAtIsRejected() {
        assertThrows(IllegalArgumentException.class, () -> new Assignment("case-1", "r1", AssignmentRole.PRIMARY, null));
    }

    // ---------- transitions ----------

    @Test
    void fullHappyPathReachesDone() {
        Assignment a = newAssignment();

        a.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT);
        a.transitionTo(AssignmentStatus.ARRIVED, ASSIGNED_AT);
        a.transitionTo(AssignmentStatus.DONE, ASSIGNED_AT);

        assertEquals(AssignmentStatus.DONE, a.status());
    }

    @Test
    void canBeCancelledFromEveryNonTerminalStatus() {
        Assignment fromAssigned = newAssignment();
        fromAssigned.transitionTo(AssignmentStatus.CANCELLED, ASSIGNED_AT);
        assertEquals(AssignmentStatus.CANCELLED, fromAssigned.status());

        Assignment fromEnRoute = newAssignment();
        fromEnRoute.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT);
        fromEnRoute.transitionTo(AssignmentStatus.CANCELLED, ASSIGNED_AT);
        assertEquals(AssignmentStatus.CANCELLED, fromEnRoute.status());

        Assignment fromArrived = newAssignment();
        fromArrived.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT);
        fromArrived.transitionTo(AssignmentStatus.ARRIVED, ASSIGNED_AT);
        fromArrived.transitionTo(AssignmentStatus.CANCELLED, ASSIGNED_AT);
        assertEquals(AssignmentStatus.CANCELLED, fromArrived.status());
    }

    @Test
    void illegalTransitionThrowsAndLeavesTheStatusUnchanged() {
        Assignment a = newAssignment();                       // ASSIGNED

        assertThrows(IllegalStateException.class, () -> a.transitionTo(AssignmentStatus.ARRIVED, ASSIGNED_AT));

        assertEquals(AssignmentStatus.ASSIGNED, a.status());
    }

    @Test
    void errorMessageNamesBothStatuses() {
        Assignment a = newAssignment();

        IllegalStateException e = assertThrows(IllegalStateException.class,
                () -> a.transitionTo(AssignmentStatus.DONE, ASSIGNED_AT));

        assertTrue(e.getMessage().contains("ASSIGNED"));
        assertTrue(e.getMessage().contains("DONE"));
    }

    @Test
    void nullNextStatusIsRejectedAndStatusUnchanged() {
        Assignment a = newAssignment();

        assertThrows(IllegalArgumentException.class, () -> a.transitionTo(null, ASSIGNED_AT));

        assertEquals(AssignmentStatus.ASSIGNED, a.status());
    }

    @Test
    void nothingLeavesDone() {
        Assignment a = newAssignment();
        a.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT);
        a.transitionTo(AssignmentStatus.ARRIVED, ASSIGNED_AT);
        a.transitionTo(AssignmentStatus.DONE, ASSIGNED_AT);

        assertThrows(IllegalStateException.class, () -> a.transitionTo(AssignmentStatus.CANCELLED, ASSIGNED_AT));
        assertEquals(AssignmentStatus.DONE, a.status());
    }

    @Test
    void nothingLeavesCancelled() {
        Assignment a = newAssignment();
        a.transitionTo(AssignmentStatus.CANCELLED, ASSIGNED_AT);

        assertThrows(IllegalStateException.class, () -> a.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT));
        assertEquals(AssignmentStatus.CANCELLED, a.status());
    }

    // ---------- role ----------

    @Test
    void theRoleIsKept() {
        assertEquals(AssignmentRole.PRIMARY, newAssignment().role());
        assertEquals(AssignmentRole.SUPPORT,
                new Assignment("case-1", "nurse-1", AssignmentRole.SUPPORT, ASSIGNED_AT).role());
    }

    @Test
    void aMissingRoleIsRejected() {
        assertThrows(IllegalArgumentException.class, () -> new Assignment("case-1", "r1", null, ASSIGNED_AT));
    }

    // ---------- demotion to first responder ----------

    @Test
    void aMainResponseCanBecomeAFirstResponderAndKeepsGoing() {
        Assignment a = newAssignment();
        a.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT);

        a.demoteToSupport();

        assertEquals(AssignmentRole.SUPPORT, a.role());
        assertEquals(AssignmentStatus.EN_ROUTE, a.status());
    }

    @Test
    void aFirstResponderCannotBeDemotedAgain() {
        Assignment a = newAssignment();
        a.demoteToSupport();

        assertThrows(IllegalStateException.class, () -> a.demoteToSupport());
        assertEquals(AssignmentRole.SUPPORT, a.role());
    }

    @Test
    void anEndedTripCannotBeDemotedAndNothingChanges() {
        Assignment a = newAssignment();
        a.transitionTo(AssignmentStatus.CANCELLED, ASSIGNED_AT);

        assertThrows(IllegalStateException.class, () -> a.demoteToSupport());
        assertEquals(AssignmentRole.PRIMARY, a.role());
    }

    // ---- restore: rebuilding a stored trip (used by storage adapters) ----

    /** restore keeps the saved id (no new random one), role and status. */
    @Test
    void restoreRebuildsEveryField() {
        Assignment a = Assignment.restore("t1", "c1", "u1", AssignmentRole.SUPPORT, AssignmentStatus.EN_ROUTE, ASSIGNED_AT, null, Set.of(), ASSIGNED_AT, null);

        assertEquals("t1", a.id());
        assertEquals("c1", a.caseId());
        assertEquals("u1", a.resourceId());
        assertEquals(AssignmentRole.SUPPORT, a.role());
        assertEquals(AssignmentStatus.EN_ROUTE, a.status());
        assertEquals(ASSIGNED_AT, a.assignedAt());
    }

    /** A restored trip still obeys its rules: a finished trip cannot restart or be demoted. */
    @Test
    void aRestoredTripStillObeysTheRules() {
        Assignment a = Assignment.restore("t1", "c1", "u1", AssignmentRole.PRIMARY, AssignmentStatus.DONE, ASSIGNED_AT, null, Set.of(), ASSIGNED_AT, null);

        assertThrows(IllegalStateException.class, () -> a.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT));
        assertThrows(IllegalStateException.class, () -> a.demoteToSupport());
        assertEquals(AssignmentStatus.DONE, a.status());
        assertEquals(AssignmentRole.PRIMARY, a.role());
    }

    /** restore checks its arguments like the constructor, plus the id and the status. */
    @Test
    void restoreRejectsMissingValues() {
        assertThrows(IllegalArgumentException.class,
                () -> Assignment.restore(" ", "c1", "u1", AssignmentRole.PRIMARY, AssignmentStatus.ASSIGNED, ASSIGNED_AT, null, Set.of(), ASSIGNED_AT, null));
        assertThrows(IllegalArgumentException.class,
                () -> Assignment.restore("t1", "c1", "u1", AssignmentRole.PRIMARY, null, ASSIGNED_AT, null, Set.of(), ASSIGNED_AT, null));
        assertThrows(IllegalArgumentException.class,
                () -> Assignment.restore("t1", "c1", "u1", null, AssignmentStatus.ASSIGNED, ASSIGNED_AT, null, Set.of(), ASSIGNED_AT, null));
        assertThrows(IllegalArgumentException.class,
                () -> Assignment.restore("t1", "", "u1", AssignmentRole.PRIMARY, AssignmentStatus.ASSIGNED, ASSIGNED_AT, null, Set.of(), ASSIGNED_AT, null));
    }

    // ---- transport: the second leg, scene to hospital ----

    private Assignment arrived(AssignmentRole role) {
        Assignment a = new Assignment("c1", "u1", role, ASSIGNED_AT);
        a.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT);
        a.transitionTo(AssignmentStatus.ARRIVED, ASSIGNED_AT);
        return a;
    }

    @Test
    void aNewTripHasNoHospital() {
        assertTrue(newAssignment().hospitalId().isEmpty());
    }

    @Test
    void startTransportMovesToTransportingAndRecordsTheHospitalAndNeeds() {
        Assignment a = arrived(AssignmentRole.PRIMARY);

        a.startTransport("h-apollo", Set.of(Capability.STROKE), ASSIGNED_AT);

        assertEquals(AssignmentStatus.TRANSPORTING, a.status());
        assertEquals("h-apollo", a.hospitalId().orElseThrow());
        assertEquals(Set.of(Capability.STROKE), a.needs());
    }

    @Test
    void aNewTripNeedsNothing() {
        assertTrue(newAssignment().needs().isEmpty());
    }

    /** The needs are copied: changing the caller's set later changes nothing, and the copy cannot be changed. */
    @Test
    void needsAreAnUnmodifiableCopy() {
        Assignment a = arrived(AssignmentRole.PRIMARY);
        Set<Capability> given = new HashSet<>(Set.of(Capability.TRAUMA));

        a.startTransport("h-apollo", given, ASSIGNED_AT);
        given.add(Capability.PAEDIATRIC);

        assertEquals(Set.of(Capability.TRAUMA), a.needs());
        assertThrows(UnsupportedOperationException.class, () -> a.needs().add(Capability.CARDIAC));
    }

    @Test
    void missingOrNullNeedsAreRejectedAndNothingChanges() {
        Assignment a = arrived(AssignmentRole.PRIMARY);
        Set<Capability> withNull = new HashSet<>();
        withNull.add(null);

        assertThrows(IllegalArgumentException.class, () -> a.startTransport("h-apollo", null, ASSIGNED_AT));
        assertThrows(IllegalArgumentException.class, () -> a.startTransport("h-apollo", withNull, ASSIGNED_AT));
        assertEquals(AssignmentStatus.ARRIVED, a.status());
        assertTrue(a.hospitalId().isEmpty());
    }

    /** The hospital stays on the trip after it ends: the record says where the patient went. */
    @Test
    void theHospitalIsKeptWhenTheTripIsDone() {
        Assignment a = arrived(AssignmentRole.PRIMARY);
        a.startTransport("h-apollo", Set.of(), ASSIGNED_AT);

        a.transitionTo(AssignmentStatus.DONE, ASSIGNED_AT);

        assertEquals("h-apollo", a.hospitalId().orElseThrow());
    }

    @Test
    void aFirstResponderCannotTransport() {
        Assignment a = arrived(AssignmentRole.SUPPORT);

        assertThrows(IllegalStateException.class, () -> a.startTransport("h-apollo", Set.of(), ASSIGNED_AT));
        assertEquals(AssignmentStatus.ARRIVED, a.status());
        assertTrue(a.hospitalId().isEmpty());
    }

    @Test
    void onlyAnArrivedTripCanTransport() {
        Assignment a = newAssignment();

        assertThrows(IllegalStateException.class, () -> a.startTransport("h-apollo", Set.of(), ASSIGNED_AT));
        assertEquals(AssignmentStatus.ASSIGNED, a.status());
        assertTrue(a.hospitalId().isEmpty());
    }

    @Test
    void aBlankHospitalIsRejected() {
        Assignment a = arrived(AssignmentRole.PRIMARY);

        assertThrows(IllegalArgumentException.class, () -> a.startTransport(" ", Set.of(), ASSIGNED_AT));
        assertThrows(IllegalArgumentException.class, () -> a.startTransport(null, Set.of(), ASSIGNED_AT));
        assertEquals(AssignmentStatus.ARRIVED, a.status());
    }

    /** transitionTo cannot reach TRANSPORTING: that would be a transport with no destination. */
    @Test
    void transitionToCannotStartATransport() {
        Assignment a = arrived(AssignmentRole.PRIMARY);

        assertThrows(IllegalStateException.class, () -> a.transitionTo(AssignmentStatus.TRANSPORTING, ASSIGNED_AT));
        assertEquals(AssignmentStatus.ARRIVED, a.status());
    }

    @Test
    void aTransportingTripCannotBeDemoted() {
        Assignment a = arrived(AssignmentRole.PRIMARY);
        a.startTransport("h-apollo", Set.of(), ASSIGNED_AT);

        assertThrows(IllegalStateException.class, () -> a.demoteToSupport());
        assertEquals(AssignmentRole.PRIMARY, a.role());
    }

    @Test
    void restoreKeepsTheHospitalAndNeeds() {
        Assignment a = Assignment.restore("t1", "c1", "u1", AssignmentRole.PRIMARY, AssignmentStatus.TRANSPORTING,
                ASSIGNED_AT, "h-apollo", Set.of(Capability.STROKE), ASSIGNED_AT, null);

        assertEquals(AssignmentStatus.TRANSPORTING, a.status());
        assertEquals("h-apollo", a.hospitalId().orElseThrow());
        assertEquals(Set.of(Capability.STROKE), a.needs());
    }

    @Test
    void restoreRejectsMissingNeeds() {
        assertThrows(IllegalArgumentException.class, () -> Assignment.restore("t1", "c1", "u1",
                AssignmentRole.PRIMARY, AssignmentStatus.DONE, ASSIGNED_AT, null, null, ASSIGNED_AT, null));
    }

    @Test
    void restoreRejectsATransportWithoutAHospitalOrABlankHospital() {
        assertThrows(IllegalArgumentException.class, () -> Assignment.restore("t1", "c1", "u1",
                AssignmentRole.PRIMARY, AssignmentStatus.TRANSPORTING, ASSIGNED_AT, null, Set.of(), ASSIGNED_AT, null));
        assertThrows(IllegalArgumentException.class, () -> Assignment.restore("t1", "c1", "u1",
                AssignmentRole.PRIMARY, AssignmentStatus.DONE, ASSIGNED_AT, " ", Set.of(), ASSIGNED_AT, null));
    }

    /** The public constructor is unchanged: a new random id each time, starting in ASSIGNED. */
    @Test
    void aNewTripStillGetsItsOwnIdAndStartsAssigned() {
        Assignment a = new Assignment("c1", "u1", AssignmentRole.PRIMARY, ASSIGNED_AT);
        Assignment b = new Assignment("c1", "u1", AssignmentRole.PRIMARY, ASSIGNED_AT);

        assertNotEquals(a.id(), b.id());
        assertEquals(AssignmentStatus.ASSIGNED, a.status());
    }

    // ---------- "no contact" ----------

    private static final Instant LATER = ASSIGNED_AT.plusSeconds(10);
    private static final Instant LATEST = ASSIGNED_AT.plusSeconds(50);

    private Assignment enRoute() {
        Assignment a = newAssignment();
        a.transitionTo(AssignmentStatus.EN_ROUTE, LATER);
        return a;
    }

    @Test
    void aNewTripCountsItsStatusFromTheAssignmentAndIsInContact() {
        Assignment a = newAssignment();

        assertEquals(ASSIGNED_AT, a.statusSince());
        assertTrue(a.contactLostAt().isEmpty());
    }

    @Test
    void everyStatusChangeStartsTheStatusClockAgain() {
        Assignment a = enRoute();
        assertEquals(LATER, a.statusSince());

        a.transitionTo(AssignmentStatus.ARRIVED, LATEST);
        assertEquals(LATEST, a.statusSince());

        a.startTransport("h-apollo", Set.of(), LATEST.plusSeconds(60));
        assertEquals(LATEST.plusSeconds(60), a.statusSince());
    }

    @Test
    void aTripOnItsWayCanLoseAndRegainContactWithoutChangingStatus() {
        Assignment a = enRoute();

        a.loseContact(LATEST);

        assertEquals(LATEST, a.contactLostAt().orElseThrow());
        assertEquals(AssignmentStatus.EN_ROUTE, a.status());
        assertEquals(LATER, a.statusSince());

        a.regainContact();

        assertTrue(a.contactLostAt().isEmpty());
        assertEquals(LATER, a.statusSince());
    }

    @Test
    void aStatusChangeTakesTheMarkOff() {
        Assignment a = enRoute();
        a.loseContact(LATEST);

        a.transitionTo(AssignmentStatus.FAILED, LATEST);

        assertTrue(a.contactLostAt().isEmpty());
    }

    @Test
    void onlyAnUnmarkedTripOnItsWayCanLoseContact() {
        Assignment assigned = newAssignment();
        assertThrows(IllegalStateException.class, () -> assigned.loseContact(LATER));
        assertTrue(assigned.contactLostAt().isEmpty());

        Assignment arrived = enRoute();
        arrived.transitionTo(AssignmentStatus.ARRIVED, LATEST);
        assertThrows(IllegalStateException.class, () -> arrived.loseContact(LATEST));

        Assignment marked = enRoute();
        marked.loseContact(LATER);
        assertThrows(IllegalStateException.class, () -> marked.loseContact(LATEST));
        assertEquals(LATER, marked.contactLostAt().orElseThrow());

        assertThrows(IllegalArgumentException.class, () -> enRoute().loseContact(null));
    }

    @Test
    void aTripInContactCannotRegainIt() {
        assertThrows(IllegalStateException.class, () -> enRoute().regainContact());
    }

    @Test
    void restoreKeepsTheStatusClockAndTheMark() {
        Assignment a = Assignment.restore("t1", "c1", "u1", AssignmentRole.PRIMARY, AssignmentStatus.EN_ROUTE,
                ASSIGNED_AT, null, Set.of(), LATER, LATEST);

        assertEquals(LATER, a.statusSince());
        assertEquals(LATEST, a.contactLostAt().orElseThrow());
    }

    @Test
    void restoreRejectsAMissingStatusTime() {
        assertThrows(IllegalArgumentException.class, () -> Assignment.restore("t1", "c1", "u1",
                AssignmentRole.PRIMARY, AssignmentStatus.EN_ROUTE, ASSIGNED_AT, null, Set.of(), null, null));
    }

    @Test
    void aStatusChangeNeedsATime() {
        Assignment a = newAssignment();

        assertThrows(IllegalArgumentException.class, () -> a.transitionTo(AssignmentStatus.EN_ROUTE, null));
        assertEquals(AssignmentStatus.ASSIGNED, a.status());
    }

    @Test
    void theMainTripAndTheBackupCanSwapRolesAndKeepTheirMark() {
        Assignment main = newAssignment();
        main.transitionTo(AssignmentStatus.EN_ROUTE, ASSIGNED_AT);
        main.loseContact(ASSIGNED_AT);
        Assignment backup = new Assignment("case-1", "r2", AssignmentRole.BACKUP, ASSIGNED_AT);

        main.demoteToBackup();
        backup.promoteToPrimary();

        assertEquals(AssignmentRole.BACKUP, main.role());
        assertEquals(AssignmentRole.PRIMARY, backup.role());
        assertTrue(main.contactLostAt().isPresent());
    }

    @Test
    void onlyTheRightTripsCanSwapAndARefusalChangesNothing() {
        Assignment main = arrived(AssignmentRole.PRIMARY);
        Assignment support = arrived(AssignmentRole.SUPPORT);
        Assignment ended = new Assignment("case-1", "r2", AssignmentRole.BACKUP, ASSIGNED_AT);
        ended.transitionTo(AssignmentStatus.CANCELLED, ASSIGNED_AT);

        assertThrows(IllegalStateException.class, () -> main.demoteToBackup());
        assertThrows(IllegalStateException.class, () -> main.promoteToPrimary());
        assertThrows(IllegalStateException.class, () -> support.promoteToPrimary());
        assertThrows(IllegalStateException.class, () -> support.demoteToBackup());
        assertThrows(IllegalStateException.class, () -> ended.promoteToPrimary());

        assertEquals(AssignmentRole.PRIMARY, main.role());
        assertEquals(AssignmentRole.SUPPORT, support.role());
        assertEquals(AssignmentRole.BACKUP, ended.role());
    }
}
