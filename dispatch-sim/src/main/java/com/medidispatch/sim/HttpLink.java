package com.medidispatch.sim;

import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.Capability;
import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.Facility;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.PersonDetails;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.domain.VitalsReading;
import com.medidispatch.sim.LiveUnit.TripOrder;
import com.medidispatch.sim.TripWatcher.Change;
import tools.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Stream;

/**
 * The city's link to the RUNNING dispatch service, over HTTP: what {@link LiveEngine} does in memory, done by calling
 * the service's REST API, the way real wearables and crew phones will.
 * <p>
 * <b>Two clocks.</b> The city keeps its own sped-up {@link ScaledClock} for the pace of the world (how fast illnesses
 * develop, ambulances drive, crews work on scene). The service runs on real time, so everything sent to it carries
 * real time: readings are re-stamped with {@code Instant.now()}. The service's own rules (60 s to answer; "no
 * contact" after 30 s of silence or 2 minutes stalled, a backup sent when that mark is 60 s old, and a trip given up
 * no sooner than when it is 10 minutes old) stay in real seconds.
 * <p>
 * <b>Threads.</b>
 * <ul>
 *   <li>one <b>sender</b> thread sends every request IN ORDER (an accept must reach the service before the arrive)
 *       and owns the trip bookkeeping, so that needs no locks;</li>
 *   <li>a <b>timer</b> thread flushes positions once a second and checks for crews whose time on scene is up;</li>
 *   <li>the <b>live-feed</b> thread ({@link LiveFeedReader}) reads the service's live picture and, through a
 *       {@link TripWatcher}, tells crews about new, changed and ended trips.</li>
 * </ul>
 * Agents call the {@link CityLink} methods from their own threads; each call only queues work and returns.
 * <p>
 * <b>Positions are combined.</b> A driving unit reports every 25 ms; only each unit's latest position is kept and
 * sent at most once a second, which is all the service needs to see that it moves (or, for a broken-down unit that
 * keeps reporting the same spot, that it does not).
 * <p>
 * <b>The crews.</b> When the main crew arrives, the patient is NOT treated yet: they stay at their (steady) peak, so
 * the case keeps its urgency and the hospital's pre-alert shows real vitals. When the time on scene is up, an
 * ambulance with a HIGH or CRITICAL patient asks the service to transport ({@link #needsFor} picks what the patient
 * needs), drives to the hospital the service chose and hands over (the patient is treated there); anyone else is
 * treated and done on scene. A unit with a base then drives home.
 * <p>
 * <b>Roads.</b> When a leg starts, the unit asks the service for the way ({@link #route}) and drives it at the
 * route's own pace, so the ambulances on the map follow the streets and arrive when the service expected.
 * <p>
 * Failed requests are counted (409s separately: in a live system "that trip has already ended" is normal) and never
 * stop the city.
 */
final class HttpLink implements CityLink {

    private static final long POSITION_FLUSH_MS = 1_000;
    private static final long ON_SCENE_CHECK_MS = 250;
    private static final int ERRORS_PRINTED = 20;

    private final ServiceClient service;
    private final ScaledClock clock;
    private final TripWatcher watcher = new TripWatcher();
    private final LiveFeedReader feed;
    private final ExecutorService sender;
    private final ScheduledExecutorService timers;
    private final ConcurrentHashMap<String, Location> pendingPositions = new ConcurrentHashMap<>();

    // set once before start; the agents themselves are thread-safe
    private Map<String, LivePatient> patients = Map.of();
    private Map<String, LiveUnit> units = Map.of();
    private Map<String, ResourceType> unitTypes = Map.of();
    private Map<String, Integer> ages = Map.of();
    private Map<String, PersonDetails> people = Map.of();
    private Map<String, MedicalProfiles.Assigned> records = Map.of();
    private Map<String, Location> facilityLocations = Map.of();
    private Random dice = new Random();

