package com.medidispatch.core.scoring;

import com.medidispatch.core.domain.Consciousness;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.PersonDetails;
import com.medidispatch.core.domain.Sex;
import com.medidispatch.core.domain.RiskAssessment;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.domain.VitalsReading;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * NEWS2 against the published chart: every boundary of every table, the band rules, oxygen, missing measurements,
 * and one whole worked example.
 */
class News2ScorerTest {

    private static final Instant NOW = Instant.parse("2026-12-03T10:00:00Z");
    private final News2Scorer scorer = new News2Scorer(Clock.fixed(NOW, ZoneOffset.UTC));
    private static final Patient PATIENT = new Patient("p1", new Location(12.97, 77.59));

    // a reading where every measurement scores 0: breathing 16, SpO2 98, systolic 120, pulse 70, alert, 37.0 °C
    private static VitalsReading normal() {
        return new VitalsReading("p1", NOW, 70, 98, 120, 80, 16, 37.0, Consciousness.ALERT);
    }

    private static VitalsReading with(Integer heartRate, Integer spo2, Integer systolic, Integer respRate,
                                      Double temperature, Consciousness consciousness, Boolean onOxygen) {
        return new VitalsReading("p1", NOW, heartRate, spo2, systolic, systolic == null ? null : 50, respRate,
                temperature, consciousness, onOxygen);
    }

    private int score(VitalsReading r) {
        return scorer.assess(r, PATIENT).score();
    }

    /** NEWS2 is an adult score: a 3-year-old's normal breathing 30 and pulse 120 would score 5. Not scored at all. */
    @Test
    void aChildIsNotScored() {
        Patient child = new Patient("p1", new Location(12.97, 77.59), new PersonDetails("Anika", 3, Sex.FEMALE), null);
        RiskAssessment a = scorer.assess(with(120, 98, 120, 30, 37.0, Consciousness.ALERT, null), child);

        assertEquals(0, a.score());
        assertEquals(RiskBand.LOW, a.band());
        assertEquals(List.of(News2Scorer.NOT_FOR_CHILDREN), a.factors());
        Patient sixteen = new Patient("p1", new Location(12.97, 77.59), new PersonDetails("Ravi", 16, Sex.MALE), null);
        assertEquals(5, scorer.assess(with(120, 98, 120, 30, 37.0, Consciousness.ALERT, null), sixteen).score());
    }

    @Test
    void aNormalReadingScoresZeroAndIsLow() {
        RiskAssessment a = scorer.assess(normal(), PATIENT);

        assertEquals(0, a.score());
        assertEquals(RiskBand.LOW, a.band());
        assertEquals(List.of(), a.factors());
        assertEquals("p1", a.patientId());
        assertEquals(NOW, a.computedAt());
    }

    @ParameterizedTest(name = "breathing {0} scores {1}")
    @CsvSource({"8, 3", "9, 1", "11, 1", "12, 0", "20, 0", "21, 2", "24, 2", "25, 3"})
    void breathingRate(int perMinute, int points) {
        assertEquals(points, score(with(70, 98, 120, perMinute, 37.0, Consciousness.ALERT, null)));
    }

    @ParameterizedTest(name = "SpO2 {0} scores {1}")
    @CsvSource({"91, 3", "92, 2", "93, 2", "94, 1", "95, 1", "96, 0"})
    void oxygenSaturationOnScale1(int percent, int points) {
        assertEquals(points, score(with(70, percent, 120, 16, 37.0, Consciousness.ALERT, null)));
    }

    @ParameterizedTest(name = "systolic {0} scores {1}")
    @CsvSource({"90, 3", "91, 2", "100, 2", "101, 1", "110, 1", "111, 0", "219, 0", "220, 3"})
    void systolicBloodPressure(int mmHg, int points) {
        assertEquals(points, score(with(70, 98, mmHg, 16, 37.0, Consciousness.ALERT, null)));
    }

