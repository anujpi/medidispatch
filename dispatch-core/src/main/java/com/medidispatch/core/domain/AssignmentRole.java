package com.medidispatch.core.domain;

/**
 * Why a unit is on a case.
 * <ul>
 *   <li>{@link #PRIMARY}: the unit the case is waiting for (usually an ambulance). Losing it puts the case
 *       back in the queue.</li>
 *   <li>{@link #SUPPORT}: a first responder (nurse or doctor) sent to start care before the primary arrives.
 *       Best-effort: losing it does not requeue the case, and it stands down when the primary arrives.</li>
 *   <li>{@link #BACKUP}: a second main-response unit sent because the primary's crew has gone silent or stopped.
 *       The first of the two to arrive takes the case. If the primary is lost, the backup becomes the primary.</li>
 * </ul>
 */
public enum AssignmentRole {
    PRIMARY, SUPPORT, BACKUP
}
