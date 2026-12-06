package com.medidispatch.service.api;

import com.medidispatch.service.Circle;
import com.medidispatch.service.auth.Caller;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * My people (step 4), for the signed-in member: invite someone by phone, answer invites, see the people connected to
 * you (each cut to what they share) and choose what you share with each. Every endpoint is the member's own.
 */
@RestController
@RequestMapping("/api/me")
@PreAuthorize("hasRole('PATIENT')")
public class PeopleController {

    private final Circle circle;

    /**
     * @param circle the connections
     */
    public PeopleController(Circle circle) {
        this.circle = circle;
    }

    /**
     * Body of {@code POST /api/me/invites}.
     *
     * @param phone     their number
     * @param location  share your location with them; missing means no
     * @param record    share your medical record; missing means no
     * @param insurance share your insurance; missing means no
     */
    public record InviteRequest(String phone, Boolean location, Boolean record, Boolean insurance) {}

    /**
     * {@code POST /api/me/invites {"phone": "98450 22222", "location": true, "record": false, "insurance": false}}:
     * 201 with the invite; 400 for a bad or your own number; 409 if already connected or invited, or at a limit.
     *
     * @param request whom, and what you share with them
     * @return the invite
     */
    @PostMapping("/invites")
    @ResponseStatus(HttpStatus.CREATED)
    public Circle.Invite invite(@RequestBody InviteRequest request) {
        return circle.invite(Caller.current().patientId(), request.phone(),
                new Circle.Sharing(Boolean.TRUE.equals(request.location()), Boolean.TRUE.equals(request.record()),
                        Boolean.TRUE.equals(request.insurance())));
    }

    /**
     * {@code GET /api/me/invites}: the invites you sent that are still waiting, and those sent to your number.
     *
     * @return both lists
     */
    @GetMapping("/invites")
    public Circle.Invites invites() {
        Caller c = Caller.current();
        return circle.invites(c.patientId(), c.phone());
    }

    /**
     * {@code POST /api/me/invites/{id}/accept {"location": true, "record": false, "insurance": false}}: 204, you
     * are connected; 404 if there is no such invite to your number.
     *
     * @param id   the invite
     * @param back what you share in return
     */
    @PostMapping("/invites/{id}/accept")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void accept(@PathVariable String id, @RequestBody Circle.Sharing back) {
        Caller c = Caller.current();
        circle.accept(c.patientId(), c.phone(), id, back);
    }

    /**
     * {@code DELETE /api/me/invites/{id}}: decline an invite to you, or withdraw one you sent. 204 or 404.
     *
     * @param id the invite
     */
    @DeleteMapping("/invites/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void decline(@PathVariable String id) {
        Caller c = Caller.current();
        circle.decline(c.patientId(), c.phone(), id);
    }

    /**
     * {@code GET /api/me/people}: everyone connected to you, with their help, latest readings and (if shared) place.
     *
     * @return the people
     */
    @GetMapping("/people")
    public List<Circle.Person> people() {
        return circle.people(Caller.current().patientId());
    }

    /**
     * {@code GET /api/me/people/{id}}: one person, with their record and insurance if they share them. 404 if not
     * connected. Logged.
     *
     * @param id the person
     * @return what you may see of them
     */
    @GetMapping("/people/{id}")
    public Circle.Person person(@PathVariable String id) {
        return circle.person(Caller.current(), id);
    }

    /**
     * {@code PUT /api/me/people/{id}/sharing {"location": true, "record": true, "insurance": false}}: what you share
     * with them. 204 or 404.
     *
     * @param id      the person
     * @param sharing your choices
     */
    @PutMapping("/people/{id}/sharing")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void sharing(@PathVariable String id, @RequestBody Circle.Sharing sharing) {
        circle.setSharing(Caller.current().patientId(), id, sharing);
    }

    /**
     * {@code DELETE /api/me/people/{id}}: ends the connection for both of you. 204 or 404.
     *
     * @param id the person
     */
    @DeleteMapping("/people/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable String id) {
        circle.remove(Caller.current().patientId(), id);
    }
}
