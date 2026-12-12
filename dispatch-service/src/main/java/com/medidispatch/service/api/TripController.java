package com.medidispatch.service.api;

import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.Handovers;
import com.medidispatch.service.NotFoundException;
import com.medidispatch.service.TripInfo;
import com.medidispatch.service.auth.Caller;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * HTTP endpoints for the crew's steps on a trip: accept, arrive, transport (to hospital), complete; the crew's
 * handover to the hospital; and the hospital's "patient received".
 *
 * <p>The steps are action URLs ({@code POST /api/trips/t-17/accept}) rather than "set the status"
 * ({@code PUT /api/trips/t-17 {"status": "DONE"}}): a trip is a state machine, so the client asks for an action
 * and the server decides whether it is allowed. Each step is safe to repeat (see {@link DispatchService}), so a
 * phone may retry after a lost response.
 */
@RestController
@RequestMapping("/api/trips")
public class TripController {

    private final DispatchService service;
    private final Handovers handovers;

    /**
     * @param service   the front door to the engine
     * @param handovers the crews' handovers to hospitals
     */
    public TripController(DispatchService service, Handovers handovers) {
        this.service = service;
        this.handovers = handovers;
    }

    /**
     * {@code GET /api/trips/{id}}: one trip. 404 if there is none.
     *
     * @param id the trip
     * @return the trip
     */
    @PreAuthorize("@access.trip(#id, false)")
    @GetMapping("/{id}")
    public TripInfo find(@PathVariable String id) {
        return service.findTrip(id).orElseThrow(() -> new NotFoundException("Trip " + id + " not found"));
    }

    /**
     * {@code POST /api/trips/{id}/accept}: the crew is on the way. 200, 404 unknown trip, 409 not allowed now.
     *
     * @param id the trip
     * @return the trip, EN_ROUTE
     */
    @PreAuthorize("@access.trip(#id, true)")
    @PostMapping("/{id}/accept")
    public TripInfo accept(@PathVariable String id) {
        return service.acceptTrip(id);
    }

    /**
     * {@code POST /api/trips/{id}/arrive}: the crew reached the patient. 200, 404 unknown trip, 409 not allowed now.
     *
     * @param id the trip
     * @return the trip, ARRIVED
     */
    @PreAuthorize("@access.trip(#id, true)")
    @PostMapping("/{id}/arrive")
    public TripInfo arrive(@PathVariable String id) {
        return service.arrive(id);
    }

    /**
     * {@code POST /api/trips/{id}/transport}: the crew takes the patient to hospital, with a body such as
     * {@code {"needs": ["STROKE"]}}; the engine picks the hospital. The body may be left out: nothing special is
     * needed. Safe to repeat. 200, 404 unknown trip, 409 not allowed (not the main ambulance, not arrived, or no
     * hospital registered).
     *
     * @param id      the trip
     * @param request what the patient needs; may be absent
     * @return the trip, TRANSPORTING, with its hospital and needs
     */
    @PreAuthorize("@access.trip(#id, true)")
    @PostMapping("/{id}/transport")
    public TripInfo transport(@PathVariable String id, @RequestBody(required = false) TransportRequest request) {
        TransportRequest body = request == null ? new TransportRequest(null) : request;
        return service.startTransport(id, body.needs());
    }

    /**
     * {@code POST /api/trips/{id}/complete}: the crew is done, on scene or after the handover at the hospital; for
     * the main unit this also closes the case. 200, 404 unknown trip, 409 not allowed now.
     *
     * @param id the trip
     * @return the trip, DONE
     */
    @PreAuthorize("@access.trip(#id, true)")
    @PostMapping("/{id}/complete")
    public TripInfo complete(@PathVariable String id) {
        return service.completeTrip(id);
    }

    /**
     * {@code POST /api/trips/{id}/received}: the hospital has the patient. The same as the crew's complete (the trip
     * is DONE, the case closes, the unit is free), asked for from the hospital's side. Safe to repeat. 200, 403 not
     * this hospital's patient, 404 unknown trip, 409 not on its way to hospital.
     *
     * @param id the trip
     * @return the trip, DONE
     */
    @PreAuthorize("@access.received(#id)")
    @PostMapping("/{id}/received")
    public TripInfo received(@PathVariable String id) {
        TripInfo trip = service.findTrip(id).orElseThrow(() -> new NotFoundException("Trip " + id + " not found"));
        if (trip.status() != AssignmentStatus.TRANSPORTING && trip.status() != AssignmentStatus.DONE) {
            throw new IllegalStateException("This patient is not on the way to hospital");
        }
        return service.completeTrip(id);
    }

    /**
     * {@code PUT /api/trips/{id}/handover}: the crew's SBAR handover, written on scene or on the way in; saving again
     * replaces it. 200, 400 no situation or a field too long, 404 unknown trip, 409 not the main unit or not on
     * scene or on the way.
     *
     * @param id      the trip
     * @param request the handover
     * @return the saved handover
     */
    @PreAuthorize("@access.trip(#id, true)")
    @PutMapping("/{id}/handover")
    public Handovers.Handover writeHandover(@PathVariable String id, @RequestBody HandoverRequest request) {
        return handovers.save(id, request.situation(), request.background(), request.assessment(),
                request.recommendation(), request.treatments(), Caller.current().phone());
    }

    /**
     * {@code GET /api/trips/{id}/handover}: the handover, for the crew and the hospital it is heading to. 200, or 204
     * when the crew has not written one yet; 404 unknown trip.
     *
     * @param id the trip
     * @return the handover, or no content
     */
    @PreAuthorize("@access.trip(#id, false)")
    @GetMapping("/{id}/handover")
    public ResponseEntity<Handovers.Handover> readHandover(@PathVariable String id) {
        service.findTrip(id).orElseThrow(() -> new NotFoundException("Trip " + id + " not found"));
        return handovers.find(id).map((h) -> ResponseEntity.ok(h)).orElse(ResponseEntity.noContent().build());
    }

    /**
     * The body of {@code PUT /api/trips/{id}/handover}. Only the situation is required.
     *
     * @param situation      what is happening now
     * @param background     the history that matters
     * @param assessment     what the crew found
     * @param recommendation what the hospital should get ready
     * @param treatments     what was given in the ambulance
     */
    public record HandoverRequest(String situation, String background, String assessment, String recommendation,
                                  String treatments) {}
}