    // only ever used on the sender thread
    private final Map<String, Change> trips = new HashMap<>();
    private final Map<String, Instant> onSceneSince = new LinkedHashMap<>();
    private final Set<String> transporting = new HashSet<>();

    private final ConcurrentHashMap<String, String> deviceKeys = new ConcurrentHashMap<>();   // patient -> key
    private final AtomicLong readings = new AtomicLong();
    private final AtomicLong tripsSeen = new AtomicLong();
    private final AtomicLong tripsFinished = new AtomicLong();
    private final AtomicLong transported = new AtomicLong();
    private final AtomicLong conflicts = new AtomicLong();
    private final AtomicLong errors = new AtomicLong();
    private volatile boolean stopping;

    /**
     * @param service the running service
     * @param clock   the city's clock (the pace of the world; not what is sent to the service)
     */
    HttpLink(ServiceClient service, ScaledClock clock) {
        this.service = service;
        this.clock = clock;
        this.feed = new LiveFeedReader(service, (String data) -> onSnapshot(data), () -> error("live feed lost"));
        this.sender = Executors.newSingleThreadExecutor((Runnable work) -> daemon(work, "http-sender"));
        this.timers = Executors.newSingleThreadScheduledExecutor((Runnable work) -> daemon(work, "http-timers"));
    }

    /**
     * Tells the link which agents to hand trip orders and treatments to, and what the crews need to know about the
     * city. Call once, before {@link #start()}.
     *
     * @param patients every patient, by id
     * @param units    every unit, by id
     * @param plan     the city: unit types (who can carry a patient), patients' ages (children need paediatrics),
     *                 and where each hospital is
     * @param dice     the crews' randomness (what a patient needs), from the city's seed
     */
    void connect(Map<String, LivePatient> patients, Map<String, LiveUnit> units, BangaloreCity.Plan plan, Random dice) {
        this.patients = Map.copyOf(patients);
        this.units = Map.copyOf(units);
        Map<String, ResourceType> types = new HashMap<>();
        for (Resource u : plan.units()) {
            types.put(u.id(), u.type());
        }
        Map<String, Integer> years = new HashMap<>();
        Map<String, PersonDetails> who = new HashMap<>();
        for (Patient p : plan.patients()) {
            years.put(p.id(), p.details().orElseThrow().age());
            who.put(p.id(), p.details().orElseThrow());
        }
        this.people = Map.copyOf(who);
        this.records = Map.copyOf(plan.medical());
        Map<String, Location> places = new HashMap<>();
        for (Facility f : plan.facilities()) {
            places.put(f.id(), f.location());
        }
        this.unitTypes = Map.copyOf(types);
        this.ages = Map.copyOf(years);
        this.facilityLocations = Map.copyOf(places);
        this.dice = dice;
    }

    /**
     * Gets the service ready for this city. An empty database gets the whole city registered ({@link #register}).
     * A database that already holds THIS city (every facility of the plan is there, from an earlier run with the
     * same seed) is carried on with ({@link #catchUp}): nothing is registered again, so cases, trips and readings
     * from earlier runs are kept. Either way each patient's wearable is then paired, since a device key is only
     * shown once. Runs on the caller's thread and waits for every answer.
     *
     * @param plan the city
     * @return {@code true} if an earlier run's city was carried on with, {@code false} if it was registered now
     * @throws IllegalStateException if the database holds a different city, or the service refuses something
     */
    boolean setUp(BangaloreCity.Plan plan) {
        ServiceClient.Response existing = service.get("/api/facilities");
        if (!existing.ok() || existing.body() == null) {
            throw new IllegalStateException("GET /api/facilities answered " + existing.status());
        }
        Set<String> there = new HashSet<>();
        for (JsonNode f : existing.body()) {
            there.add(ServiceClient.text(f, "id"));
        }
        boolean carryOn = !there.isEmpty();
        if (carryOn) {
            for (Facility f : plan.facilities()) {
                if (!there.contains(f.id())) {
                    throw new IllegalStateException("The database holds a different city (no " + f.id() + "). To"
                            + " start afresh: docker compose down -v, then docker compose up -d, then restart the"
                            + " service.");
                }
            }
            catchUp(plan);
        } else {
            register(plan);
        }
        // every patient's wearable is paired, and from now on sends its readings with its own key (SEC2b)
        // ponytail: an earlier run's keys stay valid and unused; revoke them (DELETE /api/devices/{id}) if it matters
        for (Patient p : plan.patients()) {
            String path = "/api/patients/" + p.id() + "/devices";
            ServiceClient.Response r = service.post(path, null);
            if (!r.ok()) {
                throw new IllegalStateException("POST " + path + " answered " + r.status()
                        + (r.body() == null ? "" : ": " + ServiceClient.text(r.body(), "detail")));
            }
            deviceKeys.put(p.id(), ServiceClient.text(r.body(), "key"));
        }
        return carryOn;
    }

