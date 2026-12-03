package com.medidispatch.service.auth;

/**
 * Someone the system recognises by their phone number.
 *
 * @param phone      the number, normalised to its last 10 digits
 * @param role       what they are
 * @param facilityId the hospital they work for (HOSPITAL only), else null
 * @param unitId     the unit they crew (CREW only), else null
 */
public record Identity(String phone, Role role, String facilityId, String unitId) {
}
