package com.medidispatch.core.engine;

import com.medidispatch.core.domain.Assignment;
import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.Case;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.port.AssignmentRepository;
import com.medidispatch.core.port.PatientRepository;
import com.medidispatch.core.port.ResourceRepository;
import com.medidispatch.core.response.ResponseDecider;
import com.medidispatch.core.response.ResponsePlan;

/**
 * Makes sure the right unit is coming when a patient gets worse while help is already on the way.
 * <p>
 * A response is chosen when the case opens. If the patient then gets worse (for example MEDIUM, then CRITICAL a
 * minute later), the unit that was sent may no longer be enough: a nurse for a critical patient. In that case the
 * unit's trip becomes a first responder's (PRIMARY to SUPPORT) and keeps going, and the case goes back in the
 * queue so the dispatch loop sends a proper unit. When that unit arrives, the first responder stands down as usual.
 * <p>
 * A backup on the way is cancelled too if its unit is no longer a right one, or if the main unit is demoted; the
 * {@link TripMonitor} sends a suitable one when it is still needed.
 * <p>
 * It only acts when the band went <em>up</em>. A patient who improves keeps the stronger unit: replacing an
 * ambulance with a nurse halfway would only slow things down.
 */
public class ResponseUpgrader {
    private final AssignmentRepository assignments;
    private final ResourceRepository resources;
    private final PatientRepository patients;
    private final ResponseDecider decider;
    private final AssignmentManager assignmentManager;
    private final CaseManager caseManager;

    /**
     * Creates the upgrader.
     *
     * @param assignments       where trips are stored (to find the case's main response)
     * @param resources         where units are stored (to know what kind of unit is coming)
     * @param patients          where the patient comes from (for the response decision)
     * @param decider           decides which units the case needs now
     * @param assignmentManager turns the trip into a first responder's and cancels a backup that no longer fits
     * @param caseManager       puts the case back in the queue for a better unit
     * @throws IllegalArgumentException if any argument is missing
     */
    public ResponseUpgrader(AssignmentRepository assignments,
                            ResourceRepository resources,
                            PatientRepository patients,
                            ResponseDecider decider,
                            AssignmentManager assignmentManager,
                            CaseManager caseManager) {
        if (assignments == null || resources == null || patients == null || decider == null
                || assignmentManager == null || caseManager == null) {
            throw new IllegalArgumentException(
                    "assignments, resources, patients, decider, assignmentManager and caseManager are required");
        }
        this.assignments = assignments;
        this.resources = resources;
        this.patients = patients;
        this.decider = decider;
        this.assignmentManager = assignmentManager;
        this.caseManager = caseManager;
    }

    /**
     * Asks for a better unit if the case got worse and the unit on its way is no longer enough.
     *
     * @param c            the case, with its new band
     * @param previousBand the band the case had before this change
     * @return {@code true} if the current unit became a first responder and the case was queued for a better
     *         unit; {@code false} if nothing needed to change
     * @throws IllegalArgumentException if an argument is missing
     * @throws IllegalStateException    if the patient or the unit on the case's main trip is missing
     */
    public boolean upgradeIfWorse(Case c, RiskBand previousBand) {
        if (c == null || previousBand == null) {
            throw new IllegalArgumentException("case and previousBand are required");
        }
        // only a case that got worse while help is on the way
        if (c.band().compareTo(previousBand) <= 0 || c.status() != CaseStatus.RESPONDING) {
            return false;
        }
        Assignment primary = null;
        for (Assignment a : assignments.findActiveByCaseId(c.id())) {
            if (a.role() == AssignmentRole.PRIMARY) {
                primary = a;
            }
        }
        if (primary == null) {
            return false;
        }
        String unitId = primary.resourceId();
        Patient patient = patients.findById(c.patientId())
                .orElseThrow(() -> new IllegalStateException("Patient " + c.patientId() + " not found"));
        Resource unit = resources.findById(unitId)
                .orElseThrow(() -> new IllegalStateException("Unit " + unitId + " not found"));

        // an ambulance crew that is already with the patient keeps the case: taking its right to transport away
        // mid-treatment would leave the patient with a unit that cannot carry them (ponytail: asking an ALS to join
        // as extra support is not built)
        if (unit.type().canCarryPatient() && primary.status() == AssignmentStatus.ARRIVED) {
            return false;
        }

        ResponsePlan plan = decider.decide(c, patient);
        if (plan.primaryTypes().contains(unit.type())) {
            cancelBackups(c.id(), plan, false);
            return false;                                     // the unit coming is still a right one
        }
        // an ambulance is never swapped for someone who cannot carry the patient: a band that dipped and climbed
        // back (LOW to MEDIUM) would otherwise send it away for a nurse, and then send another
        if (unit.type().canCarryPatient() && !anyCanCarry(plan)) {
            cancelBackups(c.id(), plan, false);
            return false;
        }
        assignmentManager.demoteToSupport(primary.id());      // keeps going, now as a first responder
        cancelBackups(c.id(), plan, true);                    // there is no main unit left to back up
        caseManager.onAssignmentLost(c.id());                 // back in the queue, keeping its place
        return true;
    }

    // a backup of the wrong kind must not take the case over; with all set, every backup goes
    private void cancelBackups(String caseId, ResponsePlan plan, boolean all) {
        for (Assignment a : assignments.findActiveByCaseId(caseId)) {
            if (a.role() != AssignmentRole.BACKUP) {
                continue;
            }
            Resource unit = resources.findById(a.resourceId())
                    .orElseThrow(() -> new IllegalStateException("Unit " + a.resourceId() + " not found"));
            if (all || !plan.primaryTypes().contains(unit.type())) {
                assignmentManager.cancel(a.id());
            }
        }
    }

    private static boolean anyCanCarry(ResponsePlan plan) {
        for (ResourceType type : plan.primaryTypes()) {
            if (type.canCarryPatient()) {
                return true;
            }
        }
        return false;
    }
}
