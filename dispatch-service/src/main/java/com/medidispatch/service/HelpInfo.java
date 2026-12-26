package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.RiskBand;

import java.time.Instant;

/**
 * The patient's own view of their emergency ({@code GET /api/patients/{id}/help}): whether help is coming, what
 * kind, how far away, and to which hospital. Built for the patient screen; it carries nothing about other patients.
 * While a unit is on its way to the patient, it also says where the unit is, who drives it (first name) and the
 * unit's connecting line, so the patient can watch it come and call the crew without ever seeing a personal phone
 * number; once the crew is there, the driver's details go. When that crew is out of contact, it says so, and says
 * where a second ambulance sent beside it is.
 *
 * @param caseId          the open case
 * @param status          the case's status
 * @param band            how serious it was judged
 * @param askedForHelp    the patient asked for help from the app (the help button)
 * @param unitType        the main unit sent, or null while one is being found
 * @param unitId          that unit's id (shown where a number plate would be), or null
 * @param tripStatus      where that unit is in its trip, or null
 * @param etaMinutes      minutes until it reaches the patient (on its way) or the hospital (transporting); else null,
 *                        and null while {@code contactLost} is set (minutes from an old position would be a guess)
 * @param hospitalName    where the patient is being taken, once known
 * @param hospitalPhone   that hospital's phone, or null
 * @param hospitalLatitude  where that hospital is (the destination once the patient is picked up), or null
 * @param hospitalLongitude where that hospital is, or null
 * @param patientLatitude where help is going (the patient's position, which the help button may have updated)
 * @param patientLongitude where help is going
 * @param unitLatitude    where the unit is now, or null if none is sent
 * @param unitLongitude   where the unit is now, or null
 * @param driverName      the driver's first name, only while the unit is on its way to the patient
 * @param connectLine     the unit's connecting line (rings the crew through the switchboard), only while the unit is
 *                        on its way to the patient and only if the unit has one
 * @param contactLost     set only while the main unit is on its way to the patient and out of contact; else null
 * @param backup          a second unit on its way beside the main one while that one is also still coming; else null
 * @param at              when this was worked out
 */
public record HelpInfo(String caseId, CaseStatus status, RiskBand band, boolean askedForHelp, ResourceType unitType,
                       String unitId,
                       AssignmentStatus tripStatus, Long etaMinutes, String hospitalName, String hospitalPhone,
                       Double hospitalLatitude, Double hospitalLongitude,
                       Double patientLatitude, Double patientLongitude, Double unitLatitude, Double unitLongitude,
                       String driverName, String connectLine, ContactLost contactLost, Backup backup, Instant at) {

    /** Why the main unit is out of contact. */
    public enum Kind {
        /** No position since the unit was sent. */
        NEVER,
        /** It still reports, but has not moved. */
        STILL,
        /** It was heard, then stopped reporting. */
        SILENT
    }

    /**
     * @param kind     why the main unit is out of contact
     * @param since    when it was last heard (SILENT), or when the trip was marked (NEVER, STILL)
     * @param noneFree no second unit could be sent: the mark is old enough for one and there is none
     */
    public record ContactLost(Kind kind, Instant since, boolean noneFree) {
    }

    /**
     * The second unit.
     *
     * @param unitId        its id
     * @param unitType      what kind of unit it is
     * @param tripStatus    ASSIGNED or EN_ROUTE
     * @param etaMinutes    minutes until it reaches the patient, or null while it is out of contact too
     * @param unitLatitude  where it is, or null if positions are left out
     * @param unitLongitude where it is, or null if positions are left out
     * @param driverName    its driver's first name, or null
     * @param connectLine   its connecting line, or null
     * @param contactLost   it is out of contact too
     */
    public record Backup(String unitId, ResourceType unitType, AssignmentStatus tripStatus, Long etaMinutes,
                         Double unitLatitude, Double unitLongitude, String driverName, String connectLine,
                         boolean contactLost) {
    }

    /**
     * For someone who may know help is coming but not where: a circle member without the location.
     *
     * @return the same, with every position left out
     */
    HelpInfo withoutPositions() {
        Backup second = backup == null ? null : new Backup(backup.unitId(), backup.unitType(), backup.tripStatus(),
                backup.etaMinutes(), null, null, backup.driverName(), backup.connectLine(), backup.contactLost());
        return new HelpInfo(caseId, status, band, askedForHelp, unitType, unitId, tripStatus, etaMinutes, hospitalName,
                hospitalPhone, null, null, null, null, null, null, driverName, connectLine, contactLost, second, at);
    }
}
