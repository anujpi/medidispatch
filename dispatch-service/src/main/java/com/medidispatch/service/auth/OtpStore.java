package com.medidispatch.service.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The login codes waiting to be typed in: one per phone, 6 random digits, valid for {@link #VALID_FOR}, at most
 * {@link #MAX_TRIES} wrong guesses, and no new code within {@link #RESEND_AFTER} of the last (so nobody can flood a
 * phone with SMS). A code works once.
 * <p>
 * An optional demo code also works for every registered phone; it is off unless configured.
 */
// ponytail: kept in memory, so a restart forgets pending codes (people just ask for a new one) and several service
// copies would not share them. A database table or Redis when the service runs as more than one copy.
public class OtpStore {

    /** How long a code can be used. */
    public static final Duration VALID_FOR = Duration.ofMinutes(5);
    /** How long before the same phone can ask for a new code. */
    public static final Duration RESEND_AFTER = Duration.ofSeconds(30);
    /** Wrong guesses allowed before the code is thrown away. */
    public static final int MAX_TRIES = 5;

    private record Pending(String code, Instant issuedAt, int triesLeft) {}

    private final Map<String, Pending> pending = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final Clock clock;
    private final String demoCode;

    /**
     * @param clock    the time source
     * @param demoCode a code that always works, or null or blank for none
     */
    public OtpStore(Clock clock, String demoCode) {
        this.clock = clock;
        this.demoCode = demoCode == null || demoCode.isBlank() ? null : demoCode;
    }

    /**
     * Makes a new code for the phone, replacing any older one.
     *
     * @param phone the normalised number
     * @return the code to send, or empty if the last one was made less than {@link #RESEND_AFTER} ago
     */
    public Optional<String> issue(String phone) {
        Instant now = clock.instant();
        Pending before = pending.get(phone);
        if (before != null && now.isBefore(before.issuedAt().plus(RESEND_AFTER))) {
            return Optional.empty();
        }
        String code = String.format("%06d", random.nextInt(1_000_000));
        pending.put(phone, new Pending(code, now, MAX_TRIES));
        return Optional.of(code);
    }

    /**
     * Checks a typed code, the demo code allowed. Same as {@link #verify(String, String, boolean)} with true.
     *
     * @param phone the normalised number
     * @param code  what was typed
     * @return true if it is the phone's current code (or the demo code)
     */
    public boolean verify(String phone, String code) {
        return verify(phone, code, true);
    }

    /**
     * Checks a typed code. A right code is used up; a wrong one costs a try, and the last wrong try throws the code
     * away; an expired code is thrown away. The whole check runs inside one {@code compute} on the phone's entry, so
     * parallel guesses cannot each read the same "tries left" and get more than {@link #MAX_TRIES} tries.
     *
     * @param phone     the normalised number
     * @param code      what was typed
     * @param allowDemo false for a phone that must never use the demo code (staff)
     * @return true if it is the phone's current code (or the demo code, if allowed)
     */
    public boolean verify(String phone, String code, boolean allowDemo) {
        if (code == null) {
            return false;
        }
        if (allowDemo && demoCode != null && demoCode.equals(code)) {
            return true;
        }
        boolean[] ok = {false};
        pending.compute(phone, (k, p) -> {
            if (p == null || !clock.instant().isBefore(p.issuedAt().plus(VALID_FOR))) {
                return null;
            }
            // compared in constant time, so the response time leaks nothing about how many digits were right
            if (MessageDigest.isEqual(p.code().getBytes(StandardCharsets.UTF_8), code.getBytes(StandardCharsets.UTF_8))) {
                ok[0] = true;
                return null;
            }
            return p.triesLeft() <= 1 ? null : new Pending(p.code(), p.issuedAt(), p.triesLeft() - 1);
        });
        return ok[0];
    }
}