    /**
     * Carries on with an earlier run's city. What happened while no simulator ran is settled from the live picture:
     * a unit taken off for repair is back in service, and a patient on the way to hospital has been handed over.
     * Every other open trip is picked up from the live feed once the city starts, like a new one; its crew's
     * repeated steps (accept, arrive) are harmless, since the service answers a repeat with the trip unchanged.
     * Units and patients the plan has but the service does not (the config's counts were raised) are registered now.
     */
    private void catchUp(BangaloreCity.Plan plan) {
        JsonNode picture = service.parse(firstPicture());
        Set<String> knownUnits = new HashSet<>();
        for (JsonNode u : picture.path("units")) {
            knownUnits.add(ServiceClient.text(u, "id"));
        }
        for (Resource u : plan.units()) {
            if (!knownUnits.contains(u.id())) {
                registerUnit(plan, u);
            }
        }
        for (Patient p : plan.patients()) {
            if (service.get("/api/patients/" + p.id()).status() == 404) {
                registerPatient(plan, p);
            }
        }
        for (JsonNode u : picture.path("units")) {
            if ("OFFLINE".equals(ServiceClient.text(u, "status"))) {
                call(service.post("/api/units/" + ServiceClient.text(u, "id") + "/back-in-service", null),
                        "back in service");
            }
        }
        for (JsonNode t : picture.path("activeTrips")) {
            if ("TRANSPORTING".equals(ServiceClient.text(t, "status"))) {
                call(service.post("/api/trips/" + ServiceClient.text(t, "id") + "/complete", null), "handover");
            }
        }
    }

    // the live feed's first picture (the service sends one as soon as a screen connects), then hang up
    private String firstPicture() {
        try (Stream<String> lines = service.stream("/api/live")) {
            StringBuilder data = new StringBuilder();
            for (Iterator<String> it = lines.iterator(); it.hasNext(); ) {
                String line = it.next();
                if (line.startsWith("data:")) {
                    data.append(line.substring(5).strip());
                } else if (line.isEmpty() && !data.isEmpty()) {
                    return data.toString();
                }
            }
        }
        throw new IllegalStateException("The live feed closed before sending a picture");
    }

    // an empty database: facilities first (units need their base), then units and their profiles, then patients and
    // their medical records
    private void register(BangaloreCity.Plan plan) {
        for (Facility f : plan.facilities()) {
            created("/api/facilities", facilityBody(f));
        }
        for (Resource u : plan.units()) {
            registerUnit(plan, u);
        }
        for (Patient p : plan.patients()) {
            registerPatient(plan, p);
        }
    }

    // a unit, then its vehicle, staff, equipment and connecting line (the control room's hover card)
    private void registerUnit(BangaloreCity.Plan plan, Resource u) {
        created("/api/units", unitBody(u));
        put("/api/units/" + u.id() + "/profile", plan.profiles().get(u.id()));
    }

    // a patient, then their medical record
    private void registerPatient(BangaloreCity.Plan plan, Patient p) {
        created("/api/patients", patientBody(p));
        put("/api/patients/" + p.id() + "/record", plan.medical().get(p.id()).body());
    }

