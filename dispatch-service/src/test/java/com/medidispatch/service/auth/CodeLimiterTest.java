package com.medidispatch.service.auth;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.*;

class CodeLimiterTest {

    /** A clock the test moves by hand. */
    static class TestClock extends Clock {
        Instant now = Instant.parse("2026-12-05T10:00:00Z");

        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @Test
    void allowsUpToTheLimitThenRefusesUntilAnHourHasPassed() {
        TestClock clock = new TestClock();
        CodeLimiter limiter = new CodeLimiter(clock);

        assertTrue(limiter.allow("phone:1", 3));
        clock.now = clock.now.plus(Duration.ofMinutes(10));
        assertTrue(limiter.allow("phone:1", 3));
        assertTrue(limiter.allow("phone:1", 3));
        assertFalse(limiter.allow("phone:1", 3));

        clock.now = clock.now.plus(Duration.ofMinutes(50));          // the first ask is an hour old now
        assertTrue(limiter.allow("phone:1", 3));
        assertFalse(limiter.allow("phone:1", 3));
    }

    @Test
    void eachKeyCountsOnItsOwn() {
        CodeLimiter limiter = new CodeLimiter(new TestClock());

        assertTrue(limiter.allow("phone:1", 1));
        assertFalse(limiter.allow("phone:1", 1));
        assertTrue(limiter.allow("phone:2", 1));
    }
}
