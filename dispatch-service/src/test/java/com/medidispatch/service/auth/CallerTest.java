package com.medidispatch.service.auth;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

/** Reading the caller from a token, and from a test's mock operator. */
class CallerTest {

    @AfterEach
    void forget() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void readsTheTokensClaims() {
        Jwt jwt = Jwt.withTokenValue("t").header("alg", "HS256").subject("8041001002").claim("role", "HOSPITAL")
                .claim("facilityId", "blr-h-jayanagar").issuedAt(Instant.now()).build();

        assertEquals(new Caller("8041001002", Role.HOSPITAL, "blr-h-jayanagar", null, null), Caller.from(jwt));
    }

    @Test
    void readsAPatientsClaim() {
        Jwt jwt = Jwt.withTokenValue("t").header("alg", "HS256").subject("7000000001").claim("role", "PATIENT")
                .claim("patientId", "p001").issuedAt(Instant.now()).build();

        assertEquals(new Caller("7000000001", Role.PATIENT, null, null, "p001"), Caller.from(jwt));
    }

    @Test
    void aMockOperatorIsAnOperatorAndNobodyIsRefused() {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("ops", "x", "ROLE_OPERATOR"));
        assertTrue(Caller.current().isOperator());

        SecurityContextHolder.clearContext();
        Refused e = assertThrows(Refused.class, () -> Caller.current());
        assertEquals("SIGN_IN", e.reason());
    }
}
