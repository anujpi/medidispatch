package com.medidispatch.service.auth;

import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/**
 * Makes the login token: a JWT signed with the service's secret (HS256), saying who the holder is (phone as the
 * subject), their role, their hospital or unit, and when it stops working. Any copy of the service can check it
 * without a database lookup.
 */
// ponytail: no refresh and no revocation: a token works until it expires (one shift). Short lifetime is the
// mitigation; a revocation list or refresh tokens come later (BACKLOG).
public class TokenIssuer {

    /** A newcomer's token only has to last through sign-up. */
    public static final Duration NEWCOMER_LIFETIME = Duration.ofMinutes(30);

    /** How long "keep me signed in" lasts, for patients only. */
    public static final Duration REMEMBERED_LIFETIME = Duration.ofDays(30);

    private final JwtEncoder encoder;
    private final Clock clock;
    private final Duration lifetime;

    /**
     * @param encoder  signs the token
     * @param clock    the time source
     * @param lifetime how long a token works
     */
    public TokenIssuer(JwtEncoder encoder, Clock clock, Duration lifetime) {
        this.encoder = encoder;
        this.clock = clock;
        this.lifetime = lifetime;
    }

    /**
     * @param who the person who just proved their phone
     * @return the token and what it says, for the login answer
     */
    public Token issue(Identity who) {
        return issue(who, false, null);
    }

    /**
     * @param who      the person who just proved who they are
     * @param remember they asked to stay signed in: {@link #REMEMBERED_LIFETIME} for a patient, ignored for staff; a
     *                 newcomer's token carries the wish over to the account they are about to make
     * @param via      how they proved it ("code", "password", "google"), or null
     * @return the token and what it says, for the login answer
     */
    public Token issue(Identity who, boolean remember, String via) {
        Instant now = clock.instant();
        boolean remembered = remember && who.role() == Role.PATIENT;
        Duration life = remembered ? REMEMBERED_LIFETIME : lifetime;
        Instant expires = now.plus(who.role() == Role.NEWCOMER ? NEWCOMER_LIFETIME : life);
        JwtClaimsSet.Builder claims = JwtClaimsSet.builder()
                .issuer("medidispatch")
                .subject(who.phone())
                .issuedAt(now)
                .expiresAt(expires)
                .claim("role", who.role().name());
        if (who.facilityId() != null) {
            claims.claim("facilityId", who.facilityId());
        }
        if (who.unitId() != null) {
            claims.claim("unitId", who.unitId());
        }
        if (who.patientId() != null) {
            claims.claim("patientId", who.patientId());
        }
        if (via != null) {
            claims.claim("via", via);
        }
        if (remember && who.role() == Role.NEWCOMER) {
            claims.claim("remember", true);
        }
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        String token = encoder.encode(JwtEncoderParameters.from(header, claims.build())).getTokenValue();
        return new Token(token, who.role(), who.facilityId(), who.unitId(), who.patientId(), expires,
                remembered);
    }

    /**
     * The login answer.
     *
     * @param token      the JWT, sent back as {@code Authorization: Bearer <token>}
     * @param role       the holder's role
     * @param facilityId their hospital, or null
     * @param unitId     their unit, or null
     * @param expiresAt  when it stops working
     * @param remember   a 30-day sign-in, which the web app keeps after the tab closes
     */
    public record Token(String token, Role role, String facilityId, String unitId, String patientId, Instant expiresAt,
                        boolean remember) {}
}
