package com.medidispatch.core.engine;

import com.medidispatch.core.domain.Assignment;
import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.Capability;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.core.event.AssignmentRoleChanged;
import com.medidispatch.core.event.AssignmentStatusChanged;
import com.medidispatch.core.event.ContactLost;
import com.medidispatch.core.event.ContactRegained;
import com.medidispatch.core.port.AssignmentRepository;
import com.medidispatch.core.port.EventPublisher;
import com.medidispatch.core.port.ResourceClaimer;
import com.medidispatch.core.port.ResourceRepository;

import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;

/**
 * Moves a trip through its lifecycle and cleans up when it ends.
 * <p>
 * Every method finds the trip by its own id, moves it to the next status (illegal moves throw before
 * anything changes), saves it and publishes an {@link AssignmentStatusChanged}. When the trip ends, the
 * unit's claim is released and the unit is returned: to {@code AVAILABLE} after a normal end or a
 * cancellation, to {@code OFFLINE} after a timeout or failure, or when a trip marked "no contact" is
 * cancelled, so a broken or silent unit is never picked again straight away.
 * <p>
 * Trips are addressed by assignment id, not case id, because a unit reports about its own trip and a case
 * can have more than one trip at a time (an ambulance, a first responder and a backup). Every method returns the
 * updated trip, so callers know which case and role it belonged to.
 */
public class AssignmentManager {
    private final AssignmentRepository assignments;
    private final ResourceRepository resources;
    private final ResourceClaimer claimer;
    private final EventPublisher publisher;
    private final Clock clock;

    /**
     * Creates the manager.
     *
     * @param assignments where trips are stored
     * @param resources   where units are stored
     * @param claimer     holds the unit claims to release when a trip ends
     * @param publisher   where status changes are announced
     * @param clock       source of event times
     * @throws IllegalArgumentException if any argument is missing
     */
    public AssignmentManager(AssignmentRepository assignments, ResourceRepository resources,
                             ResourceClaimer claimer, EventPublisher publisher, Clock clock) {
        if (assignments == null || resources == null || claimer == null || publisher == null || clock == null) {
            throw new IllegalArgumentException("assignments, resources, claimer, publisher and clock are required");
        }
        this.assignments = assignments;
        this.resources = resources;
        this.claimer = claimer;
        this.publisher = publisher;
        this.clock = clock;
    }

    /**
     * The crew acknowledged and set off: ASSIGNED to EN_ROUTE.
     *
     * @param assignmentId the trip that moves
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip or the move is not allowed
     */
    public Assignment onEnRoute(String assignmentId) {
        return move(assignmentId, AssignmentStatus.EN_ROUTE);
    }

    /**
     * The crew reached the patient: EN_ROUTE to ARRIVED.
     * <p>
     * A backup that arrives first takes the case: the old main trip becomes the BACKUP and this one the PRIMARY.
     * When the main response (PRIMARY) arrives, every other trip on the case stands down and its unit is let go:
     * the trip becomes DONE if that crew had arrived, or CANCELLED if they were still on the way. A crew cancelled
     * while marked "no contact" goes offline instead of becoming free.
     *
     * @param assignmentId the trip that moves
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip or the move is not allowed; nothing is changed
     */
    public Assignment onArrived(String assignmentId) {
        Assignment a = find(assignmentId);
        // roles only change for a legal arrive; an illegal one is refused by move() with nothing touched
        if (a.role() == AssignmentRole.BACKUP && a.status().canTransitionTo(AssignmentStatus.ARRIVED)) {
            takeOver(a);
        }
        Assignment arrived = move(assignmentId, AssignmentStatus.ARRIVED);
        if (arrived.role() == AssignmentRole.PRIMARY) {
            standDownOthers(arrived);
        }
        return arrived;
    }

