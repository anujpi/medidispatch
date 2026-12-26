package com.medidispatch.sim;

import com.medidispatch.core.domain.Consciousness;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.VitalsReading;
import com.medidispatch.sim.WorldSnapshot.UnitState;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Random;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;

import static org.junit.jupiter.api.Assertions.*;

/**
 * One case on the real engine thread, with the units stepped by the test on a clock it controls: the nearest
 * ambulance loses its signal, a backup is sent and takes the case.
 */
class LiveEngineTest {

    private static final Instant START = Instant.parse("2026-01-05T08:00:00Z");
    private static final Location HOME = new Location(12.90, 77.50);

    private final AtomicLong nanos = new AtomicLong();
    private final ScaledClock clock = new ScaledClock(START, 1, () -> nanos.get());

    private static LiveConfig config(double signalLoss) {
        return new LiveConfig(7, 20, 1, 2, 0, 0, 0, 60, 0, 0, signalLoss, Duration.ofMinutes(3), 1);
    }

    private LiveUnit unit(LiveEngine engine, String id, double latitude, double signalLoss) {
        LiveUnit unit = new LiveUnit(new SimulatedUnit(id, ResourceType.AMBULANCE_ALS,
                new Location(latitude, 77.50)), clock, engine, new Random(1), config(signalLoss));
        engine.addUnit(unit);
        return unit;
    }

    @Test
    void aBackupTakesOverFromASilentCrewWhichIsThenRepaired() throws InterruptedException {
        LiveEngine engine = new LiveEngine(clock, config(0));
        engine.addPatient(new LivePatient("p01", HOME, clock, engine, new Random(1), 1000));
        LiveUnit silent = unit(engine, "als-1", 12.93, 1);
        LiveUnit backup = unit(engine, "als-2", 12.95, 0);
        List<LiveUnit> units = List.of(silent, backup);
        engine.publishFirstSnapshot();
        engine.start();
        try {
            engine.reading(new VitalsReading("p01", clock.instant(), 150, 80, 80, 50, 35, 39.5,
                    Consciousness.UNRESPONSIVE));

            stepUntil(units, () -> state(engine, "als-1") == UnitState.OFFLINE);
            SimulationReport report = engine.latestSnapshot().report();
            int served = 0;
            for (SimulationReport.BandStats band : report.byBand().values()) {
                served += band.served();
            }
            assertEquals(1, served);
            assertEquals(0, report.failures(), "stood down, not failed");
            assertEquals(0, report.preemptions());
            assertEquals(0, report.reassignedCases());
            assertTrue(String.join("\n", engine.latestSnapshot().recentEvents()).contains("als-2 sent to p01 as backup"));

            stepUntil(units, () -> state(engine, "als-1") == UnitState.FREE);   // repaired, back in service
            assertEquals(0, engine.errors());
        } finally {
            engine.stop();
        }
    }

    private static UnitState state(LiveEngine engine, String unitId) {
        for (WorldSnapshot.UnitView u : engine.latestSnapshot().units()) {
            if (u.id().equals(unitId)) {
                return u.state();
            }
        }
        throw new AssertionError("no unit " + unitId);
    }

    // five simulated seconds at a time; the short sleep lets the engine thread take its beat
    private void stepUntil(List<LiveUnit> units, BooleanSupplier done) throws InterruptedException {
        for (int i = 0; i < 400; i++) {
            nanos.addAndGet(Duration.ofSeconds(5).toNanos());
            for (LiveUnit u : units) {
                u.run();
            }
            Thread.sleep(LiveEngine.BEAT.toMillis() + 5);
            if (done.getAsBoolean()) {
                return;
            }
        }
        fail("not reached after " + Duration.ofNanos(nanos.get()).toMinutes() + " simulated minutes");
    }
}
