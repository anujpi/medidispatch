package com.medidispatch.service;

import com.medidispatch.core.domain.RiskBand;

import java.time.Instant;
import java.util.List;

/**
 * A patient's NEWS2 for their newest reading, for {@code GET /api/patients/{id}/news2}: what the screens show, worked
 * out by the engine's own scorer so no screen does medical maths.
 *
 * @param score     the total
 * @param band      our band for it (CRITICAL, HIGH, MEDIUM, LOW)
 * @param factors   every measurement that added points, and any that was not measured
 * @param spo2Scale 1, or 2 for a patient whose oxygen target was lowered
 * @param readingAt when the scored reading was taken
 * @param scored    {@code false} for a child (under 16): NEWS2 is an adult score, so score and band mean nothing
 */
public record News2Info(int score, RiskBand band, List<String> factors, int spo2Scale, Instant readingAt,
                        boolean scored) {
}
