package com.medidispatch.core.engine;

import com.medidispatch.core.domain.*;
import com.medidispatch.core.event.CaseBandChanged;
import com.medidispatch.core.event.CaseStatusChanged;
import com.medidispatch.core.event.DomainEvent;
import com.medidispatch.core.port.CaseQueue;
import com.medidispatch.core.port.CaseRepository;
import com.medidispatch.core.port.EventPublisher;

import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Turns risk assessments into cases and keeps each case's status and place in the queue correct.
 * <p>
 * A patient at {@link RiskBand#MEDIUM} or worse gets an ALERTED case in the queue; a patient who recovers
 * before help is sent goes back to MONITORING and leaves the queue; a band change re-ranks a waiting case.
 * While a unit is responding, only the band is updated. Every change is saved first, then the events
 * collected along the way are published, and nothing is published when nothing changed.
 */
public class CaseManager {
    private final CaseRepository cases;
    private final CaseQueue queue;
    private final EventPublisher publisher;
    private final Clock clock;

    /**
     * Creates the manager.
     *
     * @param cases     where cases are stored
     * @param queue     the queue of cases waiting for a unit
     * @param publisher where changes are announced
     * @param clock     source of case-opening and event times
     * @throws IllegalArgumentException if any argument is missing
     */
    public CaseManager(CaseRepository cases, CaseQueue queue, EventPublisher publisher, Clock clock) {
        if (cases == null || queue == null || publisher == null || clock == null) {
            throw new IllegalArgumentException("cases, queue, publisher and clock are required");
        }
        this.cases = cases;
        this.queue = queue;
        this.publisher = publisher;
        this.clock = clock;
    }

    /**
     * Applies a new risk assessment to the patient's case.
     * <ul>
     *   <li>No open case and MEDIUM or worse: opens an ALERTED case and queues it.</li>
     *   <li>No open case and LOW: nothing happens.</li>
     *   <li>MONITORING and now MEDIUM or worse: alerts the case and queues it.</li>
     *   <li>ALERTED: re-queues it with the new band, or back to MONITORING and out of the queue if LOW (unless the
     *       patient asked for help: then a lower band is ignored, see {@link #askForHelp}).</li>
     *   <li>RESPONDING or STABILISED: only the band is updated.</li>
     * </ul>
     *
     * @param assessment the latest assessment
     * @return the patient's case, or empty if there is none and the patient does not need one
     * @throws IllegalArgumentException if {@code assessment} is missing
     */
    public Optional<Case> handle(RiskAssessment assessment) {
        if (assessment == null) {
            throw new IllegalArgumentException("assessment is required");
        }
        RiskBand band = assessment.band();
        List<DomainEvent> events = new ArrayList<>();
        Optional<Case> existing = cases.findOpenByPatientId(assessment.patientId());

        if (existing.isEmpty()) {
            if (!needsAlert(band)) {
                return Optional.empty();
            }
            Case c = new Case(UUID.randomUUID().toString(), assessment.patientId(), band, clock.instant());
            changeStatus(c, CaseStatus.ALERTED, events);
            cases.save(c);
            queue.enqueue(c);
            publishAll(events);
            return Optional.of(c);
        }

        Case c = existing.get();
        if (c.askedForHelp() && band.compareTo(c.band()) < 0) {
            return Optional.of(c);                    // asked for help: a calmer reading never stands it down
        }
        changeBand(c, band, events);
        switch (c.status()) {
            case MONITORING -> {
                if (needsAlert(band)) {
                    changeStatus(c, CaseStatus.ALERTED, events);
                    queue.enqueue(c);
                }
            }
            case ALERTED -> {
                if (needsAlert(band)) {
                    queue.enqueue(c);
                } else {
                    changeStatus(c, CaseStatus.MONITORING, events);
                    queue.remove(c.id());
                }
            }
            default -> { }
        }
        cases.save(c);
        publishAll(events);
        return Optional.of(c);
    }

    /**
     * The patient asked for help themselves (the app's help button, after its countdown). With no open case, opens
     * an ALERTED case at {@code band} and queues it. With one, marks it as asked for, raises its band to
     * {@code band} if it was lower, and alerts and queues it if it was only being watched. From now on readings can
     * raise the case's band but never lower it or stand it down.
     *
     * <p>Safe to repeat: pressing help again changes nothing more.
     *
     * @param patientId the patient
     * @param band      how urgent a request for help is (the service uses HIGH: any ambulance)
     * @return the patient's case
     * @throws IllegalArgumentException if an argument is missing
     */
    public Case askForHelp(String patientId, RiskBand band) {
        return askForHelp(patientId, band, null);
    }

    /**
     * Like {@link #askForHelp(String, RiskBand)}, with where the patient is now. The place is kept on the case, so
     * help goes there and the patient's saved home is left alone.
     *
     * @param patientId the patient
     * @param band      how urgent a request for help is
     * @param where     where the patient is (the phone's position), or null to use their saved home
     * @return the patient's case
     * @throws IllegalArgumentException if the patient or band is missing
     */
    public Case askForHelp(String patientId, RiskBand band, Location where) {
        if (patientId == null || patientId.isBlank() || band == null) {
            throw new IllegalArgumentException("patientId and band are required");
        }
        List<DomainEvent> events = new ArrayList<>();
        Optional<Case> existing = cases.findOpenByPatientId(patientId);
        Case c;
        if (existing.isEmpty()) {
            c = new Case(UUID.randomUUID().toString(), patientId, band, clock.instant());
            changeStatus(c, CaseStatus.ALERTED, events);
            c.markAskedForHelp();
            if (where != null) {
                c.setHelpLocation(where);
            }
            cases.save(c);
            queue.enqueue(c);
        } else {
            c = existing.get();
            c.markAskedForHelp();
            if (where != null) {
                c.setHelpLocation(where);
            }
            if (c.band().compareTo(band) < 0) {
                changeBand(c, band, events);
            }
            if (c.status() == CaseStatus.MONITORING) {
                changeStatus(c, CaseStatus.ALERTED, events);
            }
            cases.save(c);
            if (c.status() == CaseStatus.ALERTED) {
                queue.enqueue(c);                     // re-ranked with its new band
            }
        }
        publishAll(events);
        return c;
    }

    /**
     * A unit was assigned to the case: ALERTED to RESPONDING. Call it with every new main-response (PRIMARY)
     * assignment; a first responder does not change the case's status.
     *
     * @param assignment the new trip
     * @throws IllegalArgumentException if {@code assignment} is missing
     * @throws IllegalStateException    if the case does not exist or the move is not allowed
     */
    public void onAssigned(Assignment assignment) {
        if (assignment == null) {
            throw new IllegalArgumentException("assignment is required");
        }
        move(assignment.caseId(), CaseStatus.RESPONDING);
    }

    /**
     * The patient is being taken to a hospital: RESPONDING to TRANSPORTING. Normally called through
     * {@link TransportCoordinator#start}. While TRANSPORTING, new readings only update the band: the case is not
     * requeued, upgraded or preempted.
     *
     * @param caseId the case
     * @throws IllegalStateException if there is no such case or it is not RESPONDING
     */
    public void onTransporting(String caseId) {
        move(caseId, CaseStatus.TRANSPORTING);
    }

    /**
     * The patient was stabilised: on scene (RESPONDING to STABILISED) or handed over at the hospital (TRANSPORTING
     * to STABILISED).
     *
     * @param caseId the case
     * @throws IllegalStateException if the case does not exist or the move is not allowed
     */
    public void onStabilised(String caseId) {
        move(caseId, CaseStatus.STABILISED);
    }

    /**
     * The episode is over: STABILISED to CLOSED. The patient can get a new case later.
     *
     * @param caseId the case
     * @throws IllegalStateException if the case does not exist or the move is not allowed
     */
    public void close(String caseId) {
        move(caseId, CaseStatus.CLOSED);
    }

    /**
     * The case is called off by a dispatcher: to CANCELLED, and out of the queue if it was waiting there. The case
     * never changes again; a new reading that still needs help opens a new case. Normally called through
     * {@link OperatorOverrides#cancelCase}, which ends the case's trips first.
     *
     * @param caseId the case
     * @throws IllegalStateException if the case does not exist or cannot be cancelled from its status
     */
    public void cancel(String caseId) {
        move(caseId, CaseStatus.CANCELLED);
        queue.remove(caseId);
    }
    /**
     * The case lost its unit (timeout, failure or preemption): RESPONDING to ALERTED, and back in the queue
     * so another unit is sent. The case keeps its original opening time, so it keeps its place in line.
     * Normally called through {@link ResponseRecovery}, which ends the trip first.
     *
     * @param caseId the case
     * @throws IllegalStateException if the case does not exist or the move is not allowed
     */
    public void onAssignmentLost(String caseId){
        Case c = cases.findById(caseId).orElseThrow(()-> new IllegalStateException("Case" + caseId + " not found"));
        List<DomainEvent> events  = new ArrayList<>();
        changeStatus(c,CaseStatus.ALERTED,events);
        if (!needsAlert(c.band()) && !c.askedForHelp()) {
            // the patient improved while the unit was lost: nobody needs to be sent, so park the case (a queued case
            // whose plan sends no unit would throw in the dispatch loop)
            changeStatus(c, CaseStatus.MONITORING, events);
            cases.save(c);
            publishAll(events);
            return;
        }
        cases.save(c);
        queue.enqueue(c);
        publishAll(events);
    }

    private void move(String caseId, CaseStatus next) {
        Case c = cases.findById(caseId)
                .orElseThrow(() -> new IllegalStateException("Case " + caseId + " not found"));
        List<DomainEvent> events = new ArrayList<>();
        changeStatus(c, next, events);
        cases.save(c);
        publishAll(events);
    }

    // changes the status and records the event; the event is published later, after everything is saved
    private void changeStatus(Case c, CaseStatus next, List<DomainEvent> events) {
        CaseStatus from = c.status();
        c.transitionTo(next);
        events.add(new CaseStatusChanged(c.id(), c.patientId(), from, next, clock.instant()));
    }

    private void changeBand(Case c, RiskBand next, List<DomainEvent> events) {
        RiskBand from = c.band();
        if (from == next) {
            return;                                   // nothing changed, so there is nothing to announce
        }
        c.updateBand(next);
        events.add(new CaseBandChanged(c.id(), c.patientId(), from, next, clock.instant()));
    }

    private void publishAll(List<DomainEvent> events) {
        for (DomainEvent event : events) {
            publisher.publish(event);
        }
    }

    private boolean needsAlert(RiskBand band) {
        return band.compareTo(RiskBand.MEDIUM) >= 0;
    }
}