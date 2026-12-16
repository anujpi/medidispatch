package com.medidispatch.service.api;

import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.MealTiming;
import com.medidispatch.core.domain.ReadingKind;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.HelpInfo;
import com.medidispatch.service.Members;
import com.medidispatch.service.SelfReadings;
import com.medidispatch.service.auth.Caller;
import com.medidispatch.service.auth.Identity;
import com.medidispatch.service.auth.Role;
import com.medidispatch.service.auth.TokenIssuer;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * The signed-in member's own account (A1): make it, set the emergency contact, see the bands; and (step 2) ask for
 * help from the app, or call it off; and (step 3) add readings taken with a meter, and how they slept.
 */
@RestController
@RequestMapping("/api")
public class MeController {

    private final Members members;
    private final TokenIssuer tokens;
    private final DispatchService service;
    private final SelfReadings readings;

    /** the biggest meter photo taken; the app shrinks photos well under this */
    static final int MAX_PHOTO_BYTES = 2 * 1024 * 1024;

    /**
     * @param members  the accounts
     * @param tokens   makes the new member's token
     * @param service  the dispatch service, for asking for help
     * @param readings the readings members type in
     */
    public MeController(Members members, TokenIssuer tokens, DispatchService service, SelfReadings readings) {
        this.members = members;
        this.tokens = tokens;
        this.service = service;
        this.readings = readings;
    }

    /**
     * Body of {@code POST /api/me/readings}.
     *
     * @param kind    what was measured
     * @param value   the number (the upper one for blood pressure)
     * @param second  the lower blood pressure, or null
     * @param timing  for blood sugar, or null
     * @param takenAt when; null means now
     */
    public record ReadingRequest(ReadingKind kind, Double value, Double second, MealTiming timing, Instant takenAt) {}

    /**
     * Body of {@code PUT /api/me/sleep}.
     *
     * @param day     the morning it is about, in the phone's own date
     * @param quality 1 (badly) to 5 (great)
     * @param hours   hours slept
     */
    public record SleepRequest(LocalDate day, int quality, double hours) {}

    /**
     * {@code POST /api/me/readings {"kind": "BLOOD_SUGAR", "value": 118, "timing": "FASTING"}}: the member adds a
     * reading from their meter. 201 with the saved reading; 400 for a value out of range or a bad time. It never
     * starts a dispatch: the app tells them what to do when a value is dangerous.
     *
     * @param request the reading
     * @return the saved reading
     */
    @PreAuthorize("hasRole('PATIENT')")
    @PostMapping("/me/readings")
    @ResponseStatus(HttpStatus.CREATED)
    public SelfReadings.ReadingInfo addReading(@RequestBody ReadingRequest request) {
        if (request.kind() == null || request.value() == null) {
            throw new IllegalArgumentException("kind and value are required");
        }
        return readings.add(Caller.current().patientId(), request.kind(), request.value(), request.second(),
                request.timing(), request.takenAt());
    }

    /**
     * {@code PUT /api/me/readings/{id}/photo} with a JPEG body: a photo of the meter, as proof. 204; 400 if it is
     * not a JPEG or over 2 MB; 404 if the reading isn't theirs.
     *
     * @param id   the reading
     * @param jpeg the photo
     */
    @PreAuthorize("hasRole('PATIENT')")
    @PutMapping(path = "/me/readings/{id}/photo", consumes = "image/jpeg")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void attachPhoto(@PathVariable String id, @RequestBody byte[] jpeg) {
        if (jpeg.length > MAX_PHOTO_BYTES) {
            throw new IllegalArgumentException("The photo must be under 2 MB");
        }
        // every JPEG starts FF D8 FF, whatever the header says
        if (jpeg.length < 3 || (jpeg[0] & 0xFF) != 0xFF || (jpeg[1] & 0xFF) != 0xD8 || (jpeg[2] & 0xFF) != 0xFF) {
            throw new IllegalArgumentException("The photo must be a JPEG");
        }
        readings.attachPhoto(Caller.current().patientId(), id, jpeg);
    }

