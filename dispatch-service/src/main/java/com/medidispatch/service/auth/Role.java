package com.medidispatch.service.auth;

/**
 * Who someone is to the system. Written into the login token; SEC2 decides what each may do.
 * <ul>
 *   <li>{@code OPERATOR}: the control room; sees and can do everything, including a crew's steps (as a dispatcher does
 *       by radio).</li>
 *   <li>{@code HOSPITAL}: one hospital's staff, logged in with the hospital's registered phone.</li>
 *   <li>{@code CREW}: one unit's crew, logged in with the driver's phone.</li>
 * </ul>
 */
public enum Role {
    OPERATOR, HOSPITAL, CREW
}
