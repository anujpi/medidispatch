package com.medidispatch.service.api;

import com.medidispatch.core.domain.VitalsReading;
import com.medidispatch.service.CaseInfo;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.HelpInfo;
import com.medidispatch.service.MedicalRecord;
import com.medidispatch.service.News2Info;
import com.medidispatch.service.NotFoundException;
import com.medidispatch.service.PatientInfo;
import com.medidispatch.service.ReadingResult;
import com.medidispatch.service.SelfReadings;
import com.medidispatch.service.auth.Access;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * HTTP endpoints for the patient side: registering patients, their vitals readings and their cases.
 *
 * <p>{@code @RestController} tells Spring that every method answers an HTTP request and that the returned object
 * is written to the response as JSON. Like every controller here, it only translates: all decisions are made by
 * {@link DispatchService}, and errors are turned into status codes by {@link ApiErrors}.
 */
@RestController
@RequestMapping("/api")
public class PatientController {

    private final DispatchService service;
    private final SelfReadings readings;

    private final Access access;

    /**
     * @param service  the front door to the engine
     * @param readings the readings members type in, and their sleep
     * @param access   who may also see the contact details with a case
     */
    public PatientController(DispatchService service, SelfReadings readings, Access access) {
        this.access = access;
        this.service = service;
        this.readings = readings;
    }

    /**
     * {@code GET /api/patients/{id}/readings?days=30}: readings the patient took with a meter, newest first. 400 for
     * days outside 1 to 90.
     *
     * @param id   the patient
     * @param days how far back; 30 if not given
     * @return the readings
     */
    @PreAuthorize("@access.patient(#id, 'readings')")
    @GetMapping("/patients/{id}/readings")
    public List<SelfReadings.ReadingInfo> selfReadings(@PathVariable String id,
                                                       @RequestParam(defaultValue = "30") int days) {
        return readings.of(id, days);
    }

    /**
     * {@code GET /api/patients/{id}/readings/{rid}/photo}: the photo of the meter. 404 if there is none.
     *
     * @param id  the patient
     * @param rid the reading
     * @return the JPEG
     */
    @PreAuthorize("@access.patient(#id, 'reading photo')")
    @GetMapping(path = "/patients/{id}/readings/{rid}/photo", produces = "image/jpeg")
    public byte[] readingPhoto(@PathVariable String id, @PathVariable String rid) {
        return readings.photo(id, rid).orElseThrow(() -> new NotFoundException("No photo for reading " + rid));
    }

    /**
     * {@code GET /api/patients/{id}/sleep?days=14}: the patient's sleep check-ins, newest first. 400 for days
     * outside 1 to 90.
     *
     * @param id   the patient
     * @param days how far back; 14 if not given
     * @return the check-ins
     */
    @PreAuthorize("@access.patient(#id, 'sleep')")
    @GetMapping("/patients/{id}/sleep")
    public List<SelfReadings.SleepInfo> sleep(@PathVariable String id, @RequestParam(defaultValue = "14") int days) {
        return readings.sleepOf(id, days);
    }

    /**
     * {@code POST /api/patients}: registers a patient. 201 Created, 409 if the id exists, 400 if the body is bad.
     *
     * @param request the id and home position
     */
    @PreAuthorize("@access.operator('register a patient')")
    @PostMapping("/patients")
    @ResponseStatus(HttpStatus.CREATED)
    public void register(@RequestBody PatientRequest request) {
        service.registerPatient(request.toPatient());
    }

    /**
     * {@code GET /api/patients/{id}}: the patient's full record, including the emergency contact. 200 or 404.
     *
     * @param id the patient
     * @return the patient
     */
    // ponytail: personal data with no login in front of it yet (BACKLOG: access control, the security piece).
    @PreAuthorize("@access.patient(#id, 'details')")
    @GetMapping("/patients/{id}")
    public PatientInfo find(@PathVariable String id) {
        return service.findPatient(id).orElseThrow(() -> new NotFoundException("Patient " + id + " not found"));
    }

