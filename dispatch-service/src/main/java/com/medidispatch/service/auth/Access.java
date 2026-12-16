package com.medidispatch.service.auth;

import com.medidispatch.service.CaseInfo;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.TripInfo;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * What each role may do (SEC2a), asked by the controllers' {@code @PreAuthorize("@access...")} annotations before a
 * method runs. Every question answers true or throws {@link Refused} with the reason in plain words; it never
 * answers false, because a false would give Spring's generic "Access Denied".
 *
 * <ul>
 *   <li>The control room (OPERATOR) may do everything, crew steps included.</li>
 *   <li>A hospital: its own arrivals, fleet and diversion switch; a patient's file while they are coming in and for
 *       {@link #CARE_WINDOW} after an ambulance was sent there with them (MediDispatch keeps the file; the hospital
 *       reads it from us).</li>
 *   <li>A crew: its own unit and trip, and the patient on that trip while it lasts.</li>
 *   <li>A patient: only themselves (details, vitals, record, NEWS2, case, help), reading only.</li>
 *   <li>A device: only its own patient's readings ({@link #reading}); everything else is refused.</li>
 * </ul>
 * Something that does not exist is let through, so the controller answers its usual 404.
 */
@Component("access")
public class Access {

    /** How long after the ambulance headed there a hospital may still read a patient's file. */
    public static final Duration CARE_WINDOW = Duration.ofDays(30);

    private final DispatchService service;
    private final AccessLog log;
    private final JdbcClient jdbc;
    private final Clock clock;