    // a set-up PUT: a refusal stops the set-up with the service's reason
    private void put(String path, Object body) {
        ServiceClient.Response r = service.put(path, body);
        if (!r.ok()) {
            throw new IllegalStateException("PUT " + path + " answered " + r.status()
                    + (r.body() == null ? "" : ": " + ServiceClient.text(r.body(), "detail")));
        }
    }

    /** Starts listening to the live feed and the timers. */
    void start() {
        feed.start();
        timers.scheduleWithFixedDelay(() -> flushPositions(), POSITION_FLUSH_MS, POSITION_FLUSH_MS,
                TimeUnit.MILLISECONDS);
        timers.scheduleWithFixedDelay(() -> onSender(() -> finishOnScene()), ON_SCENE_CHECK_MS, ON_SCENE_CHECK_MS,
                TimeUnit.MILLISECONDS);
    }

    /** Stops every thread and closes the connections. */
    void stop() {
        stopping = true;                                      // requests cut off from here on are not failures
        feed.stop();
        timers.shutdownNow();
        sender.shutdownNow();
        service.close();
    }

    long readings()      { return readings.get(); }
    long tripsSeen()     { return tripsSeen.get(); }
    long tripsFinished() { return tripsFinished.get(); }
    long transported()   { return transported.get(); }
    long conflicts()     { return conflicts.get(); }
    long errors()        { return errors.get(); }

    /**
     * Counts a failure and prints the first few, so a broken run is visible without flooding the console.
     *
     * @param what what went wrong
     */
    void error(String what) {
        if (stopping) {
            return;                                           // a request interrupted by stop() did not fail
        }
        long n = errors.incrementAndGet();
        if (n <= ERRORS_PRINTED) {
            System.err.println("[http] " + what + (n == ERRORS_PRINTED ? " (further errors are only counted)" : ""));
        }
    }

    // ---------- CityLink: from the agents' threads; each only queues work ----------

    @Override
    public void reading(VitalsReading reading) {
        VitalsReading now = retimed(reading, Instant.now());
        onSender(() -> {
            String key = deviceKeys.get(now.patientId());
            ServiceClient.Response r = key == null ? service.post("/api/readings", now)
                    : service.postAsDevice("/api/readings", now, key);
            if (call(r, "reading")) {
                readings.incrementAndGet();
            }
        });
    }

    @Override
    public void answered(String assignmentId) {
        onSender(() -> call(service.post("/api/trips/" + assignmentId + "/accept", null), "accept"));
    }

    @Override
    public void position(String unitId, Location where) {
        pendingPositions.put(unitId, where);                  // only the latest one per unit is kept
    }

    @Override
    public void arrived(String assignmentId) {
        onSender(() -> {
            if (transporting.contains(assignmentId)) {
                handOver(assignmentId);                       // the second arrival: at the hospital
                return;
            }
            ServiceClient.Response r = service.post("/api/trips/" + assignmentId + "/arrive", null);
            if (!call(r, "arrive")) {
                return;
            }
            Change trip = trips.get(assignmentId);
            if (trip == null) {
                return;
            }
            // a backup that got there first was made the main crew by this very call: the answer says so, and the
            // live feed would say it too late
            trip = withRole(trip, AssignmentRole.valueOf(ServiceClient.text(r.body(), "role")));
            trips.put(assignmentId, trip);
            if (trip.role() == AssignmentRole.PRIMARY) {
                // not treated yet: the patient stays at their peak until the job is done (here or at hospital)
                onSceneSince.put(assignmentId, clock.instant());
            }
        });
    }