    /**
     * {@code GET /api/patients/{id}/vitals?hours=6}: the patient's readings over the last hours, oldest first (the
     * trend lines on the patient file). 404 for an unknown patient, 400 for hours outside 1 to 72.
     *
     * @param id    the patient
     * @param hours how far back; 6 if not given
     * @return the readings
     */
    // ponytail: health data with no login in front of it yet, like the record above (the security piece).
    @PreAuthorize("@access.patient(#id, 'vitals')")
    @GetMapping("/patients/{id}/vitals")
    public List<VitalsReading> vitals(@PathVariable String id, @RequestParam(defaultValue = "6") int hours) {
        return service.vitalsOf(id, hours);
    }

    /**
     * {@code GET /api/patients/{id}/record}: the medical record (empty lists if none). 404 for an unknown patient.
     *
     * @param id the patient
     * @return the record
     */
    // ponytail: health data with no login in front of it yet (the security piece).
    @PreAuthorize("@access.patient(#id, 'record')")
    @GetMapping("/patients/{id}/record")
    public MedicalRecord record(@PathVariable String id) {
        return service.recordOf(id);
    }

    /**
     * {@code PUT /api/patients/{id}/record}: replaces the whole medical record; safe to repeat. 400 for an invalid
     * record, 404 for an unknown patient.
     *
     * @param id     the patient
     * @param record the new record
     * @return the record as stored
     */
    @PreAuthorize("@access.operator('change a medical record')")
    @PutMapping("/patients/{id}/record")
    public MedicalRecord saveRecord(@PathVariable String id, @RequestBody MedicalRecord record) {
        return service.saveRecord(id, record);
    }

    /**
     * {@code GET /api/patients/{id}/news2}: NEWS2 for the newest reading. 404 for an unknown patient or one with
     * no readings yet.
     *
     * @param id the patient
     * @return the score, band, factors, SpO2 scale and reading time
     */
    @PreAuthorize("@access.patient(#id, 'news2')")
    @GetMapping("/patients/{id}/news2")
    public News2Info news2(@PathVariable String id) {
        return service.news2Of(id);
    }

    /**
     * {@code GET /api/patients/{id}/case}: the patient's open case. 404 when there is none (or no such patient).
     *
     * @param id the patient
     * @return the open case
     */
    @PreAuthorize("@access.patient(#id, 'case')")
    @GetMapping("/patients/{id}/case")
    public CaseInfo openCase(@PathVariable String id) {
        return service.openCaseOf(id).orElseThrow(() -> new NotFoundException("Patient " + id + " has no open case"));
    }

    /**
     * {@code POST /api/readings}: one vitals reading from a patient's device.
     *
     * <p>Always 200 when the body is valid, even if the reading was ignored: the outcome (ACCEPTED, DUPLICATE,
     * TOO_OLD...) is in the body. A device that sends the same reading twice gets DUPLICATE, not an error, so it
     * never retries something that cannot succeed. 400 only for a body that is not a valid reading.
     *
     * @param reading the reading; the JSON field names are the {@link VitalsReading} record's
     * @return what happened to it, and the patient's open case if any
     */
    @PreAuthorize("@access.reading(#reading.patientId())")
    @PostMapping("/readings")
    public ReadingResult submit(@RequestBody VitalsReading reading) {
        return service.submitReading(reading);
    }

    /**
     * {@code GET /api/patients/{id}/help}: the patient's own screen (SEC2b): is help coming, what kind, how far, to
     * which hospital. 404 when they have no open case (all is well), or for an unknown patient.
     *
     * @param id the patient
     * @return their open case as they should see it
     */
    @PreAuthorize("@access.patient(#id, 'help')")
    @GetMapping("/patients/{id}/help")
    public ResponseEntity<HelpInfo> help(@PathVariable String id) {
        return ResponseEntity.of(service.helpFor(id));
    }

    /**
     * {@code GET /api/cases/{id}}: one case. 404 if there is none. The patient's address and phone are included only
     * for the control room and the crew whose active trip is this case.
     *
     * @param id the case
     * @return the case
     */
    @PreAuthorize("@access.caseOf(#id)")
    @GetMapping("/cases/{id}")
    public CaseInfo findCase(@PathVariable String id) {
        CaseInfo found = service.findCase(id)
                .orElseThrow(() -> new NotFoundException("Case " + id + " not found"));
        if (!access.seesContact(id)) {
            return found;
        }
        return service.withContact(found);
    }
}
