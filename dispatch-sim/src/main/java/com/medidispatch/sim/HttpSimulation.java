package com.medidispatch.sim;

import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.Resource;

import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * A Bangalore city ({@link BangaloreCity}) that lives against the RUNNING dispatch service: the same patients and
 * crews as {@link LiveSimulation}, but every reading, answer, position and arrival goes to the service over HTTP
 * ({@link HttpLink}), and the service does all the deciding and stores everything in its database.
 * <p>
 * Use: {@link #setUp()} (logs in, then registers the city, or carries on with it), then {@link #start()}, later
 * {@link #stop()}. The simulator logs in as an operator (dispatchers may run a crew's steps), with the service's demo
 * code: start both with the same {@code MEDIDISPATCH_DEMO_CODE}.
 */
public final class HttpSimulation {

    private static final int AGENT_THREADS = 4;

    /** The operator phone the simulator logs in with unless {@code MEDIDISPATCH_OPERATOR} says otherwise. */
    static final String DEFAULT_OPERATOR = "+91 98450 12345";

    private final ScaledClock clock;
    private final ServiceClient client;
    private final String operatorPhone;
    private final String loginCode;
    private final HttpLink link;
    private final BangaloreCity.Plan plan;
    private final List<Runnable> agents = new ArrayList<>();
    private final ScheduledExecutorService agentPool;
    private boolean started;

    /**
     * Builds the city. Nothing is sent and nothing moves yet.
     *
     * @param config  the counts, failure chances, seed and speed ({@link LiveConfig#bangalore()} is a good start)
     * @param service where the service runs, for example {@code http://localhost:8080}
     * @throws IllegalArgumentException if an argument is missing
     */
    public HttpSimulation(LiveConfig config, URI service) {
        this(config, service, envOr("MEDIDISPATCH_OPERATOR", DEFAULT_OPERATOR), envOr("MEDIDISPATCH_DEMO_CODE", ""));
    }

    /**
     * Builds the city with explicit login details. Nothing is sent and nothing moves yet.
     *
     * @param config        the counts, failure chances, seed and speed
     * @param service       where the service runs
     * @param operatorPhone an operator's phone number, as the service is configured
     * @param loginCode     the service's demo code
     * @throws IllegalArgumentException if an argument is missing
     */
    public HttpSimulation(LiveConfig config, URI service, String operatorPhone, String loginCode) {
        if (config == null || service == null || operatorPhone == null || loginCode == null) {
            throw new IllegalArgumentException("config, service, operatorPhone and loginCode are required");
        }
        this.operatorPhone = operatorPhone;
        this.loginCode = loginCode;
        clock = new ScaledClock(LiveSimulation.START, config.startSpeed());
        clock.pause();                                        // frozen until start
        client = new ServiceClient(service);
        link = new HttpLink(client, clock);
        plan = BangaloreCity.plan(config);

        Random dice = new Random(config.seed() + 1);          // the plan used the seed itself
        Map<String, LivePatient> patients = new LinkedHashMap<>();
        for (Patient p : plan.patients()) {
            LivePatient patient = new LivePatient(p.id(), p.location(), clock, link, new Random(dice.nextLong()),
                    config.meanHoursBetweenIllnesses(), plan.medical().get(p.id()).profile().usualSpo2());
            patients.put(p.id(), patient);
            agents.add(patient);
        }
        Map<String, LiveUnit> units = new LinkedHashMap<>();
        for (Resource r : plan.units()) {
            // each unit starts at its base, which is also its home to drive back to after a trip
            LiveUnit unit = new LiveUnit(new SimulatedUnit(r.id(), r.type(), r.location(), r.location()), clock,
                    link, new Random(dice.nextLong()), config);
            units.put(r.id(), unit);
            agents.add(unit);
        }
        link.connect(patients, units, plan, new Random(dice.nextLong()));

        AtomicInteger threadNumber = new AtomicInteger();
        agentPool = Executors.newScheduledThreadPool(AGENT_THREADS, (Runnable work) -> {
            Thread t = new Thread(work, "http-agents-" + threadNumber.incrementAndGet());
            t.setDaemon(true);
            return t;
        });
    }

    /**
     * Logs in, then registers the city's hospitals, clinics, units and patients in the service, or carries on with
     * the same city if an earlier run registered it (the database keeps its history between runs).
     *
     * @return {@code true} if an earlier run's city was carried on with, {@code false} if it was registered now
     * @throws IllegalStateException             if the database holds a different city, or the service refuses
     *                                           something
     * @throws java.io.UncheckedIOException      if the service cannot be reached
     */
    public boolean setUp() {
        logIn();
        return link.setUp(plan);
    }

    // asks for a code (the service needs one asked for, even for the demo code), then trades the code for a token
    private void logIn() {
        client.post("/api/auth/code", Map.of("phone", operatorPhone));
        ServiceClient.Response r = client.post("/api/auth/token", Map.of("phone", operatorPhone, "code", loginCode));
        if (!r.ok()) {
            throw new IllegalStateException("The service refused the login (" + r.status() + "). Start the service and"
                    + " the simulator with the same MEDIDISPATCH_DEMO_CODE, and MEDIDISPATCH_OPERATOR set to one of the"
                    + " service's operator phones (default " + DEFAULT_OPERATOR + ").");
        }
        client.useToken(ServiceClient.text(r.body(), "token"));
    }

    private static String envOr(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }

    /**
     * Lets the city live: simulated time runs, patients fall ill, crews answer and drive.
     *
     * @throws IllegalStateException if already started
     */
    public synchronized void start() {
        if (started) {
            throw new IllegalStateException("the simulation has already been started");
        }
        started = true;
        clock.resume();
        link.start();
        long beat = LiveEngine.BEAT.toMillis();
        Random spread = new Random();
        for (Runnable agent : agents) {
            // a random first delay, so the agents do not all wake up at the same moment
            agentPool.scheduleWithFixedDelay(guarded(agent), spread.nextInt((int) beat), beat, TimeUnit.MILLISECONDS);
        }
    }

    /**
     * Changes how fast the city lives, from now on. What is sent to the service still carries real time.
     *
     * @param speed simulated seconds per real second, 1 to {@link LiveSimulation#MAX_SPEED}
     * @throws IllegalArgumentException if the speed is out of range
     */
    public void setSpeed(int speed) {
        if (speed < 1 || speed > LiveSimulation.MAX_SPEED) {
            throw new IllegalArgumentException("speed must be 1 to " + LiveSimulation.MAX_SPEED + ", got " + speed);
        }
        clock.setSpeed(speed);
    }

    /**
     * Freezes the city's time: nobody falls ill, nothing moves. The SERVICE keeps running in real time, so a crew on a
     * trip that stops reporting is marked "no contact" by it after about 30 s and its trip fails after about 2 minutes,
     * as it would for real.
     */
    public void pause() {
        clock.pause();
    }

    /** Lets the city's time run again. */
    public void resume() {
        clock.resume();
    }

    /** @return simulated seconds per real second */
    public int speed()       { return clock.speed(); }

    /** @return {@code true} while paused */
    public boolean paused()  { return clock.paused(); }

    /** Stops every thread. The simulation cannot be restarted. */
    public synchronized void stop() {
        agentPool.shutdownNow();
        link.stop();
    }

    /**
     * @return one line: simulated time so far, the speed (or PAUSED), readings sent, trips seen, finished and taken to hospital, 409s and
     *         errors
     */
    public String status() {
        Duration simulated = Duration.between(LiveSimulation.START, clock.instant());
        return String.format(
                "sim +%dh%02dm %s | readings %d | trips %d seen, %d finished, %d to hospital | 409s %d | errors %d",
                simulated.toHours(), simulated.toMinutesPart(),
                clock.paused() ? "PAUSED" : "x" + clock.speed(), link.readings(), link.tripsSeen(),
                link.tripsFinished(), link.transported(), link.conflicts(), link.errors());
    }

    /** @return readings the service accepted */
    public long readingsSent()  { return link.readings(); }

    /** @return trips the crews completed */
    public long tripsFinished() { return link.tripsFinished(); }

    /** @return patients the crews took to hospital and handed over */
    public long transported()   { return link.transported(); }

    /** @return failed requests other than 409s; should stay 0 */
    public long errors()        { return link.errors(); }

    // an agent that throws would be silently cancelled by its executor, so failures are counted instead
    private Runnable guarded(Runnable agent) {
        return () -> {
            try {
                agent.run();
            } catch (RuntimeException e) {
                link.error("agent failed: " + e);
            }
        };
    }
}
