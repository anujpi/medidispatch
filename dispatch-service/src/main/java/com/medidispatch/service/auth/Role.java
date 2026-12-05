package com.medidispatch.service.auth;

/**
 * Who someone is to the system. Written into the login token (or, for a device, found from its key); {@link Access}
 * decides what each may do.
 * <ul>
 *   <li>{@code OPERATOR}: the control room; sees and can do everything, including a crew's steps (as a dispatcher does
 *       by radio).</li>
 *   <li>{@code HOSPITAL}: one hospital's staff, logged in with the hospital's registered phone.</li>
 *   <li>{@code CREW}: one unit's crew, logged in with the driver's phone.</li>
 *   <li>{@code PATIENT}: a patient, logged in with their own phone; sees only themselves.</li>
 *   <li>{@code NEWCOMER}: proved a phone that has no account yet; may only make the account ({@code POST /api/me})
 *       and read the band list. Its token lasts {@link TokenIssuer#NEWCOMER_LIFETIME}.</li>
 *   <li>{@code DEVICE}: a patient's paired wearable, sending {@code Authorization: Device <key>}; may only send that
 *       patient's readings. Never in a token.</li>
 * </ul>
 */
public enum Role {
    OPERATOR, HOSPITAL, CREW, PATIENT, NEWCOMER, DEVICE
}
