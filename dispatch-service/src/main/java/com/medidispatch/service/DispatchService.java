package com.medidispatch.service;

import com.medidispatch.core.domain.Assignment;
import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.Capability;
import com.medidispatch.core.domain.Case;
import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.Facility;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.VitalsReading;
import com.medidispatch.core.engine.ResponseUpgrader;
import com.medidispatch.core.engine.AssignmentManager;
import com.medidispatch.core.engine.CaseManager;
import com.medidispatch.core.engine.DispatchCoordinator;
import com.medidispatch.core.engine.OperatorOverrides;
import com.medidispatch.core.domain.RiskAssessment;
import com.medidispatch.core.scoring.RiskScorer;
import com.medidispatch.service.persistence.JdbcMedicalRecords;
import com.medidispatch.service.persistence.JdbcUnitProfiles;
import com.medidispatch.core.engine.ProcessingResult;
import com.medidispatch.core.engine.StraightLineTravelTime;
import com.medidispatch.core.engine.TimeoutMonitor;
import com.medidispatch.core.engine.TransportCoordinator;
import com.medidispatch.core.engine.TripMonitor;
import com.medidispatch.core.engine.UnitTracker;
import com.medidispatch.core.engine.VitalsProcessor;
import com.medidispatch.core.port.AssignmentRepository;
import com.medidispatch.core.port.CaseRepository;
import com.medidispatch.core.port.FacilityRepository;
import com.medidispatch.core.port.PatientRepository;
import com.medidispatch.core.port.ResourceRepository;
import com.medidispatch.core.port.TravelTime;
import com.medidispatch.core.port.VitalsRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalDouble;
import java.util.Set;

/**
 * The single front door to the dispatch engine. Everything outside the engine (REST controllers, the live feed,
 * the simulator) talks to this class and nothing else.
 *
 * <p>The engine parts are not thread-safe on their own: a web server handles many requests at once on many
 * threads, and the scheduled {@link #tick()} runs on yet another thread. So every public method is
 * {@code synchronized} on this one object, which means only one of them runs at any moment. Reads take the lock
 * too, because a read in the middle of another thread's write could see half-changed state.
 *
 * <p>Every call is also ONE database transaction (all its writes happen, or none do), and the transaction lives
 * INSIDE the lock: lock, BEGIN, work, COMMIT, unlock. {@code @Transactional} on the methods would get this backwards:
 * Spring adds it with a proxy AROUND this object, so the lock would be released before the commit, and the next thread
 * could read rows from before it (a unit that looks free, dispatched twice). {@link TransactionTemplate} opens and
 * commits the transaction right here instead; if the work throws, it rolls back and re-throws. One transaction covers
 * the JDBC and the JPA adapters alike.
 *
 * <p>Methods return small immutable records ({@link CaseInfo}, {@link TripInfo}, {@link UnitInfo}) built while
 * the lock is held, never the engine's own mutable objects. A caller can keep them, send them as JSON or pass
 * them to another thread without ever touching live engine state.
 */
// ponytail: one global lock around every call, so requests never run in parallel. Fine at demo scale on one
// instance. For several instances or more throughput: drop the lock, keep the transactions, and add optimistic
// locking (version columns), proven by a two-thread test that loses an update first.
@Service
public class DispatchService {

    private final PatientRepository patients;
    private final ResourceRepository resources;
    private final CaseRepository cases;
    private final AssignmentRepository assignments;
    private final VitalsProcessor processor;
    private final CaseManager caseManager;
    private final AssignmentManager assignmentManager;
    private final UnitTracker unitTracker;
    private final DispatchCoordinator coordinator;
    private final TimeoutMonitor timeoutMonitor;
    private final TripMonitor tripMonitor;
    private final FacilityRepository facilities;
    private final TransportCoordinator transport;
    private final VitalsRepository vitals;
    private final TravelTime travel;
    private final Clock clock;
    private final TransactionTemplate tx;
    private final OperatorOverrides overrides;
    private final JdbcMedicalRecords records;
    private final RiskScorer scorer;
    private final JdbcUnitProfiles profiles;
    private final ResponseUpgrader upgrader;
    private final JdbcClient jdbc;

    private static final Logger log = LoggerFactory.getLogger(DispatchService.class);

    /** After start-up the timeout and trip monitors judge nothing for this long (crews need time to reconnect). */
    public static final Duration STARTUP_GRACE = Duration.ofSeconds(90);
    /** After a backup is due, the next tick gets this long to send one before the patient hears that none is free. */
    private static final Duration BACKUP_TICK_GRACE = Duration.ofSeconds(10);

    private final Instant startedAt;
    private Duration startupGrace = STARTUP_GRACE;

    /**
     * Spring calls this constructor and passes in the engine parts built by {@link EngineConfig}.
     *
     * @param patients          where patients are stored
     * @param resources         where units are stored
     * @param cases             where cases are stored
     * @param assignments       where trips are stored
     * @param processor         takes in vitals readings and opens or updates cases
     * @param caseManager       moves cases through their life cycle
     * @param assignmentManager moves trips through their life cycle
     * @param unitTracker       records unit positions and puts units back in service
     * @param coordinator       sends units to waiting cases
     * @param timeoutMonitor    finds crews that never acknowledged a trip
     * @param tripMonitor       marks trips whose unit went silent or stopped moving, and fails some of them
     * @param facilities        where hospitals and clinics are stored
     * @param transport         starts the second leg of a trip, scene to hospital
     * @param vitals            the patients' readings (the pre-alert shows the newest)
     * @param travel            travel times, for the pre-alert ETA (by road when the graph is there)
     * @param clock             the engine's clock, used to timestamp snapshots
     * @param tx                runs a piece of work as one database transaction (created by Boot)
     * @param overrides         what a dispatcher can do over the engine's head (cancel, send, out of service)
     * @param records           the patients' medical records (blood group, allergies, conditions, medicines, reports)
     * @param scorer            NEWS2, to show a patient's score on request
     * @param profiles          the units' profiles (the patient's help screen shows the unit's connecting line)
     * @param upgrader          sends a better unit when a request for help makes a case more urgent
     * @param jdbc              for the live picture's addresses, phones and urgent chat messages
     */
    public DispatchService(PatientRepository patients, ResourceRepository resources, CaseRepository cases,
                           AssignmentRepository assignments, VitalsProcessor processor, CaseManager caseManager,
                           AssignmentManager assignmentManager, UnitTracker unitTracker,
                           DispatchCoordinator coordinator, TimeoutMonitor timeoutMonitor, TripMonitor tripMonitor,
                           FacilityRepository facilities, TransportCoordinator transport, VitalsRepository vitals,
                           TravelTime travel, Clock clock, TransactionTemplate tx,
                           OperatorOverrides overrides, JdbcMedicalRecords records, RiskScorer scorer,
                           JdbcUnitProfiles profiles, ResponseUpgrader upgrader, JdbcClient jdbc) {
        this.patients = patients;
        this.resources = resources;
        this.cases = cases;
        this.assignments = assignments;
        this.processor = processor;
        this.caseManager = caseManager;
        this.assignmentManager = assignmentManager;
        this.unitTracker = unitTracker;
        this.coordinator = coordinator;
        this.timeoutMonitor = timeoutMonitor;
        this.tripMonitor = tripMonitor;
        this.facilities = facilities;
        this.transport = transport;
        this.vitals = vitals;
        this.travel = travel;
        this.clock = clock;
        this.tx = tx;
        this.overrides = overrides;
        this.records = records;
        this.scorer = scorer;
        this.profiles = profiles;
        this.upgrader = upgrader;
        this.jdbc = jdbc;
        this.startedAt = clock.instant();
    }

