package com.medidispatch.core.domain;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SelfReadingTest {

    private static final Instant AT = Instant.parse("2026-12-05T07:30:00Z");

    private static SelfReading reading(ReadingKind kind, double value, Double second, MealTiming timing) {
        return new SelfReading("r-1", "p1", kind, value, second, timing, AT);
    }

    @Test
    void aBloodSugarWithItsTimingIsKept() {
        SelfReading r = reading(ReadingKind.BLOOD_SUGAR, 118, null, MealTiming.FASTING);
        assertEquals(118, r.value());
        assertEquals(MealTiming.FASTING, r.timing());
    }

    @Test
    void aBloodSugarNeedsATiming() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> reading(ReadingKind.BLOOD_SUGAR, 118, null, null));
        assertEquals("Blood sugar needs a timing: fasting, before or after a meal, or any time", e.getMessage());
    }

    @Test
    void bloodPressureNeedsBothNumbersAndTheLowerCannotBeHigher() {
        assertEquals(80.0, reading(ReadingKind.BLOOD_PRESSURE, 120, 80.0, null).second());
        assertThrows(IllegalArgumentException.class, () -> reading(ReadingKind.BLOOD_PRESSURE, 120, null, null));
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> reading(ReadingKind.BLOOD_PRESSURE, 80, 120.0, null));
        assertEquals("The lower number can't be higher than the upper one", e.getMessage());
    }

    @Test
    void eachKindHasItsRange() {
        assertThrows(IllegalArgumentException.class, () -> reading(ReadingKind.BLOOD_SUGAR, 9, null, MealTiming.ANY_TIME));
        assertThrows(IllegalArgumentException.class, () -> reading(ReadingKind.PULSE, 301, null, null));
        assertThrows(IllegalArgumentException.class, () -> reading(ReadingKind.OXYGEN, 101, null, null));
        assertThrows(IllegalArgumentException.class, () -> reading(ReadingKind.TEMPERATURE, 46, null, null));
        assertThrows(IllegalArgumentException.class, () -> reading(ReadingKind.OXYGEN, Double.NaN, null, null));
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> reading(ReadingKind.OXYGEN, 49, null, null));
        assertEquals("Oxygen must be 50 to 100, got 49", e.getMessage());
    }

    @Test
    void onlyBloodPressureHasASecondNumberAndOnlySugarATiming() {
        assertThrows(IllegalArgumentException.class, () -> reading(ReadingKind.PULSE, 72, 60.0, null));
        assertThrows(IllegalArgumentException.class, () -> reading(ReadingKind.PULSE, 72, null, MealTiming.FASTING));
    }

    @Test
    void theIdsKindAndTimeAreRequired() {
        assertThrows(IllegalArgumentException.class,
                () -> new SelfReading(" ", "p1", ReadingKind.PULSE, 72, null, null, AT));
        assertThrows(IllegalArgumentException.class,
                () -> new SelfReading("r-1", "", ReadingKind.PULSE, 72, null, null, AT));
        assertThrows(IllegalArgumentException.class,
                () -> new SelfReading("r-1", "p1", null, 72, null, null, AT));
        assertThrows(IllegalArgumentException.class,
                () -> new SelfReading("r-1", "p1", ReadingKind.PULSE, 72, null, null, null));
    }
}
