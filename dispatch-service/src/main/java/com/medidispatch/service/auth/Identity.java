package com.medidispatch.service.auth;

/**
 * Someone the system recognises by their phone number.
 *
 * @param phone      the number, normalised to its last 10 digits
 * @param role       what they are
 * @param facilityId the hospital they work for (HOSPITAL only), else null
 * @param unitId     the unit they crew (CREW only), else null
 * @param patientId  who they are (PATIENT only), else null
 */
public record Identity(String phone, Role role, String facilityId, String unitId, String patientId) {

    /** Someone who is not a patient. */
    public Identity(String phone, Role role, String facilityId, String unitId) {
        this(phone, role, facilityId, unitId, null);
    }

    /**
     * @param phone the proved number, last 10 digits
     * @return someone with no account yet
     */
    public static Identity newcomer(String phone) {
        return new Identity(phone, Role.NEWCOMER, null, null, null);
    }
}