    /**
     * Adds a new patient. Whether their details are required is the API's rule (the request records), so the
     * service itself also accepts an anonymous patient.
     *
     * @param patient the new patient, with their details and emergency contact if known
     * @throws IllegalStateException if a patient with this id already exists
     */
    public synchronized void registerPatient(Patient patient) {
        // executeWithoutResult: a transaction for work that returns nothing.
        tx.executeWithoutResult(status -> {
            // Without this check, save() would silently replace the existing patient.
            if (patients.findById(patient.id()).isPresent()) {
                throw new IllegalStateException("Patient " + patient.id() + " already exists");
            }
            patients.save(patient);
        });
    }

    /**
     * Looks up a patient's full record, including the emergency contact (which the live feed never carries).
     *
     * @param patientId the patient
     * @return the patient, or empty if there is none with that id
     */
    public synchronized Optional<PatientInfo> findPatient(String patientId) {
        return tx.execute(status -> patients.findById(patientId).map(p -> PatientInfo.from(p)));
    }

    /**
     * Finds the patient who signs in with this phone (SEC2b).
     *
     * @param phone the last 10 digits
     * @return the patient, or empty if no patient has this phone
     */
    public synchronized Optional<PatientInfo> findPatientByPhone(String phone) {
        return tx.execute(status -> patients.findByPhone(phone).map(p -> PatientInfo.from(p)));
    }

    /**
     * What the patient's own screen shows: is help coming, what kind, how far away, and to which hospital. Only this
     * patient's case; nothing about other patients and no crew phone numbers (unlike the live feed).
     *
     * @param patientId the patient
     * @return the patient's open case as they should see it, or empty if they have none
     * @throws NotFoundException if there is no such patient
     */
    public synchronized Optional<HelpInfo> helpFor(String patientId) {
        return tx.execute(status -> {
            Patient patient = requirePatient(patientId);
            return cases.findOpenByPatientId(patientId).map(c -> helpInfo(c, patient));
        });
    }

    /**
     * The patient asked for help from the app (the help button, after its 10-second countdown). Opens a HIGH case
     * (any ambulance), or marks their open case as asked for and raises it to HIGH; such a case is never stood down
     * by a calm reading. If only a nurse was on the way, the nurse keeps coming as a first responder and the case
     * is queued again for an ambulance. If the phone sent where the patient is, help goes there instead of home. The unit is sent
     * on the next {@link #tick()}, like any case.
     *
     * <p>Safe to repeat: a second press changes nothing more (one open case per patient).
     *
     * @param patientId the patient
     * @param where     where they are now, from the phone; null to send help to their saved position (home)
     * @return their case as they should see it
     * @throws NotFoundException if there is no such patient
     */
    public synchronized HelpInfo askForHelp(String patientId, Location where) {
        return tx.execute(status -> {
            Patient patient = requirePatient(patientId);
            if (where != null && isFarFromEveryFacility(where)) {
                // one unservable request would otherwise wait in the queue for ever
                throw new IllegalArgumentException("That position is outside the area MediDispatch serves. "
                        + "Please call 108.");
            }
            Optional<Case> open = cases.findOpenByPatientId(patientId);
            RiskBand previousBand = open.isPresent() ? open.get().band() : null;
            // the phone's position is kept on the case; the patient's saved home is never overwritten
            Case c = caseManager.askForHelp(patientId, RiskBand.HIGH, where);
            if (previousBand != null) {
                // the same step a worse band reading takes: a nurse on the way is not enough for HIGH
                upgrader.upgradeIfWorse(c, previousBand);
            }
            log.info("Patient {} asked for help from the app (case {})", patientId, c.id());
            return helpInfo(c, patient);
        });
    }

    /**
     * The patient says they are okay and calls their help off, before the crew reaches them. The case is cancelled
     * as a dispatcher's cancel would be (its unit is freed), with the reason "Cancelled by the patient".
     *
     * @param patientId the patient
     * @throws NotFoundException     if there is no such patient, or they have no open case
     * @throws IllegalStateException if the crew is already with them or taking them to hospital (409)
     */
    public synchronized void cancelMyHelp(String patientId) {
        tx.executeWithoutResult(status -> {
            requirePatient(patientId);
            Case c = cases.findOpenByPatientId(patientId)
                    .orElseThrow(() -> new NotFoundException("You have no open request for help"));
            for (Assignment a : assignments.findActiveByCaseId(c.id())) {
                if (a.status() == AssignmentStatus.ARRIVED || a.status() == AssignmentStatus.TRANSPORTING) {
                    throw new IllegalStateException("The crew is already with you, so help can't be cancelled here");
                }
            }
            overrides.cancelCase(c.id(), "Cancelled by the patient");
            log.info("Patient {} cancelled their help (case {})", patientId, c.id());
        });
    }

