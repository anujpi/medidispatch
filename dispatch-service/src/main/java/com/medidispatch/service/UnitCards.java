package com.medidispatch.service;

import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.service.UnitProfile.StaffMember;
import com.medidispatch.service.UnitProfile.StaffRole;
import com.medidispatch.service.persistence.JdbcUnitHistory;
import com.medidispatch.service.persistence.JdbcUnitProfiles;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

/**
 * Builds the control room's hover card for a unit and stores unit profiles.
 *
 * <p>It reads the live unit and its trip through {@link DispatchService} (so it sees what the engine sees), and the
 * profile and history straight from their own tables. It does not take the engine's lock for the profile: that
 * lives in columns the engine never writes ({@code units.profile}, {@code units.connect_line}), so the two cannot
 * overwrite each other. The card is assembled from a few separate reads, so on a busy second it can mix a trip that
 * just ended with the unit's new status; for a hover card that is fine.
 */
@Service
public class UnitCards {

    /** "Today" is a Bangalore day, whatever the server's time zone. */
    static final ZoneId BANGALORE = ZoneId.of("Asia/Kolkata");
    /** How far back the card looks for a failed or timed-out trip. */
    static final Duration PROBLEM_WINDOW = Duration.ofDays(30);

    private final DispatchService service;
    private final JdbcUnitProfiles profiles;
    private final JdbcUnitHistory history;
    private final Clock clock;

    /**
     * @param service  the front door to the engine (the unit, its trip, the case and the facilities)
     * @param profiles the units' profiles
     * @param history  the units' past trips
     * @param clock    the engine's clock, for "today" and the 30-day window
     */
    public UnitCards(DispatchService service, JdbcUnitProfiles profiles, JdbcUnitHistory history, Clock clock) {
        this.service = service;
        this.profiles = profiles;
        this.history = history;
        this.clock = clock;
    }

    /**
     * @param unitId the unit
     * @return its hover card, or empty if there is no such unit
     */
    public Optional<UnitCard> cardOf(String unitId) {
        Optional<UnitInfo> found = service.findUnit(unitId);
        if (found.isEmpty()) {
            return Optional.empty();
        }
        UnitInfo u = found.get();
        UnitProfile profile = profiles.find(unitId).orElse(UnitProfile.empty());

        String baseName = null;
        if (u.baseId() != null) {
            Optional<FacilityInfo> base = service.findFacility(u.baseId());
            if (base.isPresent()) {
                baseName = base.get().name();
            }
        }

        List<StaffMember> staff = profile.staff();
        if (staff.isEmpty() && u.driverName() != null) {
            staff = List.of(new StaffMember(u.driverName(), roleOf(u.type()), null));
        }

        Instant now = clock.instant();
        Instant midnight = LocalDate.ofInstant(now, BANGALORE).atStartOfDay(BANGALORE).toInstant();
        return Optional.of(new UnitCard(u.id(), u.type(), u.status(), u.latitude(), u.longitude(), u.lastSeenAt(),
                u.baseId(), baseName, profile.vehicleNumber(), profile.connectLine(), staff, profile.equipment(),
                tripOf(unitId), history.tripsSince(unitId, midnight),
                history.lastProblemSince(unitId, now.minus(PROBLEM_WINDOW)).orElse(null), null));
    }

    /**
     * Replaces a unit's whole profile, its connecting line included.
     *
     * @param unitId  the unit
     * @param profile the new profile
     * @return the profile as stored
     * @throws NotFoundException     if there is no such unit (404)
     * @throws IllegalStateException if another unit already has this connecting line (409)
     */
    public UnitProfile saveProfile(String unitId, UnitProfile profile) {
        if (service.findUnit(unitId).isEmpty()) {
            throw new NotFoundException("Unit " + unitId + " not found");
        }
        try {
            profiles.save(unitId, profile);
        } catch (DuplicateKeyException e) {
            throw new IllegalStateException("The line " + profile.connectLine() + " already rings another unit");
        }
        return profile;
    }

    // the unit's current trip, with the patient's name and the hospital's name filled in
    private UnitCard.Trip tripOf(String unitId) {
        Optional<TripInfo> active = service.activeTripOf(unitId);
        if (active.isEmpty()) {
            return null;
        }
        TripInfo t = active.get();
        Optional<CaseInfo> c = service.findCase(t.caseId());
        String hospitalName = null;
        if (t.hospitalId() != null) {
            Optional<FacilityInfo> hospital = service.findFacility(t.hospitalId());
            if (hospital.isPresent()) {
                hospitalName = hospital.get().name();
            }
        }
        return new UnitCard.Trip(t.id(), t.role(), t.status(), t.caseId(),
                c.isPresent() ? c.get().patientName() : null, c.isPresent() ? c.get().band() : null, hospitalName);
    }

    // who the "driver" on file is, by the unit's type: a nurse or a doctor travels alone
    private static StaffRole roleOf(ResourceType type) {
        if (type == ResourceType.NURSE) {
            return StaffRole.NURSE;
        }
        if (type == ResourceType.DOCTOR) {
            return StaffRole.DOCTOR;
        }
        return StaffRole.DRIVER;
    }
}