    /**
     * @param service the dispatch service (trips, cases, facilities)
     * @param log     where looks at patient data are written
     * @param jdbc    the database, for the care-link question
     * @param clock   the shared clock
     */
    public Access(DispatchService service, AccessLog log, JdbcClient jdbc, Clock clock) {
        this.service = service;
        this.log = log;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * @param action what is being done, to finish "Only the control room can ..."
     * @return true for the control room
     * @throws Refused CONTROL_ROOM_ONLY otherwise
     */
    public boolean operator(String action) {
        if (Caller.current().isOperator()) {
            return true;
        }
        throw new Refused("CONTROL_ROOM_ONLY", "Only the control room can " + action + ".");
    }

    /**
     * @param facilityId the hospital in the address
     * @return true for the control room or that hospital
     * @throws Refused NOT_YOUR_HOSPITAL otherwise
     */
    public boolean hospital(String facilityId) {
        Caller c = Caller.current();
        if (c.isOperator() || (c.role() == Role.HOSPITAL && facilityId.equals(c.facilityId()))) {
            return true;
        }
        throw new Refused("NOT_YOUR_HOSPITAL", "You can only see and change your own hospital.");
    }

    /**
     * @param unitId the unit in the address
     * @return true for the control room or that unit's crew
     * @throws Refused NOT_YOUR_UNIT otherwise
     */
    public boolean unit(String unitId) {
        Caller c = Caller.current();
        if (c.isOperator() || (c.role() == Role.CREW && unitId.equals(c.unitId()))) {
            return true;
        }
        throw new Refused("NOT_YOUR_UNIT", "This ambulance isn't yours.");
    }

    /**
     * @param tripId the trip in the address
     * @param step   true for a crew step (accept, arrive, transport, complete), false for reading it
     * @return true for the control room, the trip's crew, or (reading only) the hospital it is heading to
     * @throws Refused NOT_YOUR_UNIT otherwise
     */
    public boolean trip(String tripId, boolean step) {
        Caller c = Caller.current();
        if (c.isOperator()) {
            return true;
        }
        Optional<TripInfo> found = service.findTrip(tripId);
        if (found.isEmpty()) {
            return true;
        }
        TripInfo trip = found.get();
        if (c.role() == Role.CREW && trip.unitId().equals(c.unitId())) {
            return true;
        }
        if (c.role() == Role.HOSPITAL && !step && c.facilityId() != null && c.facilityId().equals(trip.hospitalId())) {
            return true;
        }
        throw new Refused("NOT_YOUR_UNIT", "This trip belongs to another ambulance.");
    }

    /**
     * May this person mark the trip's patient as received? The control room, or the hospital the patient is being
     * brought to (only a trip on its way to hospital has one).
     *
     * @param tripId the trip in the address
     * @return true when allowed
     * @throws Refused NOT_YOUR_HOSPITAL otherwise
     */
    public boolean received(String tripId) {
        Caller c = Caller.current();
        if (c.isOperator()) {
            return true;
        }
        Optional<TripInfo> found = service.findTrip(tripId);
        if (found.isEmpty()) {
            return true;
        }
        if (c.role() == Role.HOSPITAL && c.facilityId() != null && c.facilityId().equals(found.get().hospitalId())) {
            return true;
        }
        throw new Refused("NOT_YOUR_HOSPITAL", "Only the hospital this patient is brought to can receive them.");
    }

    /**
     * May this person read this patient's data? Hospital and crew answers are written to the {@link AccessLog}.
     *
     * @param patientId the patient in the address
     * @param what      which part (details, vitals, record, news2, case), for the log
     * @return true when allowed
     * @throws Refused NOT_YOUR_PATIENT otherwise
     */
    public boolean patient(String patientId, String what) {
        Caller c = Caller.current();
        if (c.isOperator()) {
            return true;
        }
        boolean allowed = switch (c.role()) {
            case HOSPITAL -> caresFor(c.facilityId(), patientId);
            case CREW -> onUnit(patientId, c.unitId());
            case PATIENT -> patientId.equals(c.patientId());
            default -> false;
        };
        if (c.role() != Role.DEVICE) {
            log.record(c, patientId, what, allowed);
        }
        if (allowed) {
            return true;
        }
        throw switch (c.role()) {
            case HOSPITAL -> new Refused("NOT_YOUR_PATIENT", "This patient isn't coming to "
                    + service.findFacility(c.facilityId()).map((f) -> f.name()).orElse("your hospital")
                    + " and wasn't brought there in the last 30 days, so their file is closed to you.");
            case CREW -> new Refused("NOT_YOUR_PATIENT",
                    "This patient isn't on your ambulance's call, so their file is closed to you.");
            case PATIENT -> new Refused("NOT_YOUR_PATIENT", "You can only see your own health record.");
            default -> new Refused("READINGS_ONLY", "A device can only send readings.");
        };
    }

    /**
     * May this caller send a reading for this patient?
     *
     * @param patientId the patient the reading is for
     * @return true for the control room, or a device paired with this patient
     * @throws Refused NOT_YOUR_PATIENT for another patient's device, CONTROL_ROOM_ONLY for anyone else
     */
    public boolean reading(String patientId) {
        Caller c = Caller.current();
        if (c.isOperator()) {
            return true;
        }
        if (c.role() == Role.DEVICE) {
            if (c.patientId().equals(patientId)) {
                return true;
            }
            throw new Refused("NOT_YOUR_PATIENT", "This device belongs to another patient.");
        }
        throw new Refused("CONTROL_ROOM_ONLY", "Only a paired device or the control room can send readings.");
    }

    /**
     * @param caseId the case in the address
     * @return true when its patient may be read ({@link #patient})
     * @throws Refused NOT_YOUR_PATIENT otherwise
     */
    public boolean caseOf(String caseId) {
        if (Caller.current().isOperator()) {
            return true;
        }
        Optional<CaseInfo> found = service.findCase(caseId);
        if (found.isEmpty()) {
            return true;
        }
        return patient(found.get().patientId(), "case");
    }

    /**
     * May this caller read and write a case's chat? The control room always; the patient; anyone connected to the
     * patient in My people; a crew while their unit's active trip is to this case. The hospital is not in the chat
     * (it has the pre-alert). Every look is logged as "chat".
     *
     * @param caseId the case in the address
     * @return true when allowed (also for an unknown case, which then answers 404)
     * @throws Refused NOT_IN_THIS_CHAT otherwise
     */
    public boolean chat(String caseId) {
        Caller c = Caller.current();
        if (c.isOperator()) {
            return true;
        }
        Optional<CaseInfo> found = service.findCase(caseId);
        if (found.isEmpty()) {
            return true;
        }
        String patientId = found.get().patientId();
        boolean allowed = switch (c.role()) {
            case CREW -> onCase(caseId, c.unitId());
            case PATIENT -> patientId.equals(c.patientId()) || connected(patientId, c.patientId());
            default -> false;
        };
        if (c.role() != Role.DEVICE) {
            log.record(c, patientId, "chat", allowed);
        }
        if (allowed) {
            return true;
        }
        throw new Refused("NOT_IN_THIS_CHAT",
                "This chat is for the patient, their people, the crew on the way and the control room.");
    }

    /**
     * @return true for a crew or the control room
     * @throws Refused CREW_ONLY otherwise
     */
    public boolean crew() {
        Caller c = Caller.current();
        if (c.isOperator() || c.role() == Role.CREW) {
            return true;
        }
        throw new Refused("CREW_ONLY", "Only a crew or the control room can see this.");
    }

    /**
     * May this caller be told the patient's address and phone number with this case? The control room, or the crew
     * whose active trip is to this case. Unlike the other questions this one answers false: the case itself is still
     * readable, only the contact details are left out.
     *
     * @param caseId the case
     * @return true when the contact details may be sent
     */
    public boolean seesContact(String caseId) {
        Caller c = Caller.current();
        return c.isOperator() || (c.role() == Role.CREW && onCase(caseId, c.unitId()));
    }

    // this unit's active trip is to this case
    private boolean onCase(String caseId, String unitId) {
        if (unitId == null) {
            return false;
        }
        return service.activeTripOf(unitId).map((t) -> t.caseId().equals(caseId)).orElse(false);
    }

    // the patient shares with this member (a connection in My people always has both rows)
    private boolean connected(String patientId, String memberId) {
        if (memberId == null) {
            return false;
        }
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM shares WHERE from_patient = ? AND to_patient = ?)")
                .params(patientId, memberId)
                .query(Boolean.class)
                .single();
    }

    // the care link: an ambulance was sent to this hospital with this patient within the window (on its way, or done)
    private boolean caresFor(String facilityId, String patientId) {
        if (facilityId == null) {
            return false;
        }
        return jdbc.sql("""
                        SELECT EXISTS (
                            SELECT 1 FROM assignments a JOIN cases c ON c.id = a.case_id
                            WHERE c.patient_id = ? AND a.hospital_id = ? AND a.assigned_at >= ?)""")
                .params(patientId, facilityId, Timestamp.from(clock.instant().minus(CARE_WINDOW)))
                .query(Boolean.class)
                .single();
    }

    // the patient is on this unit's current trip
    private boolean onUnit(String patientId, String unitId) {
        if (unitId == null) {
            return false;
        }
        Optional<TripInfo> trip = service.activeTripOf(unitId);
        if (trip.isEmpty()) {
            return false;
        }
        Optional<CaseInfo> c = service.findCase(trip.get().caseId());
        return c.isPresent() && c.get().patientId().equals(patientId);
    }
}
