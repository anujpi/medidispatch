package com.medidispatch.service.auth;

import com.medidispatch.core.engine.MutableClock;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The login codes: once only, a limited number of guesses, a short life, no flood of new codes, and the demo code
 * only when it is set.
 */
class OtpStoreTest {

    private static final String PHONE = "9845012345";

    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-03T10:00:00Z"));
    private final OtpStore store = new OtpStore(clock, null);

    @Test
    void aCodeIsSixDigitsAndWorksOnce() {
        String code = store.issue(PHONE).orElseThrow();

        assertTrue(code.matches("\\d{6}"), code);
        assertTrue(store.verify(PHONE, code));
        assertFalse(store.verify(PHONE, code));                           // used up
    }

    @Test
    void aCodeIsForItsOwnPhoneOnly() {
        String code = store.issue(PHONE).orElseThrow();

        assertFalse(store.verify("9000000000", code));
        assertTrue(store.verify(PHONE, code));
    }

    @Test
    void fiveWrongGuessesThrowTheCodeAway() {
        String code = store.issue(PHONE).orElseThrow();
        String wrong = code.equals("000000") ? "111111" : "000000";

        for (int i = 0; i < OtpStore.MAX_TRIES; i++) {
            assertFalse(store.verify(PHONE, wrong));
        }
        assertFalse(store.verify(PHONE, code));                           // too late: it is gone
    }

    @Test
    void fourWrongGuessesStillLeaveTheRightOne() {
        String code = store.issue(PHONE).orElseThrow();
        String wrong = code.equals("000000") ? "111111" : "000000";

        for (int i = 0; i < OtpStore.MAX_TRIES - 1; i++) {
            store.verify(PHONE, wrong);
        }
        assertTrue(store.verify(PHONE, code));
    }

    @Test
    void aCodeExpiresAfterFiveMinutes() {
        String code = store.issue(PHONE).orElseThrow();

        clock.advance(OtpStore.VALID_FOR);

        assertFalse(store.verify(PHONE, code));
    }

    @Test
    void noNewCodeWithin30SecondsThenANewOneReplacesTheOld() {
        String first = store.issue(PHONE).orElseThrow();

        assertTrue(store.issue(PHONE).isEmpty());
        clock.advance(OtpStore.RESEND_AFTER);
        String second = store.issue(PHONE).orElseThrow();

        if (!first.equals(second)) {
            assertFalse(store.verify(PHONE, first));                     // the old one no longer works
        }
        assertTrue(store.verify(PHONE, second));
    }

    @Test
    void theDemoCodeWorksOnlyWhenSet() {
        OtpStore demo = new OtpStore(clock, "246810");

        assertTrue(demo.verify(PHONE, "246810"));
        assertTrue(demo.verify("9000000000", "246810"));                  // any phone, no code asked for
        assertFalse(store.verify(PHONE, "246810"));                       // the normal store has none
        assertFalse(new OtpStore(clock, " ").verify(PHONE, " "));          // blank means off
    }

    @Test
    void nothingIsAcceptedWithoutACode() {
        store.issue(PHONE);

        assertFalse(store.verify(PHONE, null));
        assertFalse(store.verify("9111111111", "123456"));                // never asked for a code
        clock.advance(Duration.ofSeconds(1));
    }

    @Test
    void parallelGuessesCannotBeatTheTryLimit() throws Exception {
        String code = store.issue(PHONE).orElseThrow();
        String wrong = code.equals("000000") ? "000001" : "000000";
        int threads = 50;
        var pool = java.util.concurrent.Executors.newFixedThreadPool(threads);
        var start = new java.util.concurrent.CountDownLatch(1);
        var results = new java.util.ArrayList<java.util.concurrent.Future<Boolean>>();
        for (int i = 0; i < threads; i++) {
            // half guess wrong, half type the right code: the right ones may only win while tries are left
            String guess = i % 2 == 0 ? wrong : code;
            results.add(pool.submit(() -> {
                start.await();
                return store.verify(PHONE, guess);
            }));
        }
        start.countDown();
        int wins = 0;
        for (var f : results) {
            if (f.get()) {
                wins++;
            }
        }
        pool.shutdown();
        assertTrue(wins <= 1, "a code works once, even in parallel: " + wins);
    }

    @Test
    void parallelWrongGuessesStillThrowTheCodeAway() throws Exception {
        String code = store.issue(PHONE).orElseThrow();
        String wrong = code.equals("000000") ? "000001" : "000000";
        var pool = java.util.concurrent.Executors.newFixedThreadPool(40);
        var start = new java.util.concurrent.CountDownLatch(1);
        var results = new java.util.ArrayList<java.util.concurrent.Future<Boolean>>();
        for (int i = 0; i < 40; i++) {
            results.add(pool.submit(() -> {
                start.await();
                return store.verify(PHONE, wrong);
            }));
        }
        start.countDown();
        for (var f : results) {
            f.get();
        }
        pool.shutdown();
        assertFalse(store.verify(PHONE, code), "after 5 wrong tries the right code is gone too");
    }

    @Test
    void theDemoCodeCanBeRefusedForStaff() {
        OtpStore withDemo = new OtpStore(clock, "246810");

        assertTrue(withDemo.verify(PHONE, "246810", true));
        assertFalse(withDemo.verify(PHONE, "246810", false));
    }
}
