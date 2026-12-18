package com.medidispatch.service.auth;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** The service will not start on a secret everybody can read. */
class JwtSecretTest {

    private static final String GOOD = "0123456789abcdef0123456789abcdef0123456789abcdef";

    @Test
    void aMissingShortOrPublicSecretIsRefused() {
        assertThrows(IllegalStateException.class, () -> SecurityConfig.checkSecret("", false));
        assertThrows(IllegalStateException.class, () -> SecurityConfig.checkSecret(null, false));
        assertThrows(IllegalStateException.class, () -> SecurityConfig.checkSecret("short", false));
        assertThrows(IllegalStateException.class, () -> SecurityConfig.checkSecret(SecurityConfig.DEV_SECRET, false));
        assertThrows(IllegalStateException.class,
                () -> SecurityConfig.checkSecret("replace-me-with-the-output-of-openssl-rand-hex-32", false));
    }

    @Test
    void aRandomLongSecretIsAccepted() {
        assertDoesNotThrow(() -> SecurityConfig.checkSecret(GOOD, false));
    }

    @Test
    void theDevSecretNeedsTheExplicitSwitchAndStillMustBeLongEnough() {
        assertDoesNotThrow(() -> SecurityConfig.checkSecret(SecurityConfig.DEV_SECRET, true));
        assertThrows(IllegalStateException.class, () -> SecurityConfig.checkSecret("short", true));
    }
}