    /**
     * Asks the service for the way by road ({@code GET /api/route}). Runs on the calling agent's thread and waits:
     * it is a read, so it needs no place in the sender's order. A 404 (closures leave no way through) or any failure
     * gives empty, and the unit drives in a straight line; only a failure is counted as an error.
     */
    @Override
    public Optional<Way> route(Location from, Location to, boolean emergency) {
        String path = "/api/route?fromLat=" + from.latitude() + "&fromLon=" + from.longitude()
                + "&toLat=" + to.latitude() + "&toLon=" + to.longitude() + "&emergency=" + emergency;
        try {
            ServiceClient.Response r = service.get(path);
            if (r.status() == 404) {
                return Optional.empty();
            }
            if (!r.ok() || r.body() == null) {
                error("route answered " + r.status());
                return Optional.empty();
            }
            return Optional.of(way(r.body()));
        } catch (RuntimeException e) {
            error("route: " + e.getMessage());
            return Optional.empty();
        }
    }

    /**
     * @param answer the body of {@code GET /api/route}: {@code {"seconds": .., "points": [[lat, lon], ..]}}
     * @return the way
     */
    static Way way(JsonNode answer) {
        List<Location> points = new ArrayList<>();
        for (JsonNode p : answer.path("points")) {
            points.add(new Location(p.get(0).asDouble(), p.get(1).asDouble()));
        }
        return new Way(points, answer.path("seconds").asDouble());
    }

    @Override
    public void backInService(String unitId) {
        onSender(() -> call(service.post("/api/units/" + unitId + "/back-in-service", null), "back in service"));
    }

    // ---------- the live feed: on the live-feed thread ----------

    private void onSnapshot(String data) {
        List<Change> changes;
        try {
            changes = watcher.update(service.parse(data));
        } catch (RuntimeException e) {
            error("unreadable live picture: " + e.getMessage());
            return;
        }
        if (!changes.isEmpty()) {
            onSender(() -> apply(changes));
        }
    }

    // ---------- on the sender thread ----------

    private void apply(List<Change> changes) {
        for (Change c : changes) {
            LiveUnit unit = units.get(c.unitId());
            if (unit == null) {
                continue;                                     // not one of this city's units
            }
            switch (c.kind()) {
                case NEW -> {
                    if (c.target() == null) {
                        error("trip " + c.tripId() + " has no open case in the live picture");
                        continue;
                    }
                    trips.put(c.tripId(), c);
                    tripsSeen.incrementAndGet();
                    unit.order(new TripOrder(TripOrder.Kind.START, c.tripId(), c.target(), c.role(), null));
                }
                case ROLE -> {
                    Change before = trips.get(c.tripId());
                    if (before != null) {
                        trips.put(c.tripId(), withRole(before, c.role()));
                    }
                    unit.order(new TripOrder(TripOrder.Kind.ROLE, c.tripId(), null, c.role(), null));
                }
                case GONE -> {
                    trips.remove(c.tripId());
                    onSceneSince.remove(c.tripId());
                    transporting.remove(c.tripId());
                    AssignmentStatus ended = finalStatus(c.tripId());
                    // a crew stood down while marked "no contact" is taken offline: to the unit that is a failure
                    if (ended == AssignmentStatus.CANCELLED && offline(c.unitId())) {
                        ended = AssignmentStatus.FAILED;
                    }
                    unit.order(new TripOrder(TripOrder.Kind.END, c.tripId(), null, null, ended));
                }
            }
        }
    }

    private static Change withRole(Change trip, AssignmentRole role) {
        return new Change(trip.kind(), trip.tripId(), trip.unitId(), trip.caseId(), trip.patientId(), role,
                trip.target());
    }

    // has the service taken this unit out of service? an unreadable answer counts as no
    private boolean offline(String unitId) {
        ServiceClient.Response r = service.get("/api/units/" + unitId);
        if (!r.ok() || r.body() == null) {
            error("GET /api/units/" + unitId + " answered " + r.status());
            return false;
        }
        return "OFFLINE".equals(ServiceClient.text(r.body(), "status"));
    }

    // how an ended trip ended: TIMED_OUT and FAILED send the unit for repair
    private AssignmentStatus finalStatus(String tripId) {
        ServiceClient.Response r = service.get("/api/trips/" + tripId);
        if (!r.ok() || r.body() == null) {
            error("GET /api/trips/" + tripId + " answered " + r.status());
            return AssignmentStatus.CANCELLED;                // unknown: just free the unit
        }
        return AssignmentStatus.valueOf(ServiceClient.text(r.body(), "status"));
    }