    @ParameterizedTest(name = "pulse {0} scores {1}")
    @CsvSource({"40, 3", "41, 1", "50, 1", "51, 0", "90, 0", "91, 1", "110, 1", "111, 2", "130, 2", "131, 3"})
    void pulse(int perMinute, int points) {
        assertEquals(points, score(with(perMinute, 98, 120, 16, 37.0, Consciousness.ALERT, null)));
    }

    @ParameterizedTest(name = "temperature {0} scores {1}")
    @CsvSource({"35.0, 3", "35.1, 1", "36.0, 1", "36.1, 0", "38.0, 0", "38.1, 1", "39.0, 1", "39.1, 2"})
    void temperature(double celsius, int points) {
        assertEquals(points, score(with(70, 98, 120, 16, celsius, Consciousness.ALERT, null)));
    }

    @ParameterizedTest(name = "{0} scores {1}")
    @CsvSource({"ALERT, 0", "CONFUSED, 3", "VOICE, 3", "PAIN, 3", "UNRESPONSIVE, 3"})
    void consciousness(Consciousness level, int points) {
        assertEquals(points, score(with(70, 98, 120, 16, 37.0, level, null)));
    }

    @Test
    void supplementalOxygenAddsTwoAndNotKnowingMeansRoomAir() {
        RiskAssessment onOxygen = scorer.assess(with(70, 98, 120, 16, 37.0, Consciousness.ALERT, true), PATIENT);

        assertEquals(2, onOxygen.score());
        assertEquals(List.of("On supplemental oxygen (+2)"), onOxygen.factors());
        assertEquals(0, score(with(70, 98, 120, 16, 37.0, Consciousness.ALERT, false)));
        assertEquals(0, score(with(70, 98, 120, 16, 37.0, Consciousness.ALERT, null)));
    }

    // ---- the bands ----

    @Test
    void sevenOrMoreIsCritical() {
        // breathing 25 (+3), SpO2 92 (+2), pulse 111 (+2): 7
        assertEquals(RiskBand.CRITICAL, scorer.assess(with(111, 92, 120, 25, 37.0, Consciousness.ALERT, null), PATIENT).band());
    }

    @Test
    void fiveOrSixIsHigh() {
        // pulse 115 (+2), breathing 22 (+2), SpO2 95 (+1): 5, no single 3
        RiskAssessment a = scorer.assess(with(115, 95, 120, 22, 37.0, Consciousness.ALERT, null), PATIENT);
        assertEquals(5, a.score());
        assertEquals(RiskBand.HIGH, a.band());
    }

    @Test
    void aSingleThreeBelowFiveIsMedium() {
        RiskAssessment a = scorer.assess(with(70, 98, 120, 26, 37.0, Consciousness.ALERT, null), PATIENT);

        assertEquals(3, a.score());
        assertEquals(RiskBand.MEDIUM, a.band());
        assertEquals(List.of("Breathing rate 26: 25 or more (+3)"), a.factors());
    }

    @Test
    void fourWithoutAnyThreeIsStillLow() {
        // pulse 115 (+2), breathing 22 (+2): 4
        assertEquals(RiskBand.LOW, scorer.assess(with(115, 98, 120, 22, 37.0, Consciousness.ALERT, null), PATIENT).band());
    }

    @Test
    void aSingleThreeInsideATotalOfFiveIsHigh() {
        // breathing 26 (+3), pulse 115 (+2): 5
        assertEquals(RiskBand.HIGH, scorer.assess(with(115, 98, 120, 26, 37.0, Consciousness.ALERT, null), PATIENT).band());
    }

    @Test
    void theBandRulesOnTheirOwn() {
        assertEquals(RiskBand.CRITICAL, News2Scorer.bandFor(7, false));
        assertEquals(RiskBand.HIGH, News2Scorer.bandFor(6, true));
        assertEquals(RiskBand.HIGH, News2Scorer.bandFor(5, false));
        assertEquals(RiskBand.MEDIUM, News2Scorer.bandFor(3, true));
        assertEquals(RiskBand.LOW, News2Scorer.bandFor(4, false));
        assertEquals(RiskBand.LOW, News2Scorer.bandFor(0, false));
    }

