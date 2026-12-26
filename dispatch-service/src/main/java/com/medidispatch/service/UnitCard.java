package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.service.persistence.JdbcUnitHistory;

import java.time.Instant;
import java.util.List;

/**
 * Everything the control room's hover card shows about one unit ({@code GET /api/units/{id}/card}): who is on
 * board, the vehicle, where it is going, how to reach it, and how its day has gone. The only phone number in it is
 * the connecting line; personal numbers never leave the service.
 *
 * @param id            the unit
 * @param type          what kind of unit it is
 * @param status        AVAILABLE, ASSIGNED or OFFLINE
 * @param latitude      where it is now
 * @param longitude     where it is now
 * @param lastSeenAt    when it last reported its position, or null if it never has
 * @param baseId        the hospital or clinic it belongs to, or null
 * @param baseName      that facility's name, or null
 * @param vehicleNumber the registration plate, or null
 * @param connectLine   the number to call it on, or null if none is given yet
 * @param staff         the people on board; if nobody is listed, the driver on file (a nurse or doctor is their
 *                      own "driver"), so the card is never empty when a name is known
 * @param equipment     what it carries
 * @param trip          the trip it is on now, or null if it is free
 * @param tripsToday    how many trips it was given since midnight in Bangalore
 * @param lastProblem   its newest trip in the last 30 days that FAILED or TIMED_OUT, or null
 * @param driverPhone   the number the crew signs in with; the controller fills it in for the control room only,
 *                      it is null for everyone else
 */
public record UnitCard(String id, ResourceType type, ResourceStatus status, double latitude, double longitude,
                       Instant lastSeenAt, String baseId, String baseName, String vehicleNumber, String connectLine,
                       List<UnitProfile.StaffMember> staff, List<String> equipment, Trip trip, int tripsToday,
                       JdbcUnitHistory.Problem lastProblem, String driverPhone) {

    /**
     * @param phone the driver's sign-in number
     * @return a copy of this card that carries it
     */
    public UnitCard withDriverPhone(String phone) {
        return new UnitCard(id, type, status, latitude, longitude, lastSeenAt, baseId, baseName, vehicleNumber,
                connectLine, staff, equipment, trip, tripsToday, lastProblem, phone);
    }

    /**
     * The trip the unit is on now.
     *
     * @param tripId       the trip
     * @param role         PRIMARY, SUPPORT for a first responder, or BACKUP for a unit sent beside one out of contact
     * @param status       where it is in the trip
     * @param caseId       the case it serves
     * @param patientName  who it is going to, or null if the patient's name is not on file
     * @param band         how serious that case is
     * @param hospitalName where it is taking the patient, once transporting; else null
     */
    public record Trip(String tripId, AssignmentRole role, AssignmentStatus status, String caseId,
                       String patientName, RiskBand band, String hospitalName) {}
}
