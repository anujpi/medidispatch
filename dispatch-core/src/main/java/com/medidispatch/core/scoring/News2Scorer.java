package com.medidispatch.core.scoring;

import com.medidispatch.core.domain.Consciousness;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.RiskAssessment;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.domain.VitalsReading;

import java.time.Clock;
import java.util.ArrayList;
import java.util.List;

/**
 * Scores a reading with NEWS2, the National Early Warning Score 2 of the Royal College of Physicians (London, 2017),
 * the standard used across UK hospitals to spot a patient getting worse.
 * <p>
 * Seven measurements each get 0 to 3 points by how far they are from normal (the tables below copy the published
 * chart); the total, and whether any single measurement scored 3, give the clinical risk, mapped onto our bands:
 * <ul>
 *   <li>total 7 or more (high risk): {@link RiskBand#CRITICAL};</li>
 *   <li>total 5 or 6 (medium risk): {@link RiskBand#HIGH};</li>
 *   <li>a single measurement scoring 3 with a lower total (low-medium risk): {@link RiskBand#MEDIUM};</li>
 *   <li>otherwise (low risk): {@link RiskBand#LOW}.</li>
 * </ul>
 * A measurement that was not taken scores 0 and is listed as "not measured", so a low score is never mistaken for a
 * complete one. SpO2 uses scale 1, or scale 2 for a patient whose clinician lowered the oxygen target to 88 to 92%
 * ({@link Patient#spo2TargetLowered()}): on scale 2 their usual 89% scores 0, and too much oxygen scores too.
 * <p>
 * NEWS2 is for adults: a toddler's normal breathing and heart rates would score 5. A child ({@link Patient#isChild()})
 * is not scored: LOW, 0, with the one factor {@value #NOT_FOR_CHILDREN}, and their readings never open a case.
 * <strong>A demonstration of the method, not a clinical device.</strong>
 */
public class News2Scorer implements RiskScorer {

    // the points for one measurement, and the chart's range that gave them ("25 or more")
    private record Points(int points, String why) {}

    private final Clock clock;

    /** The one factor of a child's assessment. */
    public static final String NOT_FOR_CHILDREN = "NEWS2 is not used under 16";

    /**
     * Creates the scorer.
     *
     * @param clock the source of the assessment time
     * @throws IllegalArgumentException if {@code clock} is missing
     */
    public News2Scorer(Clock clock) {
        if (clock == null) {
            throw new IllegalArgumentException("clock is required");
        }
        this.clock = clock;
    }

    /**
     * {@inheritDoc}
     * <p>
     * The factors list every measurement that added points, as "Breathing rate 26: 25 or more (+3)", plus
     * "On supplemental oxygen (+2)" and one "... not measured" line per missing measurement.
     *
     * @throws IllegalArgumentException if the reading or the patient is missing
     */
    @Override
    public RiskAssessment assess(VitalsReading reading, Patient patient) {
        if (reading == null || patient == null) {
            throw new IllegalArgumentException("reading and patient are required");
        }
        if (patient.isChild()) {
            // ponytail: no score for children at all; a paediatric score (PEWS) has no national standard to copy
            return new RiskAssessment(reading.patientId(), 0, RiskBand.LOW, List.of(NOT_FOR_CHILDREN), clock.instant());
        }
        List<String> factors = new ArrayList<>();
        List<Integer> scored = new ArrayList<>();

        if (reading.respRate() == null) {
            factors.add("Breathing rate not measured");
        } else {
            scored.add(note(factors, "Breathing rate " + reading.respRate(), breathing(reading.respRate())));
        }

        if (reading.spo2() == null) {
            factors.add("SpO2 not measured");
        } else if (patient.spo2TargetLowered()) {
            scored.add(note(factors, "SpO2 " + reading.spo2() + " (scale 2)",
                    spo2Scale2(reading.spo2(), reading.breathingOxygen())));
        } else {
            scored.add(note(factors, "SpO2 " + reading.spo2(), spo2Scale1(reading.spo2())));
        }

        if (reading.breathingOxygen()) {
            factors.add("On supplemental oxygen (+2)");
            scored.add(2);
        }

        if (reading.systolicBp() == null) {
            factors.add("Blood pressure not measured");
        } else {
            scored.add(note(factors, "Systolic BP " + reading.systolicBp(), systolic(reading.systolicBp())));
        }

        if (reading.heartRate() == null) {
            factors.add("Heart rate not measured");
        } else {
            scored.add(note(factors, "Heart rate " + reading.heartRate(), pulse(reading.heartRate())));
        }

        scored.add(note(factors, "Consciousness", consciousness(reading.consciousness())));

        if (reading.temperature() == null) {
            factors.add("Temperature not measured");
        } else {
            scored.add(note(factors, "Temperature " + reading.temperature(), temperature(reading.temperature())));
        }

        int total = 0;
        boolean anyThree = false;
        for (int points : scored) {
            total += points;
            if (points == 3) {
                anyThree = true;
            }
        }
        return new RiskAssessment(reading.patientId(), total, bandFor(total, anyThree), factors, clock.instant());
    }

