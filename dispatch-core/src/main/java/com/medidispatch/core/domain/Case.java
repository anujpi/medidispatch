package com.medidispatch.core.domain;

import java.time.Instant;

/**
 * One episode of a patient needing attention, from the first alert until it is closed.
 * <p>
 * A patient has at most one open case at a time. The case carries the current {@link RiskBand}, which
 * can change while it is open (the patient gets worse or better), and its {@link CaseStatus}. Status
 * changes go through {@link #transitionTo(CaseStatus)}, which refuses illegal moves.
 * <p>
 * A case the patient asked for themselves ({@link #askedForHelp()}, the app's help button) is never stood down by
 * a calm reading: a person who feels wrong may still read normal.
 */
public class Case {
    private final String id;
    private final String patientId;
    private CaseStatus status;
    private RiskBand band;
    private final Instant openedAt;
    private boolean askedForHelp;
    private Location helpLocation;

    /**
     * Creates a case in {@link CaseStatus#MONITORING}.
     *
     * @param id        unique case id; never blank
     * @param patientId the patient this case is about; never blank
     * @param band      the starting urgency
     * @param openedAt  when the case was opened; among cases of the same band, older ones are served first
     * @throws IllegalArgumentException if an id is blank or any argument is missing
     */
    public Case(String id,String patientId,RiskBand band,Instant openedAt){
        if (id == null || id.isBlank()) {
            throw new IllegalArgumentException("id is required");
        }
        if (patientId == null || patientId.isBlank()) {
            throw new IllegalArgumentException("patientId is required");
        }
        if (band == null) {
            throw new IllegalArgumentException("band is required");
        }
        if (openedAt == null) {
            throw new IllegalArgumentException("openedAt is required");
        }
        this.id = id;
        this.patientId = patientId;
        this.band = band;
        this.openedAt = openedAt;
        this.status = CaseStatus.MONITORING;
    }

    /**
     * Rebuilds a case that already exists (read back from storage), in the status it was saved in.
     * <p>
     * For storage adapters only. The constructor always starts in MONITORING and
     * {@link #transitionTo(CaseStatus)} only allows legal moves, so a CLOSED or CANCELLED case could never be
     * rebuilt through them. From then on the restored case obeys every rule as usual.
     *
     * @param id        unique case id; never blank
     * @param patientId the patient this case is about; never blank
     * @param status    its saved status
     * @param band      its saved urgency
     * @param openedAt  when it was opened
     * @return the rebuilt case
     * @throws IllegalArgumentException if an id is blank or any argument is missing
     */
    public static Case restore(String id, String patientId, CaseStatus status, RiskBand band, Instant openedAt) {
        if (status == null) {
            throw new IllegalArgumentException("status is required");
        }
        Case c = new Case(id, patientId, band, openedAt);
        c.status = status;
        return c;
    }

    /**
     * Like {@link #restore(String, String, CaseStatus, RiskBand, Instant)}, with whether the patient asked for help.
     *
     * @param askedForHelp the patient pressed the help button for this case
     * @return the rebuilt case
     */
    public static Case restore(String id, String patientId, CaseStatus status, RiskBand band, Instant openedAt,
                               boolean askedForHelp) {
        Case c = restore(id, patientId, status, band, openedAt);
        c.askedForHelp = askedForHelp;
        return c;
    }

    /**
     * Like the six-argument restore, with where help was asked from.
     *
     * @param helpLocation the place help was asked from, or null for none
     * @return the rebuilt case
     */
    public static Case restore(String id, String patientId, CaseStatus status, RiskBand band, Instant openedAt,
                               boolean askedForHelp, Location helpLocation) {
        Case c = restore(id, patientId, status, band, openedAt, askedForHelp);
        c.helpLocation = helpLocation;
        return c;
    }

    /**
     * The patient asked for help for this case (the app's help button). It stays marked until the case ends.
     *
     * @throws IllegalStateException if the case is already closed or cancelled
     */
    public void markAskedForHelp() {
        if (status.isTerminal()) {
            throw new IllegalStateException("Case " + id + " is " + status + ", nobody can ask for help on it");
        }
        askedForHelp = true;
    }

    /**
     * Moves the case to a new status, if the move is allowed.
     *
     * @param next the status to move to
     * @throws IllegalArgumentException if {@code next} is missing
     * @throws IllegalStateException    if the move is not allowed; the status is left unchanged
     * @see CaseStatus#canTransitionTo(CaseStatus)
     */
    public void transitionTo(CaseStatus next){
        if (next == null) {
            throw new IllegalArgumentException("next status is required");
        }
        if (!status.canTransitionTo(next)) {
            throw new IllegalStateException("Cannot go from " + status + " to " + next);
        }
        status = next;
    }
    /**
     * Changes the urgency band. Allowed while the case is open, including while a unit is responding.
     *
     * @param newBand the new band
     * @throws IllegalArgumentException if {@code newBand} is missing
     * @throws IllegalStateException    if the case is already closed or cancelled
     */
    public void updateBand(RiskBand newBand){
        if (newBand == null) {
            throw new IllegalArgumentException("band is required");
        }
        if (status.isTerminal()) {
            throw new IllegalStateException("Case " + id + " is " + status + ", its band can't change");
        }
        band = newBand;
    }
    public String id()          { return id; }
    public String patientId()   { return patientId; }
    public CaseStatus status()  { return status; }
    public RiskBand band()      { return band; }
    public Instant openedAt()   { return openedAt; }
    /** @return true if the patient asked for help themselves; such a case is never stood down by a reading */
    public boolean askedForHelp() { return askedForHelp; }

    /**
     * Where help was asked from (the phone's position), if the patient said; empty means the patient's saved home.
     * Kept on the case, so asking for help never rewrites the patient's home.
     *
     * @return the place for this case, or empty
     */
    public java.util.Optional<Location> helpLocation() { return java.util.Optional.ofNullable(helpLocation); }

    /**
     * Sets where help should be sent for this case.
     *
     * @param where the place; must not be null
     * @throws IllegalArgumentException if {@code where} is missing
     */
    public void setHelpLocation(Location where) {
        if (where == null) {
            throw new IllegalArgumentException("where is required");
        }
        helpLocation = where;
    }

    /**
     * Where a unit should go for this case: the place help was asked from, else the patient's home.
     *
     * @param patient the case's patient
     * @return the place to send units to
     */
    public Location whereIs(Patient patient) {
        return helpLocation != null ? helpLocation : patient.location();
    }

}