    /** A help request from further than this from every facility is refused (nothing could reach it). */
    static final double SERVICE_AREA_KM = 100;

    // true only when facilities exist and every one of them is more than SERVICE_AREA_KM from the position
    private boolean isFarFromEveryFacility(Location where) {
        List<Facility> all = facilities.findAll();
        for (Facility f : all) {
            if (where.distanceKmTo(f.location()) <= SERVICE_AREA_KM) {
                return false;
            }
        }
        return !all.isEmpty();
    }

    // what the patient sees of their case; the driver's name and phone only while the unit is coming to them
    private HelpInfo helpInfo(Case c, Patient patient) {
        Location home = c.whereIs(patient);
        Assignment trip = null;
        Assignment second = null;
        for (Assignment a : assignments.findActiveByCaseId(c.id())) {
            if (a.role() == AssignmentRole.PRIMARY) {
                trip = a;
            } else if (a.role() == AssignmentRole.BACKUP) {
                second = a;
            }
        }
        if (trip == null) {
            return new HelpInfo(c.id(), c.status(), c.band(), c.askedForHelp(), null, null, null, null, null, null, null, null,
                    home.latitude(), home.longitude(), null, null, null, null, null, null, clock.instant());
        }
        Resource unit = resources.findById(trip.resourceId()).orElseThrow();
        Facility hospital = null;
        if (trip.hospitalId().isPresent()) {
            hospital = facilities.findById(trip.hospitalId().get()).orElse(null);
        }
        boolean coming = isComing(trip);
        HelpInfo.ContactLost contactLost = null;
        HelpInfo.Backup backup = null;
        if (coming) {
            contactLost = contactLostOf(trip, unit, second != null);
            if (second != null && isComing(second)) {
                backup = backupOf(second, home);
            }
        }
        // on the way to the patient: minutes to them; once transporting: minutes to the hospital
        Long eta = null;
        if (coming) {
            eta = contactLost == null ? etaMinutes(unit.location(), home) : null;
        } else if (trip.status() == AssignmentStatus.TRANSPORTING && hospital != null) {
            eta = etaMinutes(unit.location(), hospital.location());
        }
        String driverName = null;
        String connectLine = null;
        if (coming) {
            driverName = firstNameOfDriver(unit);
            connectLine = connectLineOf(unit);
        }
        return new HelpInfo(c.id(), c.status(), c.band(), c.askedForHelp(), unit.type(), unit.id(), trip.status(), eta,
                hospital == null ? null : hospital.name(), hospital == null ? null : hospital.phone(),
                hospital == null ? null : hospital.location().latitude(),
                hospital == null ? null : hospital.location().longitude(),
                home.latitude(), home.longitude(), unit.location().latitude(), unit.location().longitude(),
                driverName, connectLine, contactLost, backup, clock.instant());
    }

    private static boolean isComing(Assignment trip) {
        return trip.status() == AssignmentStatus.ASSIGNED || trip.status() == AssignmentStatus.EN_ROUTE;
    }

    // null while the unit is in contact
    private HelpInfo.ContactLost contactLostOf(Assignment trip, Resource unit, boolean hasBackup) {
        if (trip.contactLostAt().isEmpty()) {
            return null;
        }
        Instant lostAt = trip.contactLostAt().get();
        Instant now = clock.instant();
        boolean noneFree = !hasBackup
                && !lostAt.plus(EngineConfig.BACKUP_AFTER).plus(BACKUP_TICK_GRACE).isAfter(now);
        Instant lastSeen = unit.lastSeenAt().orElse(null);
        if (lastSeen == null || !lastSeen.isAfter(trip.assignedAt())) {
            return new HelpInfo.ContactLost(HelpInfo.Kind.NEVER, lostAt, noneFree);
        }
        if (lastSeen.plus(EngineConfig.SIGNAL_TIMEOUT).isAfter(now)) {
            Instant lastMoved = unit.lastMovedAt().orElse(lostAt);
            if (lastMoved.plus(EngineConfig.STALL_TIMEOUT).isAfter(now)) {
                return null;                                  // heard and moving again: the next tick lifts the mark
            }
            return new HelpInfo.ContactLost(HelpInfo.Kind.STILL, lostAt, noneFree);
        }
        return new HelpInfo.ContactLost(HelpInfo.Kind.SILENT, lastSeen, noneFree);
    }

    private HelpInfo.Backup backupOf(Assignment trip, Location home) {
        Resource unit = resources.findById(trip.resourceId()).orElseThrow();
        boolean lost = trip.contactLostAt().isPresent();
        return new HelpInfo.Backup(unit.id(), unit.type(), trip.status(),
                lost ? null : etaMinutes(unit.location(), home),
                unit.location().latitude(), unit.location().longitude(),
                firstNameOfDriver(unit), connectLineOf(unit), lost);
    }

    private static String firstNameOfDriver(Resource unit) {
        if (unit.driver().isEmpty()) {
            return null;
        }
        return unit.driver().get().name().strip().split("\\s+")[0];
    }

    // the unit's connecting line, never the driver's own phone
    private String connectLineOf(Resource unit) {
        Optional<UnitProfile> profile = profiles.find(unit.id());
        return profile.isPresent() ? profile.get().connectLine() : null;
    }

    /**
     * Adds a new unit (ambulance, nurse, doctor and so on). It starts out AVAILABLE.
     *
     * @param id    the unit id, unique
     * @param type  what kind of unit it is
     * @param where  where the unit is now
     * @param baseId the hospital or clinic the unit belongs to; {@code null} for none
     * @param driver who drives the unit and how to reach them; {@code null} if not on file
     * @return the new unit
     * @throws IllegalStateException    if a unit with this id already exists
     * @throws IllegalArgumentException if the base does not exist (a wrong value in the request, so 400, not 404)
     */
    public synchronized UnitInfo registerUnit(String id, ResourceType type, Location where, String baseId,
                                              Contact driver) {
        // execute: a transaction whose result (the lambda's return value) is handed back after the commit.
        return tx.execute(status -> {
            if (resources.findById(id).isPresent()) {
                throw new IllegalStateException("Unit " + id + " already exists");
            }
            // Checked here for a clear message; the units.base_id foreign key would refuse it anyway.
            if (baseId != null && facilities.findById(baseId).isEmpty()) {
                throw new IllegalArgumentException("Base " + baseId + " does not exist");
            }
            Resource unit = new Resource(id, type, where, baseId, driver);
            resources.save(unit);
            return UnitInfo.from(unit);
        });
    }

    /**
     * Takes in one vitals reading. The engine scores it and may open, update or escalate a case.
     * No unit is sent here: that happens on the next {@link #tick()}.
     *
     * @param reading the reading from the patient's device
     * @return what happened to the reading, and the patient's open case if there is one
     */
    public synchronized ReadingResult submitReading(VitalsReading reading) {
        return tx.execute(status -> {
            ProcessingResult result = processor.process(reading);
            // Optional.map runs the lambda only if a case is present; orElse(null) turns "no case" into null.
            CaseInfo openCase = result.currentCase().map(c -> caseInfo(c)).orElse(null);
            return new ReadingResult(result.outcome(), openCase);
        });
    }

    /**
     * The crew accepted the trip and is on the way: ASSIGNED to EN_ROUTE.
     *
     * <p>Safe to repeat: if the trip is already EN_ROUTE, this is a retry of an accept that worked (its response
     * was lost on a weak network), so the trip is returned unchanged instead of failing.
     *
     * @param tripId the trip
     * @return the updated trip
     * @throws NotFoundException     if there is no such trip
     * @throws IllegalStateException if the trip is neither ASSIGNED nor already EN_ROUTE
     */
    public synchronized TripInfo acceptTrip(String tripId) {
        return tx.execute(status -> {
            Assignment trip = requireTrip(tripId);
            // Only the exact target state counts as "already done". Anything else (DONE, CANCELLED, TIMED_OUT...)
            // goes to the engine, which refuses it.
            if (trip.status() == AssignmentStatus.EN_ROUTE) {
                return TripInfo.from(trip);
            }
            return TripInfo.from(assignmentManager.onEnRoute(tripId));
        });
    }

    /**
     * A unit sends its current position (from the crew's phone GPS).
     *
     * @param unitId the unit
     * @param where  where it is now
     * @throws NotFoundException if there is no such unit
     */
    public synchronized void reportPosition(String unitId, Location where) {
        tx.executeWithoutResult(status -> {
            requireUnit(unitId);
            unitTracker.onLocationReported(unitId, where);
        });
    }

    /**
     * The crew reached the patient: EN_ROUTE to ARRIVED. If this is the main (PRIMARY) unit, any support or backup
     * units still on the case are stood down by the engine. A backup that gets there first becomes the main unit.
     *
     * <p>Safe to repeat: if the trip is already ARRIVED, it is returned unchanged.
     *
     * @param tripId the trip
     * @return the updated trip
     * @throws NotFoundException     if there is no such trip
     * @throws IllegalStateException if the trip is neither EN_ROUTE nor already ARRIVED
     */
    public synchronized TripInfo arrive(String tripId) {
        return tx.execute(status -> {
            Assignment trip = requireTrip(tripId);
            if (trip.status() == AssignmentStatus.ARRIVED) {
                return TripInfo.from(trip);
            }
            return TripInfo.from(assignmentManager.onArrived(tripId));
        });
    }

    /**
     * The crew finished, on scene or after handing the patient over at the hospital: the trip becomes DONE and the
     * unit is free again. When the main (PRIMARY) unit finishes, the patient is treated as stabilised and the case is
     * closed. All of it is one transaction: the trip
     * is never DONE while its case stays open.
     *
     * <p>Safe to repeat: if the trip is already DONE, it is returned unchanged and the case is not touched again.
     *
     * @param tripId the trip
     * @return the updated trip
     * @throws NotFoundException     if there is no such trip
     * @throws IllegalStateException if the trip cannot be completed from its current status
     */
    public synchronized TripInfo completeTrip(String tripId) {
        return tx.execute(status -> {
            Assignment trip = requireTrip(tripId);
            // Returning here matters: running on would close an already closed case and throw.
            if (trip.status() == AssignmentStatus.DONE) {
                return TripInfo.from(trip);
            }
            Assignment done = assignmentManager.complete(tripId);
            // A support unit leaving does not end the case; only the main unit finishing does.
            if (done.role() == AssignmentRole.PRIMARY) {
                caseManager.onStabilised(done.caseId());
                caseManager.close(done.caseId());
            }
            return TripInfo.from(done);
        });
    }

    /**
     * An OFFLINE unit (for example, one that timed out) is ready for work again: OFFLINE to AVAILABLE.
     *
     * @param unitId the unit
     * @return the updated unit
     * @throws NotFoundException     if there is no such unit
     * @throws IllegalStateException if the unit is not OFFLINE
     */
    public synchronized UnitInfo backInService(String unitId) {
        return tx.execute(status -> {
            requireUnit(unitId);
            unitTracker.onBackInService(unitId);
            return UnitInfo.from(resources.findById(unitId).orElseThrow());
        });
    }

    /**
     * A dispatcher calls the case off (a false alarm, the patient is fine): every unit on it is freed and the case is
     * CANCELLED. If the readings stay bad, the next one opens a new case.
     *
     * <p>Safe to repeat: an already cancelled case is returned unchanged.
     *
     * @param caseId the case
     * @param reason why, for the record
     * @return the cancelled case
     * @throws NotFoundException        if there is no such case
     * @throws IllegalArgumentException if the reason is blank
     * @throws IllegalStateException    if the patient is on the way to hospital, or the case is stabilised or closed
     */
    public synchronized CaseInfo cancelCase(String caseId, String reason) {
        return tx.execute(status -> {
            Case c = requireCase(caseId);
            if (c.status() == CaseStatus.CANCELLED) {
                return caseInfo(c);
            }
            Case cancelled = overrides.cancelCase(caseId, reason);
            log.info("Override: case {} cancelled ({})", caseId, reason);
            return caseInfo(cancelled);
        });
    }

