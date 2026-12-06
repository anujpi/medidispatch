package com.medidispatch.core.domain;

import java.time.Instant;

/**
 * One reading a member took themselves with a meter and typed into the app (step 3). It is kept apart from the
 * band's {@link VitalsReading}s and never starts a dispatch on its own: a typo must not send an ambulance. The app
 * tells the member what to do when a value is dangerous.
 * <p>
 * Values are range-checked per kind, so an impossible number never gets stored.
 *
 * @param id        the reading's id; never blank
 * @param patientId whose reading it is; never blank
 * @param kind      what was measured
 * @param value     the number; for blood pressure the upper (systolic) one
 * @param second    the lower (diastolic) blood pressure; null for every other kind
 * @param timing    when a blood sugar was taken; required for blood sugar, null for every other kind
 * @param takenAt   when it was measured
 */
public record SelfReading(String id, String patientId, ReadingKind kind, double value, Double second,
                          MealTiming timing, Instant takenAt) {

    /**
     * Validates the reading.
     *
     * @throws IllegalArgumentException if something required is missing, a value is out of its range, or a
     *                                  second number or a timing is given for a kind that has none
     */
    public SelfReading {
        if (id == null || id.isBlank()) {
            throw new IllegalArgumentException("id is required");
        }
        if (patientId == null || patientId.isBlank()) {
            throw new IllegalArgumentException("patientId is required");
        }
        if (kind == null || takenAt == null) {
            throw new IllegalArgumentException("kind and takenAt are required");
        }
        switch (kind) {
            case BLOOD_SUGAR -> {
                within("Blood sugar", value, 10, 800);
                if (timing == null) {
                    throw new IllegalArgumentException(
                            "Blood sugar needs a timing: fasting, before or after a meal, or any time");
                }
            }
            case BLOOD_PRESSURE -> {
                within("The upper number", value, 30, 300);
                if (second == null) {
                    throw new IllegalArgumentException("Blood pressure needs both numbers");
                }
                within("The lower number", second, 10, 200);
                if (second > value) {
                    throw new IllegalArgumentException("The lower number can't be higher than the upper one");
                }
            }
            case PULSE -> within("Pulse", value, 20, 300);
            case OXYGEN -> within("Oxygen", value, 50, 100);
            case TEMPERATURE -> within("Temperature", value, 25, 45);
        }
        if (kind != ReadingKind.BLOOD_PRESSURE && second != null) {
            throw new IllegalArgumentException("Only blood pressure has a second number");
        }
        if (kind != ReadingKind.BLOOD_SUGAR && timing != null) {
            throw new IllegalArgumentException("Only blood sugar has a timing");
        }
    }

    private static void within(String what, double v, double low, double high) {
        if (Double.isNaN(v) || v < low || v > high) {
            throw new IllegalArgumentException(what + " must be " + clean(low) + " to " + clean(high) + ", got " + clean(v));
        }
    }

    // 120.0 reads as "120" in a message a person sees
    private static String clean(double v) {
        return v == Math.rint(v) && !Double.isInfinite(v) ? String.valueOf((long) v) : String.valueOf(v);
    }
}
