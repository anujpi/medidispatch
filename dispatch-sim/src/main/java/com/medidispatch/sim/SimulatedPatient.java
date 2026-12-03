package com.medidispatch.sim;

import com.medidispatch.core.domain.Consciousness;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.VitalsReading;

import java.time.Duration;
import java.time.Instant;

/**
 * A fake monitored patient whose wearable sends vitals.
 * <p>
 * A patient either stays healthy, or starts deteriorating at a set moment: over {@link #RAMP} their vitals move
 * from healthy towards their peak severity, and stay there until help arrives and {@link #treat()} is called.
 * After treatment they are healthy for the rest of the run.
 * <p>
 * Severity runs from 0 (healthy) to 1 (critical). Breathing goes first: it climbs from 14 to 26 breaths a minute by
 * severity {@link #BREATHING_FIRST}, while everything else stays normal; only past {@link #REST_FOLLOWS} do the other
 * vitals start to slide. That order matters for NEWS2: if every vital moved together, the score would jump straight
 * from LOW to HIGH and no patient would ever be MEDIUM (a single measurement scoring 3). The three peaks are tuned so
 * NEWS2 puts the patient in MEDIUM, HIGH or CRITICAL; along the way NEWS2 reads LOW below about 0.31, MEDIUM up to
 * 0.54, HIGH up to 0.59 and CRITICAL from 0.60.
 */
final class SimulatedPatient {

    /** How long it takes to go from healthy to peak severity. */
    static final Duration RAMP = Duration.ofMinutes(10);

    /** Peak severity that ends in the MEDIUM band (fast breathing only). */
    static final double MEDIUM_PEAK = 0.38;
    /** Peak severity that ends in the HIGH band. */
    static final double HIGH_PEAK = 0.57;
    /** Peak severity that ends in the CRITICAL band. */
    static final double CRITICAL_PEAK = 1.0;

    /** The severity by which breathing has reached 26 a minute (NEWS2: +3), with everything else still normal. */
    static final double BREATHING_FIRST = 0.35;
    /** The severity after which the other vitals start to get worse. */
    static final double REST_FOLLOWS = 0.40;

    private final String id;
    private final Location home;
    private final Instant deterioratesAt;          // null: stays healthy
    private final double peakSeverity;
    private final int usualSpo2;
    private boolean treated;

    /**
     * Creates a patient.
     *
     * @param id             patient id, also used in the engine
     * @param home           where the patient is
     * @param deterioratesAt when they start getting worse, or {@code null} if they stay healthy
     * @param peakSeverity   how bad they get, 0 to 1
     */
    SimulatedPatient(String id, Location home, Instant deterioratesAt, double peakSeverity) {
        this(id, home, deterioratesAt, peakSeverity, 98);
    }

    /**
     * Creates a patient whose normal SpO2 is not the usual 98, for example 90 for a patient with chronic lung disease.
     *
     * @param id             patient id, also used in the engine
     * @param home           where the patient is
     * @param deterioratesAt when they start getting worse, or {@code null} if they stay healthy
     * @param peakSeverity   how bad they get, 0 to 1
     * @param usualSpo2      their SpO2 on a normal day; it falls from there towards 84 as they get ill
     */
    SimulatedPatient(String id, Location home, Instant deterioratesAt, double peakSeverity, int usualSpo2) {
        this.id = id;
        this.home = home;
        this.deterioratesAt = deterioratesAt;
        this.peakSeverity = peakSeverity;
        this.usualSpo2 = usualSpo2;
    }

    /**
     * What the patient's wearable reports at this moment.
     *
     * @param now the time of the reading
     * @return a reading whose values match the patient's current severity
     */
    VitalsReading readingAt(Instant now) {
        double s = severityAt(now);
        // breathing: 14 to 26 over the first stretch, then on to 30
        int breathing = s <= BREATHING_FIRST
                ? between(14, 26, s / BREATHING_FIRST)
                : between(26, 30, (s - BREATHING_FIRST) / (1 - BREATHING_FIRST));
        // everything else: normal until REST_FOLLOWS, then all the way to its worst at severity 1
        double rest = Math.max(0, (s - REST_FOLLOWS) / (1 - REST_FOLLOWS));
        return new VitalsReading(id, now,
                between(75, 135, rest),                    // heart rate
                between(usualSpo2, 84, rest),              // SpO2, from the patient's own normal
                between(120, 82, rest),                    // systolic BP
                between(80, 50, rest),                     // diastolic BP
                breathing,                                 // respiratory rate
                Math.round((36.8 + (39.2 - 36.8) * rest) * 10) / 10.0,   // temperature, one decimal
                s >= 0.85 ? Consciousness.CONFUSED : Consciousness.ALERT);
    }

    /**
     * How ill the patient is right now.
     *
     * @param now the moment to look at
     * @return 0 when healthy or treated, rising to the peak severity over {@link #RAMP}
     */
    double severityAt(Instant now) {
        if (treated || deterioratesAt == null || now.isBefore(deterioratesAt)) {
            return 0;
        }
        double progress = (double) Duration.between(deterioratesAt, now).toSeconds() / RAMP.toSeconds();
        return peakSeverity * Math.min(1.0, progress);
    }

    /** Help has arrived: the patient is healthy from now on. */
    void treat() {
        treated = true;
    }

    String id()                 { return id; }
    Location home()             { return home; }
    boolean willDeteriorate()   { return deterioratesAt != null; }

    // a whole number between the healthy and the sick value, matching the severity
    private static int between(int healthy, int sick, double severity) {
        return (int) Math.round(healthy + (sick - healthy) * severity);
    }
}
