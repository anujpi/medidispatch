package com.medidispatch.service;

import com.medidispatch.core.domain.Case;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.PersonDetails;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.domain.Sex;

import java.time.Instant;

/**
 * A read-only snapshot of a case, safe to keep, send as JSON or hand to another thread.
 *
 * @param id        the case id
 * @param patientId the patient the case is about
 * @param status    where the case is in its life cycle
 * @param band      how serious it is
 * @param openedAt  when it was opened
 * @param latitude  where the patient is, so a map can draw the case
 * @param longitude where the patient is
 * @param patientName the patient's name, or {@code null} for an anonymous patient
 * @param age         the patient's age, or {@code null}
 * @param sex         the patient's sex, or {@code null}
 * @param address     the address the patient typed at sign-up, or {@code null}; live snapshot, and one case for
 *                    the control room or the crew on the way
 * @param phone       the patient's number as {@code +91...}, ready for a {@code tel:} link, or {@code null}; same
 *                    places as the address
 * @param askedForHelp  the patient pressed the help button in the app
 * @param urgentMessage the case chat has an urgent message no operator has answered yet; live snapshot only
 *                      ({@code false} everywhere else)
 */
public record CaseInfo(String id, String patientId, CaseStatus status, RiskBand band, Instant openedAt,
                       double latitude, double longitude, String patientName, Integer age, Sex sex,
                       String address, String phone, boolean askedForHelp, boolean urgentMessage) {

    /**
     * Copies the fields out of a live engine case and its patient. Call it while holding the
     * {@link DispatchService} lock.
     *
     * @param c       the engine's case
     * @param patient the case's patient (a Case only stores the patient's id, not where they are)
     * @return the snapshot
     */
    static CaseInfo from(Case c, Patient patient) {
        PersonDetails who = patient.details().orElse(null);
        return new CaseInfo(c.id(), c.patientId(), c.status(), c.band(), c.openedAt(),
                patient.location().latitude(), patient.location().longitude(),
                who == null ? null : who.name(), who == null ? null : who.age(), who == null ? null : who.sex(),
                null, null, c.askedForHelp(), false);
    }

    /**
     * Adds the contact details (and, for the live picture, the chat flag). Every other answer leaves these empty, so
     * a device or hospital that can read a case learns no contact or chat detail from it.
     *
     * @param address       the typed address, or {@code null}
     * @param phone         the number ready for a {@code tel:} link, or {@code null}
     * @param urgentMessage an urgent chat message is waiting for an operator
     * @return a copy with the three filled in
     */
    CaseInfo withContactFields(String address, String phone, boolean urgentMessage) {
        return new CaseInfo(id, patientId, status, band, openedAt, latitude, longitude, patientName, age, sex,
                address, phone, askedForHelp, urgentMessage);
    }
}
