package com.medidispatch.service.auth;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Who is making this request, read from their login token (the claims {@link TokenIssuer} wrote), or a paired
 * device ({@link DeviceKeyFilter} puts its Caller in the SecurityContext itself).
 *
 * @param phone      their number (the token's subject)
 * @param role       what they are
 * @param facilityId their hospital (HOSPITAL only), else null
 * @param unitId     their unit (CREW only), else null
 * @param patientId  the patient they are (PATIENT) or belong to (DEVICE), else null
 */
public record Caller(String phone, Role role, String facilityId, String unitId, String patientId) {

    /**
     * @param jwt a checked token
     * @return the person it was issued to
     */
    public static Caller from(Jwt jwt) {
        return new Caller(jwt.getSubject(), Role.valueOf(jwt.getClaimAsString("role")),
                jwt.getClaimAsString("facilityId"), jwt.getClaimAsString("unitId"), jwt.getClaimAsString("patientId"));
    }

    /**
     * The person behind the current request. Spring Security keeps it per request thread in the SecurityContext.
     * Besides a real token, a test's {@code @WithMockUser(roles = "OPERATOR")} counts as an operator.
     *
     * @return the caller
     * @throws Refused if nobody is signed in (cannot happen behind the /api/** rule; a guard)
     */
    public static Caller current() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Jwt jwt) {
            return from(jwt);
        }
        if (auth != null && auth.getPrincipal() instanceof Caller device) {
            return device;
        }
        if (auth != null) {
            for (GrantedAuthority a : auth.getAuthorities()) {
                if ("ROLE_OPERATOR".equals(a.getAuthority())) {
                    return new Caller(auth.getName(), Role.OPERATOR, null, null, null);
                }
            }
        }
        throw new Refused("SIGN_IN", "Sign in to continue.");
    }

    /** @return true for the control room, who may do everything */
    public boolean isOperator() {
        return role == Role.OPERATOR;
    }
}
