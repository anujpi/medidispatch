package com.medidispatch.service.auth;

import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;

import java.util.List;

/**
 * Checks the ID token that Google's sign-in button hands the web app. The decoder checks Google's signature;
 * {@link #validator} checks who issued it, that it was made for our client id, that it has not expired and that the
 * email is verified. Off when no client id is configured.
 */
// ponytail: no nonce, so a stolen ID token could be replayed until it expires (an hour). Add a server nonce before
// this faces the internet.
public class GoogleSignIn {

    private final String clientId;
    private final JwtDecoder decoder;

    /**
     * @param clientId our Google OAuth client id, or null or blank for off
     * @param decoder  checks signature and claims; unused when off
     */
    public GoogleSignIn(String clientId, JwtDecoder decoder) {
        this.clientId = clientId == null || clientId.isBlank() ? null : clientId;
        this.decoder = decoder;
    }

    /** @return the client id the web app needs, or null when Google sign-in is off */
    public String clientId() {
        return clientId;
    }

    /**
     * @param idToken the token from Google's button
     * @return Google's permanent id for the account ("sub")
     * @throws BadCredentialsException if it is off, or the token is not a good one for us (401)
     */
    public String subject(String idToken) {
        if (clientId == null) {
            throw new BadCredentialsException("Google sign-in is not set up");
        }
        try {
            return decoder.decode(idToken).getSubject();
        } catch (JwtException | IllegalArgumentException e) {
            throw new BadCredentialsException("Google sign-in didn't work. Try again.");
        }
    }

    /**
     * @param clientId our client id, which the token's audience must name
     * @return the claim checks for a Google ID token
     */
    public static OAuth2TokenValidator<Jwt> validator(String clientId) {
        JwtTimestampValidator times = new JwtTimestampValidator();
        return (jwt) -> {
            String issuer = jwt.getClaimAsString("iss");
            List<String> audience = jwt.getAudience();
            boolean ours = ("https://accounts.google.com".equals(issuer) || "accounts.google.com".equals(issuer))
                    && audience != null && audience.contains(clientId)
                    && jwt.getExpiresAt() != null
                    && jwt.getSubject() != null
                    && Boolean.TRUE.equals(jwt.getClaimAsBoolean("email_verified"));
            if (!ours) {
                return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"));
            }
            return times.validate(jwt);
        };
    }
}