    /**
     * {@code PUT /api/me/sleep {"day": "2026-12-05", "quality": 4, "hours": 7.5}}: how the member slept (for
     * members without a band). 204; the same day again replaces the answer; 400 for values out of range.
     *
     * @param request the check-in
     */
    @PreAuthorize("hasRole('PATIENT')")
    @PutMapping("/me/sleep")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void sleep(@RequestBody SleepRequest request) {
        readings.checkIn(Caller.current().patientId(), request.day(), request.quality(), request.hours());
    }

    /**
     * Body of {@code POST /api/me/help}: where the patient is now, from the phone; both missing (location off) sends
     * help to their saved position.
     *
     * @param latitude  -90 to 90, or null
     * @param longitude -180 to 180, or null
     */
    public record HelpRequest(Double latitude, Double longitude) {
        /** @throws IllegalArgumentException if only one of the two is given, or one is out of range (400) */
        public HelpRequest {
            if ((latitude == null) != (longitude == null)) {
                throw new IllegalArgumentException("send both latitude and longitude, or neither");
            }
            if (latitude != null) {
                new Location(latitude, longitude);
            }
        }

        Location where() {
            return latitude == null ? null : new Location(latitude, longitude);
        }
    }

    /**
     * {@code POST /api/me/help {"latitude": 12.93, "longitude": 77.62}}: the member asks for help (the help button,
     * after its countdown). 201 with their case as they see it; safe to repeat. The body may be empty.
     *
     * @param request where they are, or null
     * @return the case
     */
    @PreAuthorize("hasRole('PATIENT')")
    @PostMapping("/me/help")
    @ResponseStatus(HttpStatus.CREATED)
    public HelpInfo askForHelp(@RequestBody(required = false) HelpRequest request) {
        return service.askForHelp(Caller.current().patientId(), request == null ? null : request.where());
    }

    /**
     * {@code DELETE /api/me/help}: the member is okay and calls their help off. 204; 404 with no open request; 409
     * once the crew is with them.
     */
    @PreAuthorize("hasRole('PATIENT')")
    @DeleteMapping("/me/help")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancelHelp() {
        service.cancelMyHelp(Caller.current().patientId());
    }

    /**
     * {@code POST /api/me}: a newcomer makes their account. 201 with a PATIENT token that replaces the newcomer's;
     * 400 for a bad body; 409 if the phone already has an account. "Keep me signed in", ticked when the code was
     * sent, carries over to this token.
     *
     * @param request the "About you" answers
     * @param jwt     the newcomer's token
     * @return the new token, with the new patient id
     */
    @PreAuthorize("hasRole('NEWCOMER')")
    @PostMapping("/me")
    @ResponseStatus(HttpStatus.CREATED)
    public TokenIssuer.Token create(@RequestBody SignUpRequest request, @AuthenticationPrincipal Jwt jwt) {
        String phone = Caller.current().phone();
        String id = members.create(request.toPatient(phone), request.toRecord(), request.toExtras());
        boolean remember = jwt != null && Boolean.TRUE.equals(jwt.getClaimAsBoolean("remember"));
        return tokens.issue(new Identity(phone, Role.PATIENT, null, null, id), remember,
                jwt == null ? null : jwt.getClaimAsString("via"));
    }

    /**
     * {@code PUT /api/me/emergency-contact {"name": "Priya Rao", "phone": "+91 98450 22222"}}: whom to call when the
     * member asks for help. 204; 400 for a bad name or phone.
     *
     * @param contact whom to call
     */
    @PreAuthorize("hasRole('PATIENT')")
    @PutMapping("/me/emergency-contact")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void emergencyContact(@RequestBody Contact contact) {
        members.setEmergencyContact(Caller.current().patientId(), contact);
    }

    /**
     * {@code GET /api/bands}: every band, approved ones first. Anyone signed in, newcomers included (the band screen
     * comes during sign-up).
     *
     * @return the bands
     */
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/bands")
    public List<Members.BandModel> bands() {
        return members.bands();
    }
}
