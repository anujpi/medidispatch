package com.medidispatch.service.api;

import com.medidispatch.core.domain.Contact;
import com.medidispatch.service.Members;
import com.medidispatch.service.auth.Caller;
import com.medidispatch.service.auth.Identity;
import com.medidispatch.service.auth.Role;
import com.medidispatch.service.auth.TokenIssuer;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * The signed-in member's own account (A1): make it, set the emergency contact, see the bands.
 */
@RestController
@RequestMapping("/api")
public class MeController {

    private final Members members;
    private final TokenIssuer tokens;

    /**
     * @param members the accounts
     * @param tokens  makes the new member's token
     */
    public MeController(Members members, TokenIssuer tokens) {
        this.members = members;
        this.tokens = tokens;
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