    // ---- missing measurements ----

    @Test
    void aMissingMeasurementScoresZeroAndIsListed() {
        RiskAssessment a = scorer.assess(with(null, null, null, null, null, Consciousness.ALERT, null), PATIENT);

        assertEquals(0, a.score());
        assertEquals(RiskBand.LOW, a.band());
        assertEquals(List.of("Breathing rate not measured", "SpO2 not measured", "Blood pressure not measured",
                "Heart rate not measured", "Temperature not measured"), a.factors());
    }

    // ---- a whole example ----

    @Test
    void ashaRaoScoresThirteen() {
        // possible sepsis at home: breathing 26, SpO2 92 on room air, BP 92/58, pulse 124, confused, 38.7 °C
        RiskAssessment a = scorer.assess(new VitalsReading("p001", NOW, 124, 92, 92, 58, 26, 38.7,
                Consciousness.CONFUSED), PATIENT);

        assertEquals(13, a.score());
        assertEquals(RiskBand.CRITICAL, a.band());
        assertEquals(List.of(
                "Breathing rate 26: 25 or more (+3)",
                "SpO2 92: 92 to 93 (+2)",
                "Systolic BP 92: 91 to 100 (+2)",
                "Heart rate 124: 111 to 130 (+2)",
                "Consciousness: new confusion (+3)",
                "Temperature 38.7: 38.1 to 39.0 (+1)"), a.factors());
    }

    @Test
    void aMissingClockOrReadingIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> new News2Scorer(null));
        assertThrows(IllegalArgumentException.class, () -> scorer.assess(null, PATIENT));
        assertThrows(IllegalArgumentException.class, () -> scorer.assess(normal(), null));
    }

    // ---- SpO2 scale 2: a clinician lowered the target to 88-92% ----

    private static Patient lowered() {
        Patient p = new Patient("p2", new Location(12.97, 77.59));
        p.setSpo2TargetLowered(true);
        return p;
    }

    @ParameterizedTest(name = "scale 2: SpO2 {0}, on oxygen {1}, scores {2}")
    @CsvSource({
            "83, false, 3", "84, false, 2", "85, false, 2", "86, false, 1", "87, false, 1", "88, false, 0",
            "92, false, 0", "93, false, 0", "99, false, 0",
            "92, true, 0", "93, true, 1", "94, true, 1", "95, true, 2", "96, true, 2", "97, true, 3"})
    void oxygenSaturationOnScale2(int percent, boolean onOxygen, int spo2Points) {
        VitalsReading r = with(70, percent, 120, 16, 37.0, Consciousness.ALERT, onOxygen);

        int oxygenPoints = onOxygen ? 2 : 0;
        assertEquals(spo2Points + oxygenPoints, scorer.assess(r, lowered()).score());
    }

    @Test
    void theSameSaturationIsAnAlarmOnScale1AndNormalOnScale2() {
        VitalsReading usual = with(70, 89, 120, 16, 37.0, Consciousness.ALERT, null);

        RiskAssessment scale1 = scorer.assess(usual, PATIENT);
        RiskAssessment scale2 = scorer.assess(usual, lowered());

        assertEquals(3, scale1.score());
        assertEquals(RiskBand.MEDIUM, scale1.band());
        assertEquals(0, scale2.score());
        assertEquals(RiskBand.LOW, scale2.band());
    }

    @Test
    void aScale2FactorSaysSo() {
        RiskAssessment a = scorer.assess(with(70, 85, 120, 16, 37.0, Consciousness.ALERT, null), lowered());

        assertEquals(List.of("SpO2 85 (scale 2): 84 to 85 (+2)"), a.factors());
    }
}
