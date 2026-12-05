package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.RiskBand;

import java.time.Instant;

/**
 * The patient's own view of their emergency ({@code GET /api/patients/{id}/help}): whether help is coming, what
 * kind, how far away, and to which hospital. Built for the patient screen; it carries nothing about other patients
 * and no crew phone numbers.
 *
 * @param caseId       the open case
 * @param status       the case's status
 * @param band         how serious it was judged
 * @param unitType     the main unit sent, or null while one is being found
 * @param tripStatus   where that unit is in its trip, or null
 * @param etaMinutes   minutes until it reaches the patient (on its way) or the hospital (transporting); else null
 * @param hospitalName where the patient is being taken, once known
 * @param at           when this was worked out
 */
public record HelpInfo(String caseId, CaseStatus status, RiskBand band, ResourceType unitType,
                       AssignmentStatus tripStatus, Long etaMinutes, String hospitalName, Instant at) {
}
