package com.medidispatch.core.engine;

import com.medidispatch.core.domain.Assignment;
import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.port.AssignmentRepository;
import com.medidispatch.core.port.ResourceRepository;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * Watches units that are on their way, marks the trip "no contact" when a unit goes silent or stops making progress,
 * sends a backup if the main crew stays that way, and gives up on a trip if it goes on for too long.
 * <p>
 * Meant to be called regularly (a scheduled job in the Spring service). Two separate signs, because a stuck
 * ambulance with working GPS is not silent:
 * <ul>
 *   <li><b>silent</b>: no position report for {@code signalTimeout};</li>
 *   <li><b>stalled</b>: reports keep coming but the unit has not really moved for {@code stallTimeout}.</li>
 * </ul>
 * Both are measured from the later of the unit's last report or move and the time the crew set off, so data from
 * before that is ignored. A unit that has not reported any position since it was assigned cannot be judged stalled,
 * but it is marked as silent: the control room should know that nobody can see it.
 * <p>
 * Either sign puts the mark on the trip, and it is announced once. The mark comes off when both signs are gone.
 * Only this monitor takes it off (a single position report does not). The mark is not a status: the trip stays
 * EN_ROUTE and its case stays as it was, because a crew in a dead spot is usually still coming.
 * <p>
 * When the main (PRIMARY) trip's mark is {@code backupAfter} old and the case has no active backup, a free unit is
 * sent as BACKUP through {@link BackupDispatcher}. With none free, the next check tries again. The first trip is
 * not touched, and a backup keeps coming even if the first crew is heard again.
 * <p>
 * A trip is failed, through {@link ResponseRecovery#onFailed(String)}, only when the unit has reported at least once
 * since it was assigned, the mark is at least {@code failAfter} old, and the unit has been silent for
 * {@code signalTimeout + failAfter} or standing still for {@code stallTimeout + failAfter}. A main trip also needs
 * an active backup that is not marked, so the case is never given up with nobody better coming. A crew that never
 * sends a position (a phone app without GPS) is marked but never failed automatically; it is left to the operator.
 * Exactly on a deadline counts as passed.
 * <p>
 * Only EN_ROUTE trips are checked: ASSIGNED trips are {@link TimeoutMonitor}'s job, and an ARRIVED crew is
 * supposed to stand still.
 */
public class TripMonitor {
    private final AssignmentRepository assignments;
    private final ResourceRepository resource;
    private final AssignmentManager assignmentManager;
    private final ResponseRecovery recovery;
    private final BackupDispatcher backup;
    private final Clock clock;
    private final Duration signalTimeout;
    private final Duration stallTimeout;
    private final Duration backupAfter;
    private final Duration failAfter;

    /**
     * Creates the monitor.
     *
     * @param assignments       where trips are stored
     * @param resource          where units (and their last report and move times) are stored
     * @param assignmentManager puts the "no contact" mark on a trip and takes it off
     * @param recovery          handles a failed trip and its case
     * @param backup            sends a second unit when the main crew stays marked
     * @param clock             source of the current time
     * @param signalTimeout     how long a unit may stay silent before it is marked; must be positive
     * @param stallTimeout      how long a unit may report without moving before it is marked; must be positive
     * @param backupAfter       how old the main trip's mark is when a backup is sent; must be positive
     * @param failAfter         how much longer a marked trip is given before it is failed; must be positive
     * @throws IllegalArgumentException if an argument is missing or a timeout is not positive
     */
    public TripMonitor(AssignmentRepository assignments, ResourceRepository resource,
                       AssignmentManager assignmentManager, ResponseRecovery recovery, BackupDispatcher backup,
                       Clock clock, Duration signalTimeout, Duration stallTimeout, Duration backupAfter,
                       Duration failAfter) {
        if (assignments == null || resource == null || assignmentManager == null || recovery == null
                || backup == null || clock == null || signalTimeout == null || stallTimeout == null
                || backupAfter == null || failAfter == null) {
            throw new IllegalArgumentException("assignments, resource, assignmentManager, recovery, backup, clock, "
                    + "signalTimeout, stallTimeout, backupAfter and failAfter are required");
        }
        if (signalTimeout.isZero() || signalTimeout.isNegative()) {
            throw new IllegalArgumentException("signalTimeout must be positive, got " + signalTimeout);
        }
        if (stallTimeout.isZero() || stallTimeout.isNegative()) {
            throw new IllegalArgumentException("stallTimeout must be positive, got " + stallTimeout);
        }
        if (backupAfter.isZero() || backupAfter.isNegative()) {
            throw new IllegalArgumentException("backupAfter must be positive, got " + backupAfter);
        }
        if (failAfter.isZero() || failAfter.isNegative()) {
            throw new IllegalArgumentException("failAfter must be positive, got " + failAfter);
        }
        this.assignments = assignments;
        this.resource = resource;
        this.assignmentManager = assignmentManager;
        this.recovery = recovery;
        this.backup = backup;
        this.clock = clock;
        this.signalTimeout = signalTimeout;
        this.stallTimeout = stallTimeout;
        this.backupAfter = backupAfter;
        this.failAfter = failAfter;
    }

    /**
     * Applies the rules to every active trip.
     *
     * @return how many trips were failed
     * @throws IllegalStateException if an en-route trip's unit is missing
     */
    public int checkTrips() {
        int failed = 0;
        for (Assignment a : assignments.findActive()) {
            if (checkTrip(a.id())) {
                failed++;
            }
        }
        return failed;
    }

    /**
     * Applies the rules to one trip: marks it, takes the mark off, sends a backup for it, or fails it. The trip is
     * read again here, so a caller can check trips one by one and see what happened in between.
     *
     * @param assignmentId the trip to check
     * @return {@code true} if the trip was failed; {@code false} otherwise, including when there is no such trip or
     *         it is not EN_ROUTE
     * @throws IllegalStateException if the trip's unit is missing
     */
    public boolean checkTrip(String assignmentId) {
        Optional<Assignment> found = assignments.findById(assignmentId);
        if (found.isEmpty() || found.get().status() != AssignmentStatus.EN_ROUTE) {
            return false;
        }
        Assignment a = found.get();
        Resource unit = resource.findById(a.resourceId())
                .orElseThrow(() -> new IllegalStateException("Unit " + a.resourceId() + " not found"));
        Instant now = clock.instant();

        boolean heard = unit.lastSeenAt().isPresent() && unit.lastSeenAt().get().isAfter(a.assignedAt());
        Instant silentSince = laterOf(unit.lastSeenAt(), a.statusSince());
        Instant stillSince = laterOf(unit.lastMovedAt(), a.statusSince());
        boolean silent = passed(silentSince, signalTimeout, now);
        // a unit that was never heard cannot be told apart from a moving one, so it is only ever "silent"
        boolean stalled = heard && passed(stillSince, stallTimeout, now);

        if (!silent && !stalled) {
            if (a.contactLostAt().isPresent()) {
                assignmentManager.markContactRegained(a.id());
            }
            return false;
        }
        Instant lostAt;
        if (a.contactLostAt().isPresent()) {
            lostAt = a.contactLostAt().get();
        } else {
            lostAt = assignmentManager.markContactLost(a.id()).contactLostAt().orElseThrow();
        }

        boolean markOldEnough = passed(lostAt, failAfter, now);
        boolean goneTooLong = passed(silentSince, signalTimeout.plus(failAfter), now)
                || (heard && passed(stillSince, stallTimeout.plus(failAfter), now));
        boolean main = a.role() == AssignmentRole.PRIMARY;
        // the main crew is only given up when a backup we can still hear is there to take over
        if (heard && markOldEnough && goneTooLong && (!main || hasHealthyBackup(a.caseId()))) {
            recovery.onFailed(a.id());
            return true;
        }
        if (main && passed(lostAt, backupAfter, now)) {
            backup.sendBackupFor(a);
        }
        return false;
    }

    private boolean hasHealthyBackup(String caseId) {
        for (Assignment a : assignments.findActiveByCaseId(caseId)) {
            if (a.role() == AssignmentRole.BACKUP && a.contactLostAt().isEmpty()) {
                return true;
            }
        }
        return false;
    }

    // exactly on the deadline counts as passed
    private boolean passed(Instant since, Duration wait, Instant now) {
        return !since.plus(wait).isAfter(now);
    }

    // the later of a reported time and the time the crew set off, so data from before that is ignored
    private Instant laterOf(Optional<Instant> reported, Instant setOff) {
        if (reported.isPresent() && reported.get().isAfter(setOff)) {
            return reported.get();
        }
        return setOff;
    }
}
