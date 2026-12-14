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
 * number; once the crew is there, the driver's details go.
 *
 * @param caseId          the open case
 * @param status          the case's status
 * @param band            how serious it was judged
 * @param askedForHelp    the patient asked for help from the app (the help button)
 * @param unitType        the main unit sent, or null while one is being found
 * @param unitId          that unit's id (shown where a number plate would be), or null
 * @param tripStatus      where that unit is in its trip, or null
 * @param etaMinutes      minutes until it reaches the patient (on its way) or the hospital (transporting); else null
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
 * @param at              when this was worked out
 */
public record HelpInfo(String caseId, CaseStatus status, RiskBand band, boolean askedForHelp, ResourceType unitType,
                       String unitId,
                       AssignmentStatus tripStatus, Long etaMinutes, String hospitalName, String hospitalPhone,
                       Double hospitalLatitude, Double hospitalLongitude,
                       Double patientLatitude, Double patientLongitude, Double unitLatitude, Double unitLongitude,
                       String driverName, String connectLine, Instant at) {

    /**
     * For someone who may know help is coming but not where: a circle member without the location.
     *
     * @return the same, with every position left out
     */
    HelpInfo withoutPositions() {
        return new HelpInfo(caseId, status, band, askedForHelp, unitType, unitId, tripStatus, etaMinutes, hospitalName,
                hospitalPhone, null, null, null, null, null, null, driverName, connectLine, at);
    }
}