    // crews whose time on scene is up: take a serious patient to hospital, or finish here
    private void finishOnScene() {
        Instant now = clock.instant();
        List<String> due = new ArrayList<>();
        for (Map.Entry<String, Instant> e : onSceneSince.entrySet()) {
            if (!now.isBefore(e.getValue().plus(Simulation.ON_SCENE))) {
                due.add(e.getKey());
            }
        }
        for (String tripId : due) {
            onSceneSince.remove(tripId);
            Change trip = trips.get(tripId);
            if (trip == null || trip.role() != AssignmentRole.PRIMARY) {
                continue;                                     // demoted meanwhile: the new main unit takes over
            }
            RiskBand band = bandNeedingHospital(trip);
            if (!(band != null && startTransport(trip, band))) {
                treat(trip);
                if (call(service.post("/api/trips/" + tripId + "/complete", null), "complete")) {
                    tripsFinished.incrementAndGet();
                }
            }
        }
    }

    // an ambulance with a HIGH or CRITICAL patient takes them in: that band, else null
    private RiskBand bandNeedingHospital(Change trip) {
        ResourceType type = unitTypes.get(trip.unitId());
        if (type == null || !type.canCarryPatient()) {
            return null;
        }
        ServiceClient.Response c = service.get("/api/cases/" + trip.caseId());
        if (!c.ok() || c.body() == null) {
            error("GET /api/cases/" + trip.caseId() + " answered " + c.status());
            return null;
        }
        RiskBand band = RiskBand.valueOf(ServiceClient.text(c.body(), "band"));
        return band == RiskBand.HIGH || band == RiskBand.CRITICAL ? band : null;
    }

    /**
     * Asks the service to transport; it picks the hospital. On success the unit drives there with the patient.
     *
     * @return {@code false} if the service refused (for example, no hospital): the crew finishes on scene instead
     */
    private boolean startTransport(Change trip, RiskBand band) {
        Integer age = ages.get(trip.patientId());
        Map<String, Object> body = new LinkedHashMap<>();
        List<String> needs = new ArrayList<>();
        Set<Capability> needed = needsFor(age == null ? 40 : age, dice);
        for (Capability c : needed) {
            needs.add(c.name());
        }
        body.put("needs", needs);
        ServiceClient.Response r = service.post("/api/trips/" + trip.tripId() + "/transport", body);
        if (!call(r, "transport")) {
            return false;
        }
        Location hospital = facilityLocations.get(ServiceClient.text(r.body(), "hospitalId"));
        if (hospital == null) {
            error("transport of " + trip.tripId() + " went to a hospital this city does not know");
            return false;
        }
        transporting.add(trip.tripId());
        units.get(trip.unitId()).order(new TripOrder(TripOrder.Kind.LEG, trip.tripId(), hospital, trip.role(), null));
        PersonDetails person = people.get(trip.patientId());
        MedicalProfiles.Assigned record = records.get(trip.patientId());
        if (person != null && record != null) {
            // a refused handover does not stop the ride: it is counted like any other failed call
            call(service.put("/api/trips/" + trip.tripId() + "/handover",
                    handoverFor(person, band, needed, record)), "handover");
        }
        return true;
    }

