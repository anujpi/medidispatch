package com.medidispatch.service.api;

import com.medidispatch.service.auth.Caller;
import com.medidispatch.service.auth.CodeLimiter;
import com.medidispatch.service.auth.Credentials;
import com.medidispatch.service.auth.Refused;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Duration;

/**
 * The signed-in person's own username, email and password, for members and staff alike. Changing them when a password
 * is already set needs that password, unless they signed in with a phone code in the last {@link #FRESH_CODE} (the
 * forgot-password way); so a borrowed or stolen session cannot quietly take the account over.
 */
// ponytail: changing a password does not end other sessions (tokens are stateless); add a token version per phone
// when that matters.
@RestController
@RequestMapping("/api/me/sign-in")
public class SignInSettingsController {

    /** How long after a code sign-in the old password is not asked for. */
    static final Duration FRESH_CODE = Duration.ofMinutes(15);

    private final Credentials credentials;
    private final CodeLimiter limiter;
    private final Clock clock;
    private final int perAccount;

    /**
     * @param credentials the stored sign-in details
     * @param limiter     counts password guesses
     * @param clock       the shared clock
     * @param perAccount  password tries one account may make in an hour
     */
    public SignInSettingsController(Credentials credentials, CodeLimiter limiter, Clock clock,
                                    @Value("${medidispatch.security.password-tries-per-account-hour}") int perAccount) {
        this.credentials = credentials;
        this.limiter = limiter;
        this.clock = clock;
        this.perAccount = perAccount;
    }

    /**
     * @param phone                the account's number
     * @param username             or null
     * @param email                or null
     * @param hasPassword          whether a password is set
     * @param googleLinked         whether a Google account is linked
     * @param needsCurrentPassword whether a change must include the current password
     */
    public record SignInDetails(String phone, String username, String email, boolean hasPassword,
                                boolean googleLinked, boolean needsCurrentPassword) {}

    /**
     * Body of the change. Null leaves a field as it is; "" removes the username or email.
     *
     * @param username        new username
     * @param email           new email
     * @param password        new password
     * @param currentPassword the password now set, when asked for
     */
    public record SignInChange(String username, String email, String password, String currentPassword) {}

    /**
     * {@code GET /api/me/sign-in}: how the caller can sign in.
     *
     * @param jwt their token
     * @return the details, never the password
     */
    @PreAuthorize("isAuthenticated()")
    @GetMapping
    public SignInDetails details(@AuthenticationPrincipal Jwt jwt) {
        return detailsOf(Caller.current().phone(), jwt);
    }

    /**
     * {@code PUT /api/me/sign-in}: sets the username, email or password. 400 for a bad value, 403 without the current
     * password when it is needed, 409 if the username or email is taken, 429 for too many tries.
     *
     * @param change what to change
     * @param jwt    their token
     * @return the details after the change
     */
    @PreAuthorize("isAuthenticated()")
    @PutMapping
    public SignInDetails change(@RequestBody SignInChange change, @AuthenticationPrincipal Jwt jwt) {
        String phone = Caller.current().phone();
        if (needsCurrentPassword(phone, jwt)) {
            if (!limiter.allow("pw:" + phone, perAccount)) {
                throw new TooFastException("Too many tries. Wait an hour, or sign in again with a code.");
            }
            if (!credentials.matches(phone, change.currentPassword())) {
                throw new Refused("CURRENT_PASSWORD", "The current password isn't right.");
            }
        }
        try {
            credentials.save(phone, change.username(), change.email(), change.password());
        } catch (DuplicateKeyException e) {
            throw new IllegalStateException("That username or email is already taken.");
        }
        return detailsOf(phone, jwt);
    }

    private boolean needsCurrentPassword(String phone, Jwt jwt) {
        if (credentials.of(phone).passwordHash() == null) {
            return false;
        }
        boolean freshCode = jwt != null && "code".equals(jwt.getClaimAsString("via")) && jwt.getIssuedAt() != null
                && jwt.getIssuedAt().isAfter(clock.instant().minus(FRESH_CODE));
        return !freshCode;
    }

    private SignInDetails detailsOf(String phone, Jwt jwt) {
        Credentials.Stored stored = credentials.of(phone);
        return new SignInDetails(phone, stored.username(), stored.email(), stored.passwordHash() != null,
                stored.googleSub() != null, needsCurrentPassword(phone, jwt));
    }
}