    /**
     * A dispatcher sends the unit of their choice to a case, replacing the unit the engine sent if it has not
     * reached the patient yet.
     *
     * <p>Safe to repeat: if this unit is already the case's main unit, its trip is returned unchanged.
     *
     * @param caseId the case
     * @param unitId the unit to send
     * @param reason why, for the record
     * @return the unit's trip
     * @throws NotFoundException        if there is no such case or unit
     * @throws IllegalArgumentException if the reason is blank
     * @throws IllegalStateException    if the unit is not free or cannot serve the case, the case is not waiting or
     *                                  responding, or the current unit is already on scene
     */
    public synchronized TripInfo sendUnit(String caseId, String unitId, String reason) {
        return tx.execute(status -> {
            requireCase(caseId);
            requireUnit(unitId);
            for (Assignment a : assignments.findActiveByCaseId(caseId)) {
                if (a.role() == AssignmentRole.PRIMARY && a.resourceId().equals(unitId)) {
                    return TripInfo.from(a);
                }
            }
            Assignment sent = overrides.sendUnit(caseId, unitId, reason);
            log.info("Override: {} sent to case {} ({})", unitId, caseId, reason);
            return TripInfo.from(sent);
        });
    }

    /**
     * A dispatcher takes a unit off duty (breakdown, crew unwell). If it was on a trip, the trip fails and the case
     * waits for the next-best unit. {@link #backInService(String)} undoes it.
     *
     * <p>Safe to repeat: an already offline unit is returned unchanged.
     *
     * @param unitId the unit
     * @param reason why, for the record
     * @return the unit, OFFLINE
     * @throws NotFoundException        if there is no such unit
     * @throws IllegalArgumentException if the reason is blank
     * @throws IllegalStateException    if the unit is carrying a patient
     */
    public synchronized UnitInfo takeOutOfService(String unitId, String reason) {
        return tx.execute(status -> {
            requireUnit(unitId);
            Resource unit = resources.findById(unitId).orElseThrow();
            if (unit.status() == ResourceStatus.OFFLINE) {
                return UnitInfo.from(unit);
            }
            Resource offline = overrides.takeOutOfService(unitId, reason);
            log.info("Override: {} taken out of service ({})", unitId, reason);
            return UnitInfo.from(offline);
        });
    }

    /**
     * Adds a hospital or clinic (done by the operator; hospitals do not sign themselves up).
     *
     * @param facility the new facility
     * @return the stored facility
     * @throws IllegalStateException if a facility with this id already exists
     */
    public synchronized FacilityInfo registerFacility(Facility facility) {
        return tx.execute(status -> {
            // Without this check, save() would silently replace the existing facility.
            if (facilities.findById(facility.id()).isPresent()) {
                throw new IllegalStateException("Facility " + facility.id() + " already exists");
            }
            facilities.save(facility);
            return FacilityInfo.from(facility);
        });
    }

    /**
     * A hospital declares diversion ({@code false}: full, send patients elsewhere when possible) or ends it. Setting
     * the value it already has changes nothing, so a repeat is harmless.
     *
     * @param facilityId the facility
     * @param accepting  whether its emergency department takes new patients
     * @return the updated facility
     * @throws NotFoundException        if there is no such facility
     * @throws IllegalArgumentException if it is a clinic and {@code accepting} is {@code true}
     */
    public synchronized FacilityInfo setAccepting(String facilityId, boolean accepting) {
        return tx.execute(status -> {
            Facility updated = requireFacility(facilityId).withAccepting(accepting);
            facilities.save(updated);
            return FacilityInfo.from(updated);
        });
    }

    /**
     * The crew takes the patient to hospital: the engine picks the hospital from where the unit is and what the
     * patient needs, and the trip and the case move to TRANSPORTING together.
     *
     * <p>Safe to repeat: if the trip is already TRANSPORTING, it is returned unchanged (the hospital already chosen
     * stands, and the {@code needs} of the repeat are ignored).
     *
     * @param tripId the main trip of the case; must be ARRIVED
     * @param needs  the specialist services the patient needs; empty means nothing special. A patient under
     *               {@value Patient#CHILD_UNDER} always needs paediatric care, ticked or not
     * @return the updated trip, with its hospital
     * @throws NotFoundException     if there is no such trip
     * @throws IllegalStateException if the trip cannot transport (not the main trip, not arrived, not an ambulance)
     *                               or no hospital is registered; nothing is changed
     */
    public synchronized TripInfo startTransport(String tripId, Set<Capability> needs) {
        return tx.execute(status -> {
            Assignment trip = requireTrip(tripId);
            if (trip.status() == AssignmentStatus.TRANSPORTING) {
                return TripInfo.from(trip);
            }
            return TripInfo.from(transport.start(tripId, withChildCare(trip, needs)));
        });
    }

    /** @return {@code needs}, plus PAEDIATRIC when the trip's patient is a child (by the age on file) */
    private Set<Capability> withChildCare(Assignment trip, Set<Capability> needs) {
        boolean child = cases.findById(trip.caseId())
                .flatMap(c -> patients.findById(c.patientId()))
                .map(Patient::isChild)
                .orElse(false);
        if (!child || needs == null || needs.contains(Capability.PAEDIATRIC)) {
            return needs;
        }
        Set<Capability> more = EnumSet.of(Capability.PAEDIATRIC);
        more.addAll(needs);
        return more;
    }

    /**
     * Looks up a case by id.
     *
     * @param caseId the case
     * @return the case, or empty if there is none with this id
     */
    public synchronized Optional<CaseInfo> findCase(String caseId) {
        return tx.execute(status -> cases.findById(caseId).map(c -> caseInfo(c)));
    }

    /**
     * Adds the patient's typed address and phone number to a case. Ask {@code Access.seesContact} first: only the
     * control room and the crew on the way may have them.
     *
     * @param found the case
     * @return a copy with address and phone filled in ({@code null} where not on record)
     */
    public synchronized CaseInfo withContact(CaseInfo found) {
        return tx.execute(status -> jdbc.sql("SELECT address_text, phone FROM patients WHERE id = ?")
                .param(found.patientId())
                .query((rs, row) -> found.withContactFields(rs.getString("address_text"),
                        telNumber(rs.getString("phone")), false))
                .single());
    }

    // stored as the last 10 digits; every member is in India
    private static String telNumber(String stored) {
        return stored == null ? null : "+91" + stored;
    }

    /**
     * A patient's medical record.
     *
     * @param patientId the patient
     * @return the record; empty lists if nobody filled it in
     * @throws NotFoundException if there is no such patient
     */
    // ponytail: health data with no login in front of it yet (BACKLOG: access control, the security piece).
    public synchronized MedicalRecord recordOf(String patientId) {
        return tx.execute(status -> {
            requirePatient(patientId);
            return records.find(patientId).orElseThrow();
        });
    }

    /**
     * Replaces a patient's medical record. The oxygen target goes onto the engine's patient (it changes NEWS2 from
     * the next reading on); the rest is stored for people to read. One transaction, so both change or neither.
     *
     * <p>Safe to repeat: the same record sent twice leaves the same result.
     *
     * @param patientId the patient
     * @param record    the whole new record
     * @return the record as stored
     * @throws NotFoundException if there is no such patient
     */
    public synchronized MedicalRecord saveRecord(String patientId, MedicalRecord record) {
        return tx.execute(status -> {
            Patient patient = requirePatient(patientId);
            patient.setSpo2TargetLowered(record.spo2TargetLowered());
            patients.save(patient);
            records.save(patientId, record);
            return records.find(patientId).orElseThrow();
        });
    }

    /**
     * NEWS2 for the patient's newest reading, scored now by the engine's scorer (on scale 2 if their oxygen target
     * is lowered).
     *
     * @param patientId the patient
     * @return the score, its band, the factors, the SpO2 scale used and the reading's time
     * @throws NotFoundException if there is no such patient or they have no readings yet
     */
    public synchronized News2Info news2Of(String patientId) {
        return tx.execute(status -> {
            Patient patient = requirePatient(patientId);
            VitalsReading latest = vitals.latestFor(patientId)
                    .orElseThrow(() -> new NotFoundException("Patient " + patientId + " has no readings yet"));
            RiskAssessment a = scorer.assess(latest, patient);
            return new News2Info(a.score(), a.band(), a.factors(), patient.spo2TargetLowered() ? 2 : 1,
                    latest.timeStamp(), !patient.isChild());
        });
    }

    /** The longest stretch of vitals history one request may ask for. */
    public static final int MAX_HISTORY_HOURS = 72;

    /**
     * A patient's vitals over the last hours, oldest first: the trend lines on the patient file.
     *
     * @param patientId the patient
     * @param hours     how far back, 1 to {@link #MAX_HISTORY_HOURS}
     * @return the readings in time order
     * @throws NotFoundException        if there is no such patient
     * @throws IllegalArgumentException if {@code hours} is out of range
     */
    public synchronized List<VitalsReading> vitalsOf(String patientId, int hours) {
        if (hours < 1 || hours > MAX_HISTORY_HOURS) {
            throw new IllegalArgumentException("hours must be 1 to " + MAX_HISTORY_HOURS + ", got " + hours);
        }
        return tx.execute(status -> {
            if (patients.findById(patientId).isEmpty()) {
                throw new NotFoundException("Patient " + patientId + " not found");
            }
            return vitals.historyFor(patientId, clock.instant().minus(Duration.ofHours(hours)));
        });
    }

    /**
     * Looks up the case a patient has open right now (not closed or cancelled).
     *
     * @param patientId the patient
     * @return the patient's open case, or empty if they have none
     */
    public synchronized Optional<CaseInfo> openCaseOf(String patientId) {
        return tx.execute(status -> cases.findOpenByPatientId(patientId).map(c -> caseInfo(c)));
    }

    /**
     * Everything a live screen shows, at this moment: every unit, every open case, every trip under way.
     *
     * <p>One transaction, so the three lists come from the same moment. Only copies state into immutable records,
     * with no network I/O, so the lock is held only for the reads. The caller (the live feed) sends the result to
     * screens AFTER the lock is released: a slow screen must never hold up dispatch.
     *
     * @return the frozen picture, safe to read from any thread
     */
    public synchronized LiveSnapshot snapshot() {
        return tx.execute(status -> {
            List<UnitInfo> units = new ArrayList<>();
            for (Resource r : resources.findAll()) {
                units.add(UnitInfo.from(r));
            }
            Map<String, ControlRoomFields> extras = controlRoomFields();
            List<CaseInfo> openCases = new ArrayList<>();
            for (Case c : cases.findOpen()) {
                ControlRoomFields more = extras.get(c.id());
                openCases.add(caseInfo(c).withContactFields(more.address(), more.phone(), more.urgentMessage()));
            }
            List<TripInfo> trips = new ArrayList<>();
            for (Assignment a : assignments.findActive()) {
                trips.add(TripInfo.from(a));
            }
            return new LiveSnapshot(clock.instant(), units, openCases, trips, facilityInfos());
        });
    }

    /**
     * Looks up a unit by id.
     *
     * @param unitId the unit
     * @return the unit, or empty if there is none with this id
     */
    /**
     * Looks up a hospital or clinic by id.
     *
     * @param facilityId the facility
     * @return the facility, or empty if there is none with that id
     */
    public synchronized Optional<FacilityInfo> findFacility(String facilityId) {
        return tx.execute(status -> facilities.findById(facilityId).map(f -> FacilityInfo.from(f)));
    }

    /**
     * @return every hospital and clinic, sorted by id
     */
    public synchronized List<FacilityInfo> facilities() {
        return tx.execute(status -> facilityInfos());
    }

    /**
     * A facility's own fleet: every unit based there, whatever it is doing now.
     *
     * @param facilityId the hospital or clinic
     * @return its units, sorted by id
     * @throws NotFoundException if there is no such facility
     */
    // ponytail: filters every unit in Java (hundreds at most, and the live snapshot reads them all every second
    // anyway). A findByBaseId query with an index on units.base_id if a city ever has thousands.
    public synchronized List<UnitInfo> fleetOf(String facilityId) {
        return tx.execute(status -> {
            requireFacility(facilityId);
            List<UnitInfo> fleet = new ArrayList<>();
            for (Resource r : resources.findAll()) {
                if (r.baseId().isPresent() && r.baseId().get().equals(facilityId)) {
                    fleet.add(UnitInfo.from(r));
                }
            }
            return fleet;
        });
    }

