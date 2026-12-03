package com.medidispatch.core.scoring;

import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.RiskAssessment;
import com.medidispatch.core.domain.VitalsReading;

/**
 * Strategy: turns a vitals reading into a risk assessment (score, band and reasons).
 * <p>
 * The rest of the engine only knows this interface, so scorers can be swapped without changing it:
 * {@link News2Scorer} today; trend and patient-baseline scoring can be added later, or several scorers run side
 * by side in the simulator for comparison.
 */
public interface RiskScorer {

    /**
     * Scores one reading for its patient. The patient matters: the same SpO2 can be an alarm for one person and
     * normal for another (NEWS2 scale 2), and later scorers compare with the patient's own usual readings.
     *
     * @param reading the vitals to score
     * @param patient the patient the reading belongs to
     * @return the assessment for that reading's patient
     */
    RiskAssessment assess(VitalsReading reading, Patient patient);
}
