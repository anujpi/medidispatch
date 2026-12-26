package com.medidispatch.service;

/**
 * What a crew is told about the second ambulance sent to their own patient ({@code GET /api/units/{id}/backup}).
 *
 * @param unitId     the second unit
 * @param etaMinutes minutes until it reaches the patient, or null while it is out of contact
 */
public record CrewBackup(String unitId, Long etaMinutes) {
}