    /**
     * A hospital's pre-alert: every patient being taken there right now, soonest first (then by trip id), with how
     * urgent they are, what they need, where the ambulance is, the ETA and the newest vitals reading.
     *
     * <p>The ETA is the {@link TravelTime} from the ambulance's last reported position to the hospital with the siren on
     * (by road, in the traffic right now, when the road graph is there), rounded UP to whole minutes, so it never says 0
     * while the ambulance is still on its way. If the roads give no route (a closure), it falls back to the straight
     * line at {@link StraightLineTravelTime#SPEED_KMH}, so the hospital still gets an ETA. It drops as the ambulance
     * reports positions closer in. Screens poll this every few seconds. {@code distanceKm} stays the straight-line
     * distance, for information.
     *
     * @param facilityId the hospital
     * @return the patients on their way in; empty for a clinic or when nobody is coming
     * @throws NotFoundException if there is no such facility
     */
    public synchronized List<InboundPatient> inboundTo(String facilityId) {
        return tx.execute(status -> {
            Facility hospital = requireFacility(facilityId);
            List<InboundPatient> inbound = new ArrayList<>();
            // ponytail: reads every active trip (tens) and keeps this hospital's; an index on
            // (hospital_id) WHERE status = 'TRANSPORTING' if that ever gets slow.
            for (Assignment trip : assignments.findActive()) {
                boolean comingHere = trip.status() == AssignmentStatus.TRANSPORTING
                        && trip.hospitalId().isPresent() && trip.hospitalId().get().equals(facilityId);
                if (!comingHere) {
                    continue;
                }
                // Safe: a trip always has its case and unit (foreign keys).
                Case c = cases.findById(trip.caseId()).orElseThrow();
                Patient patient = patients.findById(c.patientId()).orElseThrow();
                Resource unit = resources.findById(trip.resourceId()).orElseThrow();
                double km = unit.location().distanceKmTo(hospital.location());
                long etaMinutes = etaMinutes(unit.location(), hospital.location());
                VitalsReading latest = vitals.latestFor(c.patientId()).orElse(null);
                inbound.add(InboundPatient.from(trip, c, patient, unit, km, etaMinutes, latest));
            }
            inbound.sort((a, b) -> {
                int byEta = Long.compare(a.etaMinutes(), b.etaMinutes());
                return byEta != 0 ? byEta : a.tripId().compareTo(b.tripId());
            });
            return inbound;
        });
    }

    /**
     * Looks up a unit by id.
     *
     * @param unitId the unit
     * @return the unit, or empty if there is none with this id
     */
    public synchronized Optional<UnitInfo> findUnit(String unitId) {
        return tx.execute(status -> resources.findById(unitId).map(r -> UnitInfo.from(r)));
    }

    /**
     * @param unitId the unit
     * @return its driver's phone, or empty if the unit or its driver is not on file (control room use only)
     */
    public synchronized Optional<String> driverPhoneOf(String unitId) {
        return tx.execute(status -> resources.findById(unitId).flatMap(r -> r.driver()).map(d -> d.phone()));
    }

    /**
     * Finds the unit whose driver signs in with this phone. The phone itself never leaves the service (it is not in
     * {@link UnitInfo}), so the login lookup asks here instead of reading it from the live snapshot.
     *
     * @param phone the last 10 digits, as {@link com.medidispatch.service.auth.Phones#normalise} gives them
     * @return the unit's id, or empty if no driver has this phone
     */
    public synchronized Optional<String> findUnitByDriverPhone(String phone) {
        return tx.execute(status -> {
            // ponytail: scans every unit per login; a units.driver_phone index + query when there are thousands
            for (Resource r : resources.findAll()) {
                if (r.driver().isPresent()
                        && com.medidispatch.service.auth.Phones.normalise(r.driver().get().phone()).equals(phone)) {
                    return Optional.of(r.id());
                }
            }
            return Optional.<String>empty();
        });
    }

    /**
     * Looks up a trip by id.
     *
     * @param tripId the trip
     * @return the trip, or empty if there is none with this id
     */
    public synchronized Optional<TripInfo> findTrip(String tripId) {
        return tx.execute(status -> assignments.findById(tripId).map(a -> TripInfo.from(a)));
    }

    /**
     * Lets a crew app ask "do I have a job right now?".
     *
     * @param unitId the unit
     * @return the unit's current trip, or empty if it has none
     */
    public synchronized Optional<TripInfo> activeTripOf(String unitId) {
        return tx.execute(status -> assignments.findActiveByResourceId(unitId).map(a -> TripInfo.from(a)));
    }

    /**
     * The second ambulance sent to this crew's patient, for the crew's own phone.
     *
     * @param unitId the crew's unit
     * @return the backup on its way; empty unless this unit is the main one, also on its way
     */
    public synchronized Optional<CrewBackup> crewBackupOf(String unitId) {
        return tx.execute(status -> {
            Optional<Assignment> mine = assignments.findActiveByResourceId(unitId);
            if (mine.isEmpty() || mine.get().role() != AssignmentRole.PRIMARY || !isComing(mine.get())) {
                return Optional.empty();
            }
            Case c = cases.findById(mine.get().caseId()).orElseThrow();
            for (Assignment a : assignments.findActiveByCaseId(c.id())) {
                if (a.role() == AssignmentRole.BACKUP && isComing(a)) {
                    Location home = c.whereIs(patients.findById(c.patientId()).orElseThrow());
                    HelpInfo.Backup backup = backupOf(a, home);
                    return Optional.of(new CrewBackup(backup.unitId(), backup.etaMinutes()));
                }
            }
            return Optional.empty();
        });
    }

