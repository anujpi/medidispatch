package com.medidispatch.core.engine;

import com.medidispatch.core.domain.Assignment;
import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.Case;
import com.medidispatch.core.port.AssignmentRepository;
import com.medidispatch.core.port.CaseRepository;

import java.util.Optional;

/**
 * Sends a second unit ({@link AssignmentRole#BACKUP}) to a case whose main crew has gone silent or stopped, while
 * the first one keeps its trip.
 * <p>
 * Best-effort: only free units are taken, nothing is preempted or queued, and finding nobody is a normal outcome.
 * A case has at most one active backup. {@link TripMonitor} decides when one is needed.
 */
public class BackupDispatcher {
    private final CaseRepository cases;
    private final AssignmentRepository assignments;
    private final Dispatcher dispatcher;

    /**
     * Creates the backup dispatcher.
     *
     * @param cases       where cases are stored
     * @param assignments where trips are stored
     * @param dispatcher  searches for the unit and sends it
     * @throws IllegalArgumentException if any argument is missing
     */
    public BackupDispatcher(CaseRepository cases, AssignmentRepository assignments, Dispatcher dispatcher) {
        if (cases == null || assignments == null || dispatcher == null) {
            throw new IllegalArgumentException("cases, assignments and dispatcher are required");
        }
        this.cases = cases;
        this.assignments = assignments;
        this.dispatcher = dispatcher;
    }

    /**
     * Sends a backup for the case served by {@code primary}, if it has none yet and a suitable unit is free.
     *
     * @param primary the case's main-response trip
     * @return the new BACKUP trip, or empty if one is already active, the case's plan sends no unit, or no
     *         suitable unit is free
     * @throws IllegalArgumentException if {@code primary} is missing or is not a PRIMARY trip
     * @throws IllegalStateException    if the case or its patient is missing
     */
    public Optional<Assignment> sendBackupFor(Assignment primary) {
        if (primary == null) {
            throw new IllegalArgumentException("primary trip is required");
        }
        if (primary.role() != AssignmentRole.PRIMARY) {
            throw new IllegalArgumentException("a backup is only sent for a PRIMARY trip");
        }
        Case c = cases.findById(primary.caseId())
                .orElseThrow(() -> new IllegalStateException("Case " + primary.caseId() + " not found"));
        for (Assignment a : assignments.findActiveByCaseId(c.id())) {
            if (a.role() == AssignmentRole.BACKUP) {
                return Optional.empty();
            }
        }
        return dispatcher.sendBackup(c);
    }
}
