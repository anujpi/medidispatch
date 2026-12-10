package com.medidispatch.core.domain;

import java.util.Optional;

/**
 * A registered, monitored person whose vitals the engine watches.
 * <p>
 * The engine only needs the identity and location. Who the person is ({@link PersonDetails}) and whom to call
 * ({@link #emergencyContact()}) are for the people running the system: the control room and the hospital. Both are
 * optional here, so the in-memory simulator can stay anonymous; the service's API requires the details.
 * Of the medical record, the engine keeps only what changes its decisions: whether a clinician lowered the
 * patient's oxygen target ({@link #spo2TargetLowered()}, which switches NEWS2 to SpO2 scale 2). Allergies,
 * conditions, medicines and reports are for people and live in the service.
 */
public class Patient {
    private final String id;
    private Location location;
    private final PersonDetails details;
    private final Contact emergencyContact;
    private boolean spo2TargetLowered;
    private String phone;

    /**
     * Creates an anonymous patient (no details, no emergency contact).
     *
     * @param id       unique patient id; never blank
     * @param location where the patient is now
     * @throws IllegalArgumentException if the id is blank or either argument is missing
     */
    public Patient(String id, Location location) {
        this(id, location, null, null);
    }

    /**
     * Creates a patient.
     *
     * @param id               unique patient id; never blank
     * @param location         where the patient is now
     * @param details          name, age and sex; {@code null} if unknown
     * @param emergencyContact whom to call (family, a neighbour); {@code null} if none is on file
     * @throws IllegalArgumentException if the id is blank or the location is missing
     */
    public Patient(String id, Location location, PersonDetails details, Contact emergencyContact) {
        if(id == null || id.isBlank()){
            throw new IllegalArgumentException("id is required");
        }
        if(location == null){
            throw new IllegalArgumentException("location is required");
        }
        this.id = id;
        this.location = location;
        this.details = details;
        this.emergencyContact = emergencyContact;
    }
    /**
     * Moves the patient, for example when they travel.
     *
     * @param newLocation the new position
     * @throws IllegalArgumentException if {@code newLocation} is missing
     */
    public void updateLocation(Location newLocation){
        if(newLocation == null){
            throw new IllegalArgumentException("location is required");
        }
        location = newLocation;
    }
    public String id(){ return id; }
    public Location location() { return location ;}

    /** Name, age and sex; empty for an anonymous patient. */
    public Optional<PersonDetails> details() { return Optional.ofNullable(details); }

    /** Below this age a patient is a child: NEWS2 (an adult score) is not used, and they need paediatric care. */
    public static final int CHILD_UNDER = 16;

    /** @return {@code true} if the age on file is under {@link #CHILD_UNDER}; {@code false} when no age is on file */
    public boolean isChild() { return details != null && details.age() < CHILD_UNDER; }

    /** Whom to call about this patient; empty if none is on file. */
    public Optional<Contact> emergencyContact() { return Optional.ofNullable(emergencyContact); }

    /**
     * Whether a clinician prescribed a lowered oxygen target (88 to 92%), as for some patients with chronic lung
     * disease. NEWS2 then scores SpO2 on its scale 2, so the patient's normal 89% is not an alarm.
     *
     * @return true when the lowered target applies; false (scale 1) by default
     */
    public boolean spo2TargetLowered() { return spo2TargetLowered; }

    /**
     * Records the clinician's decision about the oxygen target.
     *
     * @param lowered true for the 88 to 92% target (NEWS2 scale 2), false for the usual one
     */
    public void setSpo2TargetLowered(boolean lowered) { this.spo2TargetLowered = lowered; }

    /** @return the patient's own phone, which they sign in with (SEC2b); empty if not on file */
    public Optional<String> phone() { return Optional.ofNullable(phone); }

    /**
     * @param phone the patient's own phone (the service stores its last 10 digits), or null for none
     * @return this patient, for chaining after the constructor
     */
    public Patient withPhone(String phone) {
        this.phone = phone;
        return this;
    }
}