    /**
     * The SBAR handover a simulated crew writes on setting off for hospital, made from what the city knows: who the
     * patient is, how urgent, what they need, and their record (conditions, medicines, allergies). The wording is
     * made up but follows how crews hand over.
     *
     * @param person who the patient is
     * @param band   HIGH or CRITICAL
     * @param needs  what the patient needs at hospital
     * @param record the patient's profile and record body
     * @return the body for {@code PUT /api/trips/{id}/handover}
     */
    static Map<String, Object> handoverFor(PersonDetails person, RiskBand band, Set<Capability> needs,
                                           MedicalProfiles.Assigned record) {
        boolean critical = band == RiskBand.CRITICAL;
        String sex = switch (person.sex()) {
            case FEMALE -> " F";
            case MALE -> " M";
            default -> "";
        };
        List<String> needWords = new ArrayList<>();
        List<String> ready = new ArrayList<>();
        for (Capability c : needs) {
            switch (c) {
                case CARDIAC -> { needWords.add("cardiac"); ready.add("cardiac team and a 12-lead ECG"); }
                case STROKE -> { needWords.add("stroke"); ready.add("stroke team and CT on arrival"); }
                case TRAUMA -> { needWords.add("trauma"); ready.add("trauma bay"); }
                case PAEDIATRIC -> { needWords.add("paediatric"); ready.add("paediatric team"); }
            }
        }
        String situation = person.age() + sex + ", " + (critical ? "critical" : "high risk") + " on NEWS2"
                + (needWords.isEmpty() ? "" : ", needs " + String.join(" and ", needWords) + " care");

        List<String> history = names(record.body().get("conditions"), "name");
        List<String> medicines = names(record.body().get("medicines"), "name");
        List<String> allergies = names(record.body().get("allergies"), "substance");
        String background = (history.isEmpty() ? "No long-term illness" : String.join(", ", history))
                + (medicines.isEmpty() ? "" : ". On " + String.join(", ", medicines))
                + (allergies.isEmpty() ? ". No known allergies" : ". Allergic to " + String.join(", ", allergies));

        String assessment = critical
                ? "Breathing fast, oxygen low, drowsy. Getting worse over the last hour."
                : "Breathing fast, oxygen a little low, alert and talking.";
        String recommendation = ready.isEmpty()
                ? (critical ? "Resus bed on arrival" : "Emergency department bed")
                : "Please have the " + String.join(" and ", ready) + " ready";
        String treatments = record.profile().spo2TargetLowered()
                ? "Oxygen to keep SpO2 88 to 92% (COPD target)"
                : critical ? "Oxygen 4 L, IV line, fluids 500 ml" : "Oxygen 2 L";

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("situation", situation);
        body.put("background", background);
        body.put("assessment", assessment);
        body.put("recommendation", recommendation);
        body.put("treatments", treatments);
        return body;
    }

    // one field from each item of a record list (a List of Maps), in order
    private static List<String> names(Object list, String field) {
        List<String> out = new ArrayList<>();
        if (list instanceof List<?> items) {
            for (Object item : items) {
                if (item instanceof Map<?, ?> m && m.get(field) != null) {
                    out.add(String.valueOf(m.get(field)));
                }
            }
        }
        return out;
    }

    // at the hospital: the patient is handed over (and treated there), the trip is done
    private void handOver(String tripId) {
        transporting.remove(tripId);
        Change trip = trips.get(tripId);
        if (trip != null) {
            treat(trip);
        }
        if (call(service.post("/api/trips/" + tripId + "/complete", null), "handover")) {
            tripsFinished.incrementAndGet();
            transported.incrementAndGet();
        }
    }

    private void treat(Change trip) {
        LivePatient patient = patients.get(trip.patientId());
        if (patient != null) {
            patient.treat();
        }
    }

    /**
     * What the crew says a patient needs, a made-up mix that spreads patients over the city's hospitals: a child
     * always needs paediatrics (and trauma care 30% of the time); an adult needs cardiac care 30%, a stroke unit
     * 25%, trauma care 20%, nothing special 25% of the time.
     *
     * @param age  the patient's age
     * @param dice the randomness to use
     * @return the needs
     */
    static Set<Capability> needsFor(int age, Random dice) {
        Set<Capability> needs = EnumSet.noneOf(Capability.class);
        double roll = dice.nextDouble();
        if (age < 18) {
            needs.add(Capability.PAEDIATRIC);
            if (roll < 0.3) {
                needs.add(Capability.TRAUMA);
            }
        } else if (roll < 0.30) {
            needs.add(Capability.CARDIAC);
        } else if (roll < 0.55) {
            needs.add(Capability.STROKE);
        } else if (roll < 0.75) {
            needs.add(Capability.TRAUMA);
        }
        return needs;
    }

    private void flushPositions() {
        for (String unitId : pendingPositions.keySet()) {
            Location where = pendingPositions.remove(unitId);
            if (where != null) {
                onSender(() -> call(service.put("/api/units/" + unitId + "/position", coordinates(where)), "position"));
            }
        }
    }

    // ---------- helpers ----------

    /**
     * @return {@code true} if the service accepted the request; a 409 or another refusal is counted
     */
    private boolean call(ServiceClient.Response r, String what) {
        if (r.ok()) {
            return true;
        }
        if (r.status() == 409) {
            conflicts.incrementAndGet();
        } else {
            error(what + " answered " + r.status() + (r.body() == null ? "" : ": " + ServiceClient.text(r.body(), "detail")));
        }
        return false;
    }

    private void created(String path, Map<String, Object> body) {
        ServiceClient.Response r = service.post(path, body);
        if (!r.ok()) {
            throw new IllegalStateException("POST " + path + " answered " + r.status()
                    + (r.body() == null ? "" : ": " + ServiceClient.text(r.body(), "detail")));
        }
    }

    // queues work for the sender thread; a failure is counted, not thrown; once stopped, work is dropped
    private void onSender(Runnable work) {
        try {
            sender.execute(() -> {
                try {
                    work.run();
                } catch (RuntimeException e) {
                    error(e.getClass().getSimpleName() + ": " + e.getMessage());
                }
            });
        } catch (RejectedExecutionException stopping) {
            // the city is shutting down
        }
    }

    /**
     * The same reading, stamped with the service's kind of time (real time) instead of the city's sped-up time.
     *
     * @param reading the reading as the wearable made it
     * @param now     the real time to stamp it with
     * @return a copy with only the time changed
     */
    static VitalsReading retimed(VitalsReading reading, Instant now) {
        return new VitalsReading(reading.patientId(), now, reading.heartRate(), reading.spo2(), reading.systolicBp(),
                reading.diastolicBp(), reading.respRate(), reading.temperature(), reading.consciousness());
    }

    private static Map<String, Object> coordinates(Location where) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("latitude", where.latitude());
        body.put("longitude", where.longitude());
        return body;
    }

    private static Map<String, Object> contact(Contact c) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", c.name());
        body.put("phone", c.phone());
        return body;
    }

    private static Map<String, Object> facilityBody(Facility f) {
        List<String> capabilities = new ArrayList<>();
        for (Capability c : f.capabilities()) {
            capabilities.add(c.name());
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", f.id());
        body.put("name", f.name());
        body.put("kind", f.kind().name());
        body.put("position", coordinates(f.location()));
        body.put("capabilities", capabilities);
        body.put("accepting", f.accepting());
        body.put("phone", f.phone());
        body.put("childrenOnly", f.childrenOnly());
        return body;
    }

    private static Map<String, Object> unitBody(Resource u) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", u.id());
        body.put("type", u.type().name());
        body.put("position", coordinates(u.location()));
        body.put("baseId", u.baseId().orElseThrow());
        body.put("driver", contact(u.driver().orElseThrow()));
        return body;
    }

    private static Map<String, Object> patientBody(Patient p) {
        PersonDetails who = p.details().orElseThrow();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", p.id());
        body.put("home", coordinates(p.location()));
        body.put("name", who.name());
        body.put("age", who.age());
        body.put("sex", who.sex().name());
        if (p.emergencyContact().isPresent()) {
            body.put("emergencyContact", contact(p.emergencyContact().get()));
        }
        if (p.phone().isPresent()) {
            body.put("phone", p.phone().get());
        }
        return body;
    }

    private static Thread daemon(Runnable work, String name) {
        Thread t = new Thread(work, name);
        t.setDaemon(true);                                    // never keeps the program alive on its own
        return t;
    }
}