    /**
     * Makes the case's backup its main response, after the main trip was lost. A backup that is not marked
     * "no contact" is preferred. Normally called through {@link ResponseRecovery}.
     *
     * @param caseId the case that lost its main trip
     * @return the promoted trip, or empty if the case has no active backup
     * @throws IllegalArgumentException if {@code caseId} is blank
     */
    public Optional<Assignment> promoteBackup(String caseId) {
        if (caseId == null || caseId.isBlank()) {
            throw new IllegalArgumentException("caseId is required");
        }
        Assignment chosen = null;
        for (Assignment a : assignments.findActiveByCaseId(caseId)) {
            if (a.role() == AssignmentRole.BACKUP && (chosen == null || a.contactLostAt().isEmpty())) {
                chosen = a;
            }
        }
        if (chosen == null) {
            return Optional.empty();
        }
        promote(chosen);
        return Optional.of(chosen);
    }

    /**
     * The crew sets off with the patient for {@code hospitalId}: ARRIVED to TRANSPORTING. The unit stays ASSIGNED and
     * keeps its claim until the trip is completed. Normally called through {@link TransportCoordinator#start}, which
     * chooses the hospital and moves the case too.
     *
     * @param assignmentId the trip that moves
     * @param hospitalId   the hospital the patient is taken to
     * @param needs        the specialist services the patient needs; empty means nothing special
     * @return the updated trip
     * @throws IllegalArgumentException if an id is blank or {@code needs} is missing
     * @throws IllegalStateException    if there is no such trip, it is not the main (PRIMARY) trip, or it is not
     *                                  ARRIVED
     */
    public Assignment startTransport(String assignmentId, String hospitalId, Set<Capability> needs) {
        Assignment a = find(assignmentId);
        AssignmentStatus from = a.status();
        Instant now = clock.instant();
        a.startTransport(hospitalId, needs, now);                   // refuses before anything changes
        assignments.save(a);
        publisher.publish(new AssignmentStatusChanged(
                a.id(), a.caseId(), a.resourceId(), from, a.status(), now));
        return a;
    }

    /**
     * The job is finished, on scene or at the hospital: ARRIVED or TRANSPORTING to DONE. The unit becomes available
     * again.
     *
     * @param assignmentId the trip that ends
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip or the move is not allowed
     */
    public Assignment complete(String assignmentId) {
        return move(assignmentId, AssignmentStatus.DONE);
    }

    /**
     * The trip is called off at any stage before it ended (for example, the unit was preempted).
     * The unit becomes available again, unless the trip was marked "no contact": then it goes offline.
     *
     * @param assignmentId the trip that ends
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip or it has already ended
     */
    public Assignment cancel(String assignmentId) {
        return move(assignmentId, AssignmentStatus.CANCELLED);
    }

    /**
     * The crew never acknowledged: ASSIGNED to TIMED_OUT. The unit goes offline.
     * Normally called through {@link ResponseRecovery#onTimedOut(String)}, which also requeues the case.
     *
     * @param assignmentId the trip that ends
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip or it is no longer ASSIGNED
     */
    public Assignment timeOut(String assignmentId) {
        return move(assignmentId, AssignmentStatus.TIMED_OUT);
    }

    /**
     * The unit cannot complete the trip (breakdown, lost signal, stalled). The unit goes offline.
     * Normally called through {@link ResponseRecovery#onFailed(String)}, which also requeues the case.
     *
     * @param assignmentId the trip that ends
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip or it has already ended
     */
    public Assignment onFailed(String assignmentId){
        return move(assignmentId, AssignmentStatus.FAILED);
    }

    /**
     * The unit is no longer enough for the case: its trip becomes a first responder's (PRIMARY to SUPPORT) and
     * keeps going. Normally called through {@link ResponseUpgrader}, which also requeues the case for a better unit.
     *
     * @param assignmentId the trip whose role changes
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip, it is not PRIMARY, or it has ended
     */
    public Assignment demoteToSupport(String assignmentId) {
        Assignment a = find(assignmentId);
        AssignmentRole from = a.role();
        a.demoteToSupport();                                 // refuses before anything changes
        saveRole(a, from);
        return a;
    }

    /**
     * Marks a trip that is on its way "no contact" and announces it once. The trip stays EN_ROUTE. Normally called
     * by {@link TripMonitor}.
     *
     * @param assignmentId the trip to mark
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip, it is not EN_ROUTE, or it is already marked
     */
    public Assignment markContactLost(String assignmentId) {
        Assignment a = find(assignmentId);
        Instant now = clock.instant();
        a.loseContact(now);                                   // refuses before anything changes
        assignments.save(a);
        publisher.publish(new ContactLost(a.id(), a.caseId(), a.resourceId(), now));
        return a;
    }

