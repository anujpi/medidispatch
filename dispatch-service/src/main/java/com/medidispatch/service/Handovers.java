package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Optional;

/**
 * The crew's handover to the hospital (Step 4), in SBAR order: Situation (what is happening now), Background (the
 * history that matters), Assessment (what the crew found), Recommendation (what the hospital should get ready), plus
 * the treatments given in the ambulance. One per trip; saving again replaces it, so the crew can add to it on the way.
 * <p>
 * Kept beside the engine, not in it: dispatch never reads it. The hospital reads it on its arrivals board.
 */
@Service
public class Handovers {

    /** the most a short field (situation) may hold */
    public static final int SHORT = 500;
    /** the most the other fields may hold */
    public static final int LONG = 1000;

    private final JdbcClient jdbc;
    private final DispatchService service;
    private final Clock clock;

    /**
     * @param jdbc    the database
     * @param service the dispatch service, to check the trip
     * @param clock   what "now" is
     */
    public Handovers(JdbcClient jdbc, DispatchService service, Clock clock) {
        this.jdbc = jdbc;
        this.service = service;
        this.clock = clock;
    }

    /**
     * A handover as the hospital reads it.
     *
     * @param tripId         the trip it belongs to
     * @param situation      what is happening now, in a line or two
     * @param background     the history that matters (may be empty)
     * @param assessment     what the crew found (may be empty)
     * @param recommendation what the hospital should get ready (may be empty)
     * @param treatments     what was given in the ambulance (may be empty)
     * @param writtenAt      when it was last saved
     */
    public record Handover(String tripId, String situation, String background, String assessment,
                           String recommendation, String treatments, Instant writtenAt) {}

    /**
     * Saves the handover for a trip, replacing an earlier one. Only the main unit hands over, and only once it has
     * reached the patient and until the trip ends.
     *
     * @param tripId    the trip
     * @param situation required, at most {@value #SHORT} characters
     * @param background     at most {@value #LONG}; null counts as empty
     * @param assessment     at most {@value #LONG}; null counts as empty
     * @param recommendation at most {@value #LONG}; null counts as empty
     * @param treatments     at most {@value #LONG}; null counts as empty
     * @param writtenBy the crew's phone, for the record
     * @return the saved handover
     * @throws NotFoundException        if there is no such trip
     * @throws IllegalStateException    if the trip is not the main unit's, or not on scene or on the way to hospital
     * @throws IllegalArgumentException if the situation is missing or a field is too long
     */
    public Handover save(String tripId, String situation, String background, String assessment,
                         String recommendation, String treatments, String writtenBy) {
        TripInfo trip = service.findTrip(tripId).orElseThrow(() -> new NotFoundException("Trip " + tripId + " not found"));
        if (trip.role() != AssignmentRole.PRIMARY) {
            throw new IllegalStateException("Only the main unit writes the handover");
        }
        if (trip.status() != AssignmentStatus.ARRIVED && trip.status() != AssignmentStatus.TRANSPORTING) {
            throw new IllegalStateException("A handover is written on scene or on the way to hospital, not while "
                    + trip.status());
        }
        String s = text(situation, SHORT, "situation");
        if (s.isEmpty()) {
            throw new IllegalArgumentException("Say the situation in a line or two");
        }
        String b = text(background, LONG, "background");
        String a = text(assessment, LONG, "assessment");
        String r = text(recommendation, LONG, "recommendation");
        String t = text(treatments, LONG, "treatments");
        Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
        jdbc.sql("""
                INSERT INTO handovers (trip_id, situation, background, assessment, recommendation, treatments,
                                       written_at, written_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (trip_id) DO UPDATE SET situation = excluded.situation, background = excluded.background,
                    assessment = excluded.assessment, recommendation = excluded.recommendation,
                    treatments = excluded.treatments, written_at = excluded.written_at,
                    written_by = excluded.written_by
                """)
                .params(tripId, s, b, a, r, t, now.atOffset(ZoneOffset.UTC), writtenBy)
                .update();
        return new Handover(tripId, s, b, a, r, t, now);
    }

    /**
     * @param tripId the trip
     * @return its handover, or empty if the crew has not written one
     */
    public Optional<Handover> find(String tripId) {
        return jdbc.sql("""
                SELECT situation, background, assessment, recommendation, treatments, written_at
                FROM handovers WHERE trip_id = ?
                """)
                .param(tripId)
                .query((rs, n) -> new Handover(tripId, rs.getString("situation"), rs.getString("background"),
                        rs.getString("assessment"), rs.getString("recommendation"), rs.getString("treatments"),
                        rs.getObject("written_at", OffsetDateTime.class).toInstant()))
                .optional();
    }

    // trimmed, null as empty, refused when too long
    private static String text(String value, int max, String field) {
        String v = value == null ? "" : value.strip();
        if (v.length() > max) {
            throw new IllegalArgumentException("The " + field + " is too long (at most " + max + " characters)");
        }
        return v;
    }
}
