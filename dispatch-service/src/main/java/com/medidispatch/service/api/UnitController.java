package com.medidispatch.service.api;

import com.medidispatch.service.CrewBackup;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.NotFoundException;
import com.medidispatch.service.TripInfo;
import com.medidispatch.service.UnitCard;
import com.medidispatch.service.UnitCards;
import com.medidispatch.service.UnitInfo;
import com.medidispatch.service.UnitProfile;
import com.medidispatch.service.auth.Caller;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Optional;

/**
 * HTTP endpoints for units (ambulances, nurses, doctors): registering them, their position, their current trip,
 * and putting them back in service.
 */
@RestController
@RequestMapping("/api/units")
public class UnitController {

    private final DispatchService service;
    private final UnitCards cards;

    /**
     * @param service the front door to the engine
     * @param cards   builds the hover card and stores unit profiles
     */
    public UnitController(DispatchService service, UnitCards cards) {
        this.service = service;
        this.cards = cards;
    }

    /**
     * {@code GET /api/units/{id}/card}: what the control room's hover card shows (staff, vehicle, trip, connecting
     * line, today's trips, the last problem). 404 for an unknown unit. The driver's sign-in phone is added for the control room only.
     *
     * @param id the unit
     * @return the card
     */
    @PreAuthorize("@access.unit(#id)")
    @GetMapping("/{id}/card")
    public UnitCard card(@PathVariable String id) {
        UnitCard card = cards.cardOf(id).orElseThrow(() -> new NotFoundException("Unit " + id + " not found"));
        // the crew's sign-in number goes to the control room only
        if (Caller.current().isOperator()) {
            return card.withDriverPhone(service.driverPhoneOf(id).orElse(null));
        }
        return card;
    }

    /**
     * {@code PUT /api/units/{id}/profile}: replaces a unit's profile (vehicle, staff, equipment, connecting line).
     * 200 with the stored profile; 400 for a bad body; 404 for an unknown unit; 409 if another unit has that line.
     * PUT because it sets the whole profile: sending it twice changes nothing more.
     *
     * @param id      the unit
     * @param profile the whole new profile
     * @return the profile as stored
     */
    @PreAuthorize("@access.operator('change unit profiles')")
    @PutMapping("/{id}/profile")
    public UnitProfile saveProfile(@PathVariable String id, @RequestBody UnitProfile profile) {
        return cards.saveProfile(id, profile);
    }

    /**
     * {@code POST /api/units}: registers a unit. 201 Created with the new unit, 409 if the id exists, 400 if the
     * body is bad.
     *
     * @param request the id, type and position
     * @return the new unit
     */
    @PreAuthorize("@access.operator('register a unit')")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public UnitInfo register(@RequestBody UnitRequest request) {
        return service.registerUnit(request.id(), request.type(), request.position().toLocation(),
                request.baseId(), request.driver());
    }

    /**
     * {@code GET /api/units/{id}}: one unit. 404 if there is none.
     *
     * @param id the unit
     * @return the unit
     */
    @PreAuthorize("@access.unit(#id)")
    @GetMapping("/{id}")
    public UnitInfo find(@PathVariable String id) {
        return service.findUnit(id).orElseThrow(() -> new NotFoundException("Unit " + id + " not found"));
    }

    /**
     * {@code GET /api/units/{id}/trip}: the crew app asks "do I have a job?". 200 with the trip, or
     * 204 No Content when there is none: having no job is normal, not an error. 404 for an unknown unit.
     *
     * <p>{@link ResponseEntity} is used here because the status code depends on the answer; the other methods
     * always succeed with the same code, so a plain return value and {@code @ResponseStatus} are enough there.
     *
     * @param id the unit
     * @return the trip, or an empty 204 response
     */
    @PreAuthorize("@access.unit(#id)")
    @GetMapping("/{id}/trip")
    public ResponseEntity<TripInfo> currentTrip(@PathVariable String id) {
        find(id);
        Optional<TripInfo> trip = service.activeTripOf(id);
        if (trip.isEmpty()) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok(trip.get());
    }

    /**
     * {@code GET /api/units/{id}/backup}: was a second ambulance sent to this crew's patient? 200 with it, or 204 No
     * Content when there is none. 404 for an unknown unit.
     *
     * @param id the crew's unit
     * @return the second ambulance, or an empty 204 response
     */
    @PreAuthorize("@access.unit(#id)")
    @GetMapping("/{id}/backup")
    public ResponseEntity<CrewBackup> backup(@PathVariable String id) {
        find(id);
        Optional<CrewBackup> backup = service.crewBackupOf(id);
        if (backup.isEmpty()) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok(backup.get());
    }

    /**
     * {@code PUT /api/units/{id}/position}: the crew phone reports where the unit is. 204, or 404 for an unknown
     * unit.
     *
     * <p>PUT, not POST: it means "set the position to this", so sending the same request twice has the same
     * result as sending it once. A retry after a lost response is harmless by design.
     *
     * @param id    the unit
     * @param where the position
     */
    @PreAuthorize("@access.unit(#id)")
    @PutMapping("/{id}/position")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reportPosition(@PathVariable String id, @RequestBody Coordinates where) {
        service.reportPosition(id, where.toLocation());
    }

    /**
     * {@code POST /api/units/{id}/back-in-service}: an OFFLINE unit is ready again. 200 with the unit, 404 for an
     * unknown unit, 409 if it is not OFFLINE.
     *
     * @param id the unit
     * @return the updated unit
     */
    @PreAuthorize("@access.unit(#id)")
    @PostMapping("/{id}/back-in-service")
    public UnitInfo backInService(@PathVariable String id) {
        return service.backInService(id);
    }
}