    /**
     * Takes the "no contact" mark off a trip and announces it. Normally called by {@link TripMonitor}.
     *
     * @param assignmentId the marked trip
     * @return the updated trip
     * @throws IllegalArgumentException if {@code assignmentId} is blank
     * @throws IllegalStateException    if there is no such trip or it is not marked
     */
    public Assignment markContactRegained(String assignmentId) {
        Assignment a = find(assignmentId);
        a.regainContact();                                    // refuses before anything changes
        assignments.save(a);
        publisher.publish(new ContactRegained(a.id(), a.caseId(), a.resourceId(), clock.instant()));
        return a;
    }

    private Assignment find(String assignmentId) {
        if (assignmentId == null || assignmentId.isBlank()) {
            throw new IllegalArgumentException("assignmentId is required");
        }
        return assignments.findById(assignmentId)
                .orElseThrow(() -> new IllegalStateException("No assignment " + assignmentId));
    }

    private Assignment move(String assignmentId, AssignmentStatus next) {
        Assignment a = find(assignmentId);
        AssignmentStatus from = a.status();
        boolean wasMarked = a.contactLostAt().isPresent();
        Instant now = clock.instant();
        a.transitionTo(next, now);                           // an illegal move throws here, before anything changes
        assignments.save(a);
        if (next.isTerminal()) {                             // the trip ended: the unit leaves it
            // a crew nobody can reach is not free just because its trip was called off
            boolean lost = next == AssignmentStatus.TIMED_OUT || next == AssignmentStatus.FAILED
                    || (next == AssignmentStatus.CANCELLED && wasMarked);
            ResourceStatus after = lost ? ResourceStatus.OFFLINE : ResourceStatus.AVAILABLE;
            releaseUnit(a,after);
        }
        // a marked crew that reaches the patient is back in contact; a trip that ends any other way is not
        if (wasMarked && next == AssignmentStatus.ARRIVED) {
            publisher.publish(new ContactRegained(a.id(), a.caseId(), a.resourceId(), now));
        }
        publisher.publish(new AssignmentStatusChanged(
                a.id(), a.caseId(), a.resourceId(), from, next, now));
        return a;
    }

    // the backup got there first: the two trips swap roles, the old main one first so there are never two
    private void takeOver(Assignment backup) {
        for (Assignment a : assignments.findActiveByCaseId(backup.caseId())) {
            if (a.role() == AssignmentRole.PRIMARY) {
                a.demoteToBackup();                          // refuses before anything changes
                saveRole(a, AssignmentRole.PRIMARY);
            }
        }
        promote(backup);
    }

    private void promote(Assignment backup) {
        backup.promoteToPrimary();
        saveRole(backup, AssignmentRole.BACKUP);
    }

    private void saveRole(Assignment a, AssignmentRole from) {
        assignments.save(a);
        publisher.publish(new AssignmentRoleChanged(
                a.id(), a.caseId(), a.resourceId(), from, a.role(), clock.instant()));
    }

    // the main response has arrived: end every other trip on the case so those units are let go
    private void standDownOthers(Assignment main) {
        for (Assignment a : assignments.findActiveByCaseId(main.caseId())) {
            if (!a.id().equals(main.id())) {
                move(a.id(), a.status() == AssignmentStatus.ARRIVED ? AssignmentStatus.DONE : AssignmentStatus.CANCELLED);
            }
        }
    }

    private void releaseUnit(Assignment a,ResourceStatus after) {
        claimer.release(a.resourceId(), a.caseId());
        Resource unit = resources.findById(a.resourceId())
                .orElseThrow(() -> new IllegalStateException("Resource " + a.resourceId() + " not found"));
        if (unit.status() == ResourceStatus.ASSIGNED) {      // an OFFLINE unit stays offline
            unit.transitionTo(after);
            resources.save(unit);
        }
    }
}
