package com.medidispatch.service.api;

import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.Location;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.HelpInfo;
import com.medidispatch.service.Members;
import com.medidispatch.service.auth.Caller;
import com.medidispatch.service.auth.Identity;
import com.medidispatch.service.auth.Role;
import com.medidispatch.service.auth.TokenIssuer;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * The signed-in member's own account (A1): make it, set the emergency contact, see the bands; and (step 2) ask for
 * help from the app, or call it off.
 */
@RestController
@RequestMapping("/api")
public class MeController {

    private final Members members;
    private final TokenIssuer tokens;
    private final DispatchService service;

    /**
     * @param members the accounts
     * @param tokens  makes the new member's token
     * @param service the dispatch service, for asking for help
     */
    public MeController(Members members, TokenIssuer tokens, DispatchService service) {
        this.members = members;
        this.tokens = tokens;
        this.service = service;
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
     * 400 for a bad body; 409 if the phone already has an account.
     *
     * @param request the "About you" answers
     * @return the new token, with the new patient id
     */
    @PreAuthorize("hasRole('NEWCOMER')")
    @PostMapping("/me")
    @ResponseStatus(HttpStatus.CREATED)
    public TokenIssuer.Token create(@RequestBody SignUpRequest request) {
        String phone = Caller.current().phone();
        String id = members.create(request.toPatient(phone), request.toRecord(), request.toExtras());
        return tokens.issue(new Identity(phone, Role.PATIENT, null, null, id));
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
