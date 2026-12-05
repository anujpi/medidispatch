package com.medidispatch.service.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Counts login-code requests per key (a phone, or the address asking) over the last hour, so nobody can make the
 * service text a number again and again, or text many numbers from one place. Each SMS costs money and annoys
 * whoever gets it.
 */
// ponytail: in memory, per copy of the service, and never shrinks (old keys keep an empty queue). Fine for one copy
// and a few thousand numbers; a Redis counter when there are several copies.
public class CodeLimiter {

    /** The window the counts cover. */
    public static final Duration WINDOW = Duration.ofHours(1);

    private final Map<String, Deque<Instant>> asked = new ConcurrentHashMap<>();
    private final Clock clock;

    /**
     * @param clock the time source
     */
    public CodeLimiter(Clock clock) {
        this.clock = clock;
    }

    /**
     * Counts one more request for the key, if it is still under its limit.
     *
     * @param key what is counted, for example "phone:9845012345" or "ip:10.0.0.7"
     * @param max how many requests the key may make in {@link #WINDOW}
     * @return true if this request is allowed (and was counted), false if the key has used up its hour
     */
    public boolean allow(String key, int max) {
        Instant now = clock.instant();
        Instant since = now.minus(WINDOW);
        Deque<Instant> times = asked.computeIfAbsent(key, (k) -> new ArrayDeque<>());
        synchronized (times) {
            while (!times.isEmpty() && !times.peekFirst().isAfter(since)) {
                times.pollFirst();
            }
            if (times.size() >= max) {
                return false;
            }
            times.addLast(now);
            return true;
        }
    }
}