    /**
     * The heartbeat. Spring calls this once a second, counted from the end of the previous run ({@code fixedDelay}),
     * so two ticks never overlap. Each tick:
     * <ol>
     *   <li>sends units to every waiting case it can serve, each case in its own transaction,</li>
     *   <li>takes back trips whose crew never acknowledged (one transaction),</li>
     *   <li>checks every trip under way for a unit that went silent or stopped moving: marks it "no contact", clears
     *       the mark, or takes the trip back, each trip in its own transaction.</li>
     * </ol>
     * Small transactions on purpose: if dispatching case #3 fails, cases #1 and #2 stay dispatched; #3 rolls back
     * and is tried again on the next tick. The trip
     * checks are separate for the same reason: one trip that cannot be checked must not undo or block the others.
     * If a tick throws, Spring logs the error and still runs the next one.
     */
    @Scheduled(fixedDelay = 1000)
    public synchronized void tick() {
        // each step in its own try/catch: a failure in dispatching must not stop the silent-crew and breakdown checks
        try {
            boolean sent = true;
            while (sent) {
                sent = dispatchOne();
            }
        } catch (RuntimeException e) {
            log.error("Tick: dispatching failed, will retry next tick", e);
        }
        // after a restart, units that were driving have not had a chance to report yet: judge nothing for a while
        if (clock.instant().isBefore(startedAt.plus(startupGrace))) {
            return;
        }
        try {
            tx.executeWithoutResult(status -> timeoutMonitor.checkTimeouts());
        } catch (RuntimeException e) {
            log.error("Tick: the acknowledgement check failed, will retry next tick", e);
        }
        try {
            checkEachTrip();
        } catch (RuntimeException e) {
            log.error("Tick: the trip check failed, will retry next tick", e);
        }
    }

    // the trip monitor's rules, one transaction and one try/catch per trip
    private void checkEachTrip() {
        List<String> tripIds = tx.execute(status -> {
            List<String> ids = new ArrayList<>();
            for (Assignment a : assignments.findActive()) {
                ids.add(a.id());
            }
            return ids;
        });
        for (String tripId : tripIds) {
            try {
                tx.executeWithoutResult(status -> tripMonitor.checkTrip(tripId));
            } catch (RuntimeException e) {
                log.error("Tick: checking trip {} failed, will retry next tick", tripId, e);
            }
        }
    }

    /**
     * Changes how long after start-up the monitors judge nothing (default {@link #STARTUP_GRACE}). For tests.
     *
     * @param grace the quiet period; zero judges from the first tick
     */
    void setStartupGrace(Duration grace) {
        this.startupGrace = grace;
    }

    /**
     * Sends a unit to the next waiting case, as one transaction: take the case off the queue, claim the unit, save
     * the trip, mark the case RESPONDING (main unit only). The coordinator only sends the unit; marking the case is
     * done here.
     *
     * @return {@code true} if a unit was sent (so try the next case); {@code false} if the queue is empty or no unit
     *         can be found for the next case
     */
    private boolean dispatchOne() {
        Boolean sent = tx.execute(status -> {
            Optional<Assignment> next = coordinator.dispatchNext();
            if (next.isEmpty()) {
                return false;
            }
            caseManager.onAssigned(next.get());
            return true;
        });
        // execute is declared as "may return null"; comparing this way avoids unboxing a null.
        return Boolean.TRUE.equals(sent);
    }

    /**
     * Looks up a trip, failing early with {@link NotFoundException} if it is unknown. The engine would throw
     * {@link IllegalStateException}, which the web layer reports as "409 conflict"; a missing trip should be
     * "404 not found".
     *
     * @param tripId the trip that must exist
     * @return the trip, so callers can check its status without a second lookup
     * @throws NotFoundException if it does not exist
     */
    private List<FacilityInfo> facilityInfos() {
        List<FacilityInfo> all = new ArrayList<>();
        for (Facility f : facilities.findAll()) {
            all.add(FacilityInfo.from(f));
        }
        return all;
    }

    // driving minutes with lights on (the road graph, or a straight line at the planning speed), rounded up
    private long etaMinutes(Location from, Location to) {
        OptionalDouble seconds = travel.seconds(from, to, true);
        double etaSeconds = seconds.isPresent() ? seconds.getAsDouble()
                : from.distanceKmTo(to) / StraightLineTravelTime.SPEED_KMH * 3600;
        return (long) Math.ceil(etaSeconds / 60);
    }

    private Facility requireFacility(String facilityId) {
        Optional<Facility> facility = facilities.findById(facilityId);
        if (facility.isEmpty()) {
            throw new NotFoundException("Facility " + facilityId + " not found");
        }
        return facility.get();
    }

    private Patient requirePatient(String patientId) {
        return patients.findById(patientId)
                .orElseThrow(() -> new NotFoundException("Patient " + patientId + " not found"));
    }

    private Case requireCase(String caseId) {
        return cases.findById(caseId).orElseThrow(() -> new NotFoundException("Case " + caseId + " not found"));
    }

    private Assignment requireTrip(String tripId) {
        Optional<Assignment> trip = assignments.findById(tripId);
        if (trip.isEmpty()) {
            throw new NotFoundException("Trip " + tripId + " not found");
        }
        return trip.get();
    }

    private record ControlRoomFields(String address, String phone, boolean urgentMessage) {
    }

    // One query for every open case, by case id, because the snapshot is taken every second. An urgent message
    // counts until an operator writes after it (seq is the thread's order).
    private Map<String, ControlRoomFields> controlRoomFields() {
        Map<String, ControlRoomFields> byCase = new HashMap<>();
        jdbc.sql("""
                        SELECT c.id, p.address_text, p.phone, EXISTS (
                            SELECT 1 FROM chat_messages u
                            WHERE u.case_id = c.id AND u.urgent AND NOT EXISTS (
                                SELECT 1 FROM chat_messages r
                                WHERE r.case_id = c.id AND r.role = 'CONTROL' AND r.seq > u.seq)) AS urgent
                        FROM cases c JOIN patients p ON p.id = c.patient_id
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED')""")
                .query((rs) -> {
                    byCase.put(rs.getString("id"), new ControlRoomFields(rs.getString("address_text"),
                            telNumber(rs.getString("phone")), rs.getBoolean("urgent")));
                });
        return byCase;
    }

    /**
     * Builds a {@link CaseInfo}, looking up the patient for the position. Every CaseInfo is made here, so none can
     * be missing its position.
     *
     * @param c the engine's case
     * @return the snapshot
     */
    private CaseInfo caseInfo(Case c) {
        // Safe: a case only exists for a registered patient (VitalsProcessor rejects unknown patients first).
        Patient patient = patients.findById(c.patientId()).orElseThrow();
        return CaseInfo.from(c, patient);
    }

    /**
     * Same as {@link #requireTrip(String)}, for units.
     *
     * @param unitId the unit that must exist
     * @throws NotFoundException if it does not
     */
    private void requireUnit(String unitId) {
        if (resources.findById(unitId).isEmpty()) {
            throw new NotFoundException("Unit " + unitId + " not found");
        }
    }
}
