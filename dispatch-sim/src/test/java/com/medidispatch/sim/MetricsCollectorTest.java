package com.medidispatch.sim;

import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.event.AssignmentRoleChanged;
import com.medidispatch.core.event.AssignmentStatusChanged;
import com.medidispatch.core.event.CaseStatusChanged;
import com.medidispatch.core.event.UnitAssigned;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

/** How a backup, a takeover and a lost main unit are counted. */
class MetricsCollectorTest {

    private static final Instant AT = Instant.parse("2026-01-05T08:00:00Z");

    private final MetricsCollector metrics = new MetricsCollector();

    // a case with a main unit (trip-1) and a backup (trip-2) on the way
    private void mainAndBackup() {
        metrics.onEvent(new CaseStatusChanged("c1", "p17", CaseStatus.MONITORING, CaseStatus.ALERTED, AT));
        metrics.onEvent(new UnitAssigned("trip-1", "c1", "als-1", AssignmentRole.PRIMARY, AT));
        metrics.onEvent(new UnitAssigned("trip-2", "c1", "als-2", AssignmentRole.BACKUP, AT.plusSeconds(120)));
    }

    private void status(String trip, AssignmentStatus to, int afterSeconds) {
        metrics.onEvent(new AssignmentStatusChanged(trip, "c1", "als", AssignmentStatus.EN_ROUTE, to,
                AT.plusSeconds(afterSeconds)));
    }

    private void role(String trip, AssignmentRole from, AssignmentRole to) {
        metrics.onEvent(new AssignmentRoleChanged(trip, "c1", "als", from, to, AT.plusSeconds(300)));
    }

    @Test
    void aBackupThatArrivesFirstServesTheCaseAndNothingIsCountedAsLost() {
        mainAndBackup();
        role("trip-1", AssignmentRole.PRIMARY, AssignmentRole.BACKUP);
        role("trip-2", AssignmentRole.BACKUP, AssignmentRole.PRIMARY);
        status("trip-2", AssignmentStatus.ARRIVED, 300);
        status("trip-1", AssignmentStatus.CANCELLED, 300);

        SimulationReport report = metrics.report(Duration.ofMinutes(10));

        SimulationReport.BandStats band = report.byBand().get(RiskBand.MEDIUM);
        assertEquals(1, band.served());
        assertEquals(5.0, band.averageResponseMinutes());
        assertEquals(0, report.preemptions());
        assertEquals(0, report.reassignedCases());
        assertEquals(0, report.upgradedResponses());
        assertEquals(0, report.firstRespondersSent());
        assertEquals(0, report.firstRespondersFirst());
    }

    @Test
    void aLostMainUnitReplacedByItsBackupCountsAsReassigned() {
        mainAndBackup();
        status("trip-1", AssignmentStatus.FAILED, 700);
        role("trip-2", AssignmentRole.BACKUP, AssignmentRole.PRIMARY);
        status("trip-2", AssignmentStatus.ARRIVED, 720);

        SimulationReport report = metrics.report(Duration.ofMinutes(15));

        assertEquals(1, report.failures());
        assertEquals(1, report.reassignedCases());
        assertEquals(1, report.byBand().get(RiskBand.MEDIUM).served());
        assertEquals(0, report.upgradedResponses());
        assertEquals(0, report.firstRespondersSent());
    }
}