    /**
     * NEWS2's clinical risk, as our band.
     *
     * @param total    the summed points
     * @param anyThree whether a single measurement scored 3
     * @return CRITICAL for 7 or more, HIGH for 5 or 6, MEDIUM for a single 3 below that, otherwise LOW
     */
    static RiskBand bandFor(int total, boolean anyThree) {
        if (total >= 7) return RiskBand.CRITICAL;
        if (total >= 5) return RiskBand.HIGH;
        if (anyThree) return RiskBand.MEDIUM;
        return RiskBand.LOW;
    }

    // records a measurement that added points, then hands the points back
    private static int note(List<String> factors, String what, Points p) {
        if (p.points() > 0) {
            factors.add(what + ": " + p.why() + " (+" + p.points() + ")");
        }
        return p.points();
    }

    // ---- the chart, one measurement each ----

    private static Points breathing(int perMinute) {
        if (perMinute <= 8) return new Points(3, "8 or less");
        if (perMinute <= 11) return new Points(1, "9 to 11");
        if (perMinute <= 20) return new Points(0, "12 to 20");
        if (perMinute <= 24) return new Points(2, "21 to 24");
        return new Points(3, "25 or more");
    }

    private static Points spo2Scale1(int percent) {
        if (percent <= 91) return new Points(3, "91 or less");
        if (percent <= 93) return new Points(2, "92 to 93");
        if (percent <= 95) return new Points(1, "94 to 95");
        return new Points(0, "96 or more");
    }

    // scale 2, for a prescribed 88-92% target: low is scored as on scale 1 but shifted down, and on oxygen a
    // saturation above the target scores as well (too much oxygen harms these patients)
    private static Points spo2Scale2(int percent, boolean onOxygen) {
        if (percent <= 83) return new Points(3, "83 or less");
        if (percent <= 85) return new Points(2, "84 to 85");
        if (percent <= 87) return new Points(1, "86 to 87");
        if (percent <= 92 || !onOxygen) return new Points(0, "88 to 92, or 93 or more on room air");
        if (percent <= 94) return new Points(1, "93 to 94 on oxygen");
        if (percent <= 96) return new Points(2, "95 to 96 on oxygen");
        return new Points(3, "97 or more on oxygen");
    }

    private static Points systolic(int mmHg) {
        if (mmHg <= 90) return new Points(3, "90 or less");
        if (mmHg <= 100) return new Points(2, "91 to 100");
        if (mmHg <= 110) return new Points(1, "101 to 110");
        if (mmHg <= 219) return new Points(0, "111 to 219");
        return new Points(3, "220 or more");
    }

    private static Points pulse(int perMinute) {
        if (perMinute <= 40) return new Points(3, "40 or less");
        if (perMinute <= 50) return new Points(1, "41 to 50");
        if (perMinute <= 90) return new Points(0, "51 to 90");
        if (perMinute <= 110) return new Points(1, "91 to 110");
        if (perMinute <= 130) return new Points(2, "111 to 130");
        return new Points(3, "131 or more");
    }

    // ACVPU: anything but Alert scores 3 (in NEWS2, new confusion counts the same as responding only to voice)
    private static Points consciousness(Consciousness level) {
        if (level == Consciousness.ALERT) return new Points(0, "alert");
        if (level == Consciousness.CONFUSED) return new Points(3, "new confusion");
        if (level == Consciousness.VOICE) return new Points(3, "responds only to voice");
        if (level == Consciousness.PAIN) return new Points(3, "responds only to pain");
        return new Points(3, "unresponsive");
    }

    private static Points temperature(double celsius) {
        if (celsius <= 35.0) return new Points(3, "35.0 or less");
        if (celsius <= 36.0) return new Points(1, "35.1 to 36.0");
        if (celsius <= 38.0) return new Points(0, "36.1 to 38.0");
        if (celsius <= 39.0) return new Points(1, "38.1 to 39.0");
        return new Points(2, "39.1 or more");
    }
}
