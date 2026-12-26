package com.medidispatch.service;

import com.medidispatch.core.domain.Assignment;
import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.Capability;

import java.time.Instant;
import java.util.Set;

/**
 * A read-only snapshot of a trip: one unit sent to one case. The engine calls this an "assignment"; outside the
 * engine we say "trip" and "unit", the words crews and the control room use.
 *
 * @param id         the trip id
 * @param caseId     the case the unit was sent to
 * @param unitId     the unit that was sent
 * @param role       PRIMARY (the main unit), SUPPORT (an extra one) or BACKUP (sent beside a main unit that is out
 *                   of contact; also what that first unit becomes if the backup gets there first)
 * @param status     where the trip is in its life cycle
 * @param assignedAt when the unit was sent
 * @param hospitalId where the patient is (or was) taken, or {@code null} if there was no transport
 * @param needs      what the crew said the patient needs when transport started; empty before that
 * @param statusSince   when the trip took its current status
 * @param contactLostAt since when the unit has been out of contact ("no contact"), or {@code null} while it is in
 *                      contact. The patient sees it on the help screen, not in the case chat
 */
public record TripInfo(String id, String caseId, String unitId, AssignmentRole role, AssignmentStatus status,
                       Instant assignedAt, String hospitalId, Set<Capability> needs, Instant statusSince,
                       Instant contactLostAt) {

    /**
     * Copies the fields out of a live engine assignment. Call it while holding the {@link DispatchService} lock.
     *
     * @param a the engine's assignment
     * @return the snapshot
     */
    static TripInfo from(Assignment a) {
        return new TripInfo(a.id(), a.caseId(), a.resourceId(), a.role(), a.status(), a.assignedAt(),
                a.hospitalId().orElse(null), a.needs(), a.statusSince(), a.contactLostAt().orElse(null));
    }
}
