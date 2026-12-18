package com.medidispatch.service.auth;

import com.medidispatch.service.api.TooFastException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Locale;
import java.util.Optional;

/**
 * Signing in: with a phone code, a password or a linked Google account. The endpoints here are the only ones under
 * /api that work without a token.
 *
 * <p>Any number can ask for a code (A1: anyone can make an account). A number nobody knows yet gets a NEWCOMER token,
 * good only for making the account ({@code POST /api/me}). Requests are limited per number and per address
 * ({@link CodeLimiter}).
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final PhoneDirectory directory;
    private final OtpStore codes;
    private final OtpSender sender;
    private final TokenIssuer tokens;
    private final CodeLimiter limiter;
    private final int perPhone;
    private final int perAddress;
    private final Credentials credentials;
    private final GoogleSignIn google;
    private final int triesPerAccount;
    private final int triesPerAddress;
    private final int tokenTriesPerPhone;
    private final int tokenTriesPerAddress;
    private final boolean demoCodeForStaff;

    /**
     * @param directory who a phone belongs to
     * @param codes     the pending login codes
     * @param sender    how a code reaches the phone
     * @param tokens    makes the token
     * @param limiter   counts code requests
     * @param limits    how many codes a number, and an address, may ask for in an hour
     * @param credentials passwords and linked Google accounts
     * @param google    checks Google's ID tokens
     * @param triesPerAccount password tries one account may get in an hour
     * @param triesPerAddress password tries one address may make in an hour
     * @param tokenTriesPerPhone code tries (right or wrong) one number may make in an hour
     * @param tokenTriesPerAddress code tries one address may make in an hour
     * @param demoCodeForStaff true lets the demo code sign in staff phones too (simulator only)
     */
    public AuthController(PhoneDirectory directory, OtpStore codes, OtpSender sender, TokenIssuer tokens,
                          CodeLimiter limiter, CodeLimits limits, Credentials credentials, GoogleSignIn google,
                          @Value("${medidispatch.security.password-tries-per-account-hour}") int triesPerAccount,
                          @Value("${medidispatch.security.password-tries-per-address-hour}") int triesPerAddress,
                          @Value("${medidispatch.security.token-tries-per-phone-hour}") int tokenTriesPerPhone,
                          @Value("${medidispatch.security.token-tries-per-address-hour}") int tokenTriesPerAddress,
                          @Value("${medidispatch.security.demo-code-for-staff}") boolean demoCodeForStaff) {
        this.directory = directory;
        this.codes = codes;
        this.sender = sender;
        this.tokens = tokens;
        this.limiter = limiter;
        this.perPhone = limits.perPhone();
        this.perAddress = limits.perAddress();
        this.credentials = credentials;
        this.google = google;
        this.triesPerAccount = triesPerAccount;
        this.triesPerAddress = triesPerAddress;
        this.tokenTriesPerPhone = tokenTriesPerPhone;
        this.tokenTriesPerAddress = tokenTriesPerAddress;
        this.demoCodeForStaff = demoCodeForStaff;
    }

    /**
     * @param perPhone   codes one number may ask for in an hour
     * @param perAddress codes one address (IP) may ask for in an hour, across numbers
     */
    public record CodeLimits(int perPhone, int perAddress) {}

    /**
     * @param phone the number, in any formatting
     */
    public record CodeRequest(String phone) {}

    /**
     * @param phone    the number the code was sent to
     * @param code     the 6 digits
     * @param remember keep me signed in, or null
     * @param google   a Google ID token to link to this phone once the code is right, or null
     */
    public record TokenRequest(String phone, String code, Boolean remember, String google) {}

    /**
     * @param identifier a username, email or phone
     * @param password   the password
     * @param remember   keep me signed in, or null
     */
    public record PasswordRequest(String identifier, String password, Boolean remember) {}

    /**
     * @param credential the ID token from Google's button
     * @param remember   keep me signed in, or null
     */
    public record GoogleRequest(String credential, Boolean remember) {}

    /** @param googleClientId what the Google button needs, or null when Google sign-in is off */
    public record Config(String googleClientId) {}

    /**
     * {@code POST /api/auth/code {"phone": "..."}}: sends a login code to any 10-digit number. Always 202, the same
     * for a known and an unknown number, a bad number and a refused one, so nobody can use it to find out which
     * numbers have accounts. Nothing is sent when the number or the address has asked too often this hour, or the
     * last code is under 30 seconds old.
     *
     * @param request the phone
     * @param http    the request, for the caller's address
     */
    @PostMapping("/code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void code(@RequestBody CodeRequest request, HttpServletRequest http) {
        String phone = Phones.normalise(request.phone());
        if (phone.length() != 10) {
            return;
        }
        // address first: a flood of numbers from one place must not use up each number's own allowance
        if (!limiter.allow("ip:" + ClientAddress.of(http), perAddress) || !limiter.allow("phone:" + phone, perPhone)) {
            return;
        }
        Optional<String> code = codes.issue(phone);
        if (code.isPresent()) {
            sender.send(phone, code.get());
        }
    }

    /**
     * {@code POST /api/auth/token {"phone": "...", "code": "123456"}}: the token for a right code; 401 for a wrong,
     * used or expired code (the same answer for all of them). A number with no account gets a NEWCOMER token. With
     * {@code google}, that Google account is linked to the phone: both are proved by now.
     *
     * @param request the phone and the code
     * @param http    the request, for the caller's address
     * @return the token, the role, the hospital or unit, and the expiry
     */
    @PostMapping("/token")
    public TokenIssuer.Token token(@RequestBody TokenRequest request, HttpServletRequest http) {
        String phone = Phones.normalise(request.phone());
        // counted before the code is looked at, so guessing is limited whatever the code store says
        if (!limiter.allow("tok-ip:" + ClientAddress.of(http), tokenTriesPerAddress)
                || !limiter.allow("tok-phone:" + phone, tokenTriesPerPhone)) {
            throw new TooFastException("Too many tries. Wait a while and ask for a new code.");
        }
        // checked before the code, so a bad Google token does not use the code up
        String sub = request.google() == null ? null : google.subject(request.google());
        if (phone.length() != 10 || !codes.verify(phone, request.code(), demoCodeAllowedFor(phone))) {
            throw new BadCredentialsException("Wrong or expired code");
        }
        if (sub != null) {
            credentials.link(phone, sub);
        }
        return signedIn(phone, request.remember(), "code");
    }

    /**
     * {@code POST /api/auth/password}: the token for a right username, email or phone and password. 401 with the same
     * words for an unknown account and a wrong password; 429 after too many tries from one address or on one account
     * (a code still works then).
     *
     * @param request who, and the password
     * @param http    the request, for the caller's address
     * @return the token
     */
    @PostMapping("/password")
    public TokenIssuer.Token password(@RequestBody PasswordRequest request, HttpServletRequest http) {
        Optional<String> phone = credentials.phoneFor(request.identifier());
        String account = phone.orElse(String.valueOf(request.identifier()).strip().toLowerCase(Locale.ROOT));
        if (!limiter.allow("pw-ip:" + ClientAddress.of(http), triesPerAddress)
                || !limiter.allow("pw:" + account, triesPerAccount)) {
            throw new TooFastException("Too many tries. Wait an hour, or use a code instead.");
        }
        if (!credentials.matches(phone.orElse(null), request.password())) {
            throw new BadCredentialsException("Wrong sign-in details");
        }
        return signedIn(phone.orElseThrow(), request.remember(), "password");
    }

    /**
     * {@code POST /api/auth/google}: the token for a linked Google account. 401 for a bad ID token; 409 for a good one
     * that is not linked yet, which the person links by signing in once with a phone code.
     *
     * @param request the ID token
     * @return the token
     */
    @PostMapping("/google")
    public TokenIssuer.Token google(@RequestBody GoogleRequest request) {
        String phone = credentials.phoneForGoogle(google.subject(request.credential()))
                .orElseThrow(() -> new IllegalStateException(
                        "This Google account isn't linked yet. Sign in with a phone code once and we'll link it."));
        return signedIn(phone, request.remember(), "google");
    }

    /**
     * {@code GET /api/auth/config}: what the sign-in page needs to know.
     *
     * @return the Google client id, if any
     */
    @GetMapping("/config")
    public Config config() {
        return new Config(google.clientId());
    }

    /** The demo code is for sign-up and patients; staff phones need a real code unless the simulator switch is on. */
    private boolean demoCodeAllowedFor(String phone) {
        if (demoCodeForStaff) {
            return true;
        }
        Role role = directory.find(phone).map(Identity::role).orElse(Role.NEWCOMER);
        return role == Role.NEWCOMER || role == Role.PATIENT;
    }

    private TokenIssuer.Token signedIn(String phone, Boolean remember, String via) {
        return tokens.issue(directory.find(phone).orElse(Identity.newcomer(phone)), Boolean.TRUE.equals(remember), via);
    }
}
