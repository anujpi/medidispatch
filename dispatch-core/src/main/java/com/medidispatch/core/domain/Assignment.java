package com.medidispatch.core.domain;

import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * One unit's trip to one case: who was sent, to which case, in which role, when, and how the trip is going.
 * <p>
 * Gets a random UUID as its id and starts in {@link AssignmentStatus#ASSIGNED}. Status changes go through
 * {@link #transitionTo(AssignmentStatus, Instant)}, which refuses illegal moves. A case can have one
 * {@link AssignmentRole#PRIMARY} trip and, alongside it, a {@link AssignmentRole#SUPPORT} trip and a
 * {@link AssignmentRole#BACKUP} trip. A PRIMARY trip can become SUPPORT once, when a more capable unit is needed
 * ({@link #demoteToSupport()}). PRIMARY and BACKUP can swap ({@link #promoteToPrimary()},
 * {@link #demoteToBackup()}), when the backup takes the case over.
 * <p>
 * The main trip can go on to carry the patient to a hospital: {@link #startTransport(String, Set, Instant)} is the only
 * way into {@link AssignmentStatus#TRANSPORTING}, so a transporting trip always knows its hospital.
 * <p>
 * A trip on its way can be marked "no contact" ({@link #contactLostAt()}). This is a mark, not a status: the trip
 * stays EN_ROUTE, because the crew may well still be coming. Any status change takes the mark off.
 */
public class Assignment {

    private final String id;
    private final String caseId;
    private final String resourceId;
    private AssignmentRole role;
    private final Instant assignedAt;
    private AssignmentStatus status;
    private String hospitalId;
    private Set<Capability> needs = Set.of();
    private Instant statusSince;
    private Instant contactLostAt;

    /**
     * Creates a new trip in {@link AssignmentStatus#ASSIGNED}, with a new random id.
     *
     * @param caseId     the case the unit is sent to; never blank
     * @param resourceId the unit that is sent; never blank
     * @param role       why the unit is sent: the main response, a first responder or a backup
     * @param assignedAt when the unit was assigned; the acknowledgement deadline is counted from here
     * @throws IllegalArgumentException if an id is blank or any argument is missing
     */
    public Assignment(String caseId, String resourceId, AssignmentRole role, Instant assignedAt) {
        this(UUID.randomUUID().toString(), caseId, resourceId, role, AssignmentStatus.ASSIGNED, assignedAt, null,
                Set.of(), assignedAt, null);
    }

    /**
     * Rebuilds a trip that already exists (read back from storage), with its saved id, role and status.
     * <p>
     * For storage adapters only. The public constructor invents a new id and starts in ASSIGNED, and
     * {@link #transitionTo(AssignmentStatus, Instant)} only allows legal moves, so neither can rebuild a stored trip.
     * From then on the restored trip obeys every rule as usual.
     *
     * @param id         the saved trip id; never blank
     * @param caseId     the case the unit was sent to; never blank
     * @param resourceId the unit that was sent; never blank
     * @param role       its saved role
     * @param status     its saved status
     * @param assignedAt when the unit was assigned
     * @param hospitalId the hospital the patient is (or was) taken to; {@code null} if there was no transport
     * @param needs      the specialist services the crew said the patient needs; empty if none or no transport
     * @param statusSince   when the trip entered its saved status
     * @param contactLostAt when the trip was marked "no contact"; {@code null} if it was not marked
     * @return the rebuilt trip
     * @throws IllegalArgumentException if an id is blank, a required argument is missing, {@code needs} contains
     *                                  {@code null}, or a TRANSPORTING trip has no hospital
     */
    public static Assignment restore(String id, String caseId, String resourceId, AssignmentRole role,
                                     AssignmentStatus status, Instant assignedAt, String hospitalId,
                                     Set<Capability> needs, Instant statusSince, Instant contactLostAt) {
        return new Assignment(id, caseId, resourceId, role, status, assignedAt, hospitalId, needs, statusSince,
                contactLostAt);
    }

    // Both ways in (new trip, restored trip) end here, so the checks live in one place.
    private Assignment(String id, String caseId, String resourceId, AssignmentRole role,
                       AssignmentStatus status, Instant assignedAt, String hospitalId, Set<Capability> needs,
                       Instant statusSince, Instant contactLostAt) {
        if (id == null || id.isBlank()) {
            throw new IllegalArgumentException("id is required");
        }
        if (caseId == null || caseId.isBlank()) {
            throw new IllegalArgumentException("caseId is required");
        }
        if (resourceId == null || resourceId.isBlank()) {
            throw new IllegalArgumentException("resourceId is required");
        }
        if (role == null) {
            throw new IllegalArgumentException("role is required");
        }
        if (status == null) {
            throw new IllegalArgumentException("status is required");
        }
        if (assignedAt == null) {
            throw new IllegalArgumentException("assignedAt is required");
        }
        if (statusSince == null) {
            throw new IllegalArgumentException("statusSince is required");
        }
        if (hospitalId != null && hospitalId.isBlank()) {
            throw new IllegalArgumentException("hospitalId cannot be blank");
        }
        requireNoNulls(needs);
        // A damaged stored row fails here, when it is read, not later on the hospital screen.
        if (status == AssignmentStatus.TRANSPORTING && hospitalId == null) {
            throw new IllegalArgumentException("a TRANSPORTING trip needs a hospital");
        }
        this.id = id;
        this.caseId = caseId;
        this.resourceId = resourceId;
        this.role = role;
        this.status = status;
        this.assignedAt = assignedAt;
        this.hospitalId = hospitalId;
        this.needs = Set.copyOf(needs);
        this.statusSince = statusSince;
        this.contactLostAt = contactLostAt;
    }

    // IAE, not the NullPointerException Set.copyOf would throw: bad input in the core is always an IAE.
    private static void requireNoNulls(Set<Capability> needs) {
        if (needs == null) {
            throw new IllegalArgumentException("needs is required (empty means nothing special)");
        }
        for (Capability c : needs) {
            if (c == null) {
                throw new IllegalArgumentException("needs cannot contain null");
            }
        }
    }

    /**
     * Moves the trip to a new status, if the move is allowed. The new status counts from {@code at}, and any
     * "no contact" mark comes off: it described the trip as it was before.
     *
     * @param next the status to move to
     * @param at   when the move happened (passed in, so this class needs no clock)
     * @throws IllegalArgumentException if {@code next} or {@code at} is missing
     * @throws IllegalStateException    if the move is not allowed, or {@code next} is TRANSPORTING (use
     *                                  {@link #startTransport(String, Set, Instant)}); nothing is changed
     * @see AssignmentStatus#canTransitionTo(AssignmentStatus)
     */
    public void transitionTo(AssignmentStatus next, Instant at) {
        if (next == null) {
            throw new IllegalArgumentException("next status is required");
        }
        if (at == null) {
            throw new IllegalArgumentException("at is required");
        }
        if (next == AssignmentStatus.TRANSPORTING) {
            throw new IllegalStateException("Use startTransport: a transport needs a hospital");
        }
        if (!status.canTransitionTo(next)) {
            throw new IllegalStateException("Cannot go from " + status + " to " + next);
        }
        status = next;
        statusSince = at;
        contactLostAt = null;
    }

    /**
     * Turns the main response into a first responder, because a more capable unit is needed.
     * <p>
     * The trip keeps going; only its role changes, once, from PRIMARY to SUPPORT.
     *
     * @throws IllegalStateException if the trip is not PRIMARY, has ended, or is carrying the patient; nothing is
     *                               changed
     */
    public void demoteToSupport() {
        if (role != AssignmentRole.PRIMARY) {
            throw new IllegalStateException("Trip " + id + " is already " + role);
        }
        if (status.isTerminal()) {
            throw new IllegalStateException("Trip " + id + " has already ended (" + status + ")");
        }
        if (status == AssignmentStatus.TRANSPORTING) {
            throw new IllegalStateException("Trip " + id + " is carrying the patient");
        }
        role = AssignmentRole.SUPPORT;
    }

    /**
     * The backup takes the case over: BACKUP to PRIMARY. The trip keeps its status and any "no contact" mark.
     *
     * @throws IllegalStateException if the trip is not BACKUP, or is not ASSIGNED, EN_ROUTE or ARRIVED; nothing is
     *                               changed
     */
    public void promoteToPrimary() {
        if (role != AssignmentRole.BACKUP) {
            throw new IllegalStateException("Trip " + id + " is " + role + ", not the backup");
        }
        if (status != AssignmentStatus.ASSIGNED && status != AssignmentStatus.EN_ROUTE
                && status != AssignmentStatus.ARRIVED) {
            throw new IllegalStateException("Trip " + id + " cannot take over when " + status);
        }
        role = AssignmentRole.PRIMARY;
    }

    /**
     * The main response hands the case to the backup: PRIMARY to BACKUP. The trip keeps its status and any
     * "no contact" mark.
     *
     * @throws IllegalStateException if the trip is not PRIMARY, or is not ASSIGNED or EN_ROUTE; nothing is changed
     */
    public void demoteToBackup() {
        if (role != AssignmentRole.PRIMARY) {
            throw new IllegalStateException("Trip " + id + " is " + role + ", not the main response");
        }
        if (status != AssignmentStatus.ASSIGNED && status != AssignmentStatus.EN_ROUTE) {
            throw new IllegalStateException("Trip " + id + " cannot become the backup when " + status);
        }
        role = AssignmentRole.BACKUP;
    }

    /**
     * The crew sets off for a hospital with the patient: ARRIVED to TRANSPORTING. The trip records where to and
     * what the patient needs, for the hospital's pre-alert.
     *
     * @param hospitalId the hospital the patient is taken to; never blank
     * @param needs      the specialist services the patient needs; empty means nothing special
     * @param at         when transport started
     * @throws IllegalArgumentException if {@code hospitalId} is blank, {@code needs} is missing or contains
     *                                  {@code null}, or {@code at} is missing
     * @throws IllegalStateException    if this is not the main (PRIMARY) trip or it is not ARRIVED; nothing is
     *                                  changed
     */
    public void startTransport(String hospitalId, Set<Capability> needs, Instant at) {
        if (hospitalId == null || hospitalId.isBlank()) {
            throw new IllegalArgumentException("hospitalId is required");
        }
        requireNoNulls(needs);
        if (at == null) {
            throw new IllegalArgumentException("at is required");
        }
        if (role != AssignmentRole.PRIMARY) {
            throw new IllegalStateException("Only the main unit transports; trip " + id + " is " + role);
        }
        if (!status.canTransitionTo(AssignmentStatus.TRANSPORTING)) {
            throw new IllegalStateException("Cannot go from " + status + " to TRANSPORTING");
        }
        status = AssignmentStatus.TRANSPORTING;
        statusSince = at;
        contactLostAt = null;
        this.hospitalId = hospitalId;
        this.needs = Set.copyOf(needs);
    }

    /**
     * Marks the trip "no contact": the unit on its way has gone quiet or stopped moving.
     *
     * @param at when that was noticed
     * @throws IllegalArgumentException if {@code at} is missing
     * @throws IllegalStateException    if the trip is not EN_ROUTE or is already marked; nothing is changed
     */
    public void loseContact(Instant at) {
        if (at == null) {
            throw new IllegalArgumentException("at is required");
        }
        if (status != AssignmentStatus.EN_ROUTE) {
            throw new IllegalStateException("Only a trip on its way can lose contact; trip " + id + " is " + status);
        }
        if (contactLostAt != null) {
            throw new IllegalStateException("Trip " + id + " is already marked no contact");
        }
        contactLostAt = at;
    }

    /**
     * Takes the "no contact" mark off: the unit is heard again and moving.
     *
     * @throws IllegalStateException if the trip is not marked
     */
    public void regainContact() {
        if (contactLostAt == null) {
            throw new IllegalStateException("Trip " + id + " is not marked no contact");
        }
        contactLostAt = null;
    }

    public String id()                { return id; }
    public String caseId()            { return caseId; }
    public String resourceId()        { return resourceId; }
    public AssignmentRole role()      { return role; }
    public Instant assignedAt()       { return assignedAt; }
    public AssignmentStatus status()  { return status; }

    /** When the trip entered its current status; for a new trip, when it was assigned. */
    public Instant statusSince()      { return statusSince; }

    /** When the trip was marked "no contact"; empty while the unit is in contact. */
    public Optional<Instant> contactLostAt() { return Optional.ofNullable(contactLostAt); }

    /** The hospital the patient is (or was) taken to; empty if the trip never went to TRANSPORTING. */
    public Optional<String> hospitalId() { return Optional.ofNullable(hospitalId); }

    /** What the crew said the patient needs when transport started (an unmodifiable set); empty before that. */
    public Set<Capability> needs() { return needs; }
}