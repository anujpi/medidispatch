package com.medidispatch.service;

import com.medidispatch.core.domain.MealTiming;
import com.medidispatch.core.domain.ReadingKind;
import com.medidispatch.core.domain.SelfReading;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Readings members take themselves (step 3) and how they slept, for members without a band. Stored only: nothing
 * here starts a dispatch.
 */
@Service
public class SelfReadings {

    /** the furthest back a list can go */
    public static final int MAX_DAYS = 90;
    /** a reading may be dated this far ahead (a phone clock a little fast) */
    static final Duration AHEAD = Duration.ofMinutes(5);
    /** and this far back (typed in later) */
    static final Duration BACK = Duration.ofDays(7);

    private final JdbcClient jdbc;
    private final Clock clock;

    /**
     * @param jdbc  the database
     * @param clock what "now" is
     */
    public SelfReadings(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * A reading as the app shows it.
     *
     * @param id       the reading
     * @param kind     what was measured
     * @param value    the number (the upper one for blood pressure)
     * @param second   the lower blood pressure, or null
     * @param timing   when a blood sugar was taken, or null
     * @param takenAt  when it was measured
     * @param hasPhoto a photo of the meter is attached
     */
    public record ReadingInfo(String id, ReadingKind kind, double value, Double second, MealTiming timing,
                              Instant takenAt, boolean hasPhoto) {}

    /**
     * One night's check-in.
     *
     * @param day     the morning it was answered on
     * @param quality 1 (badly) to 5 (great)
     * @param hours   hours slept
     */
    public record SleepInfo(LocalDate day, int quality, double hours) {}

    /**
     * Saves a reading.
     *
     * @param patientId whose
     * @param kind      what was measured
     * @param value     the number
     * @param second    the lower blood pressure, or null
     * @param timing    for blood sugar, or null
     * @param takenAt   when; null means now
     * @return the saved reading
     * @throws IllegalArgumentException if a value is out of range or the time is in the future or over 7 days ago
     */
    public ReadingInfo add(String patientId, ReadingKind kind, double value, Double second, MealTiming timing,
                           Instant takenAt) {
        Instant now = clock.instant();
        Instant at = takenAt == null ? now : takenAt;
        if (at.isAfter(now.plus(AHEAD))) {
            throw new IllegalArgumentException("The time can't be in the future");
        }
        if (at.isBefore(now.minus(BACK))) {
            throw new IllegalArgumentException("Readings can be added up to 7 days back");
        }
        SelfReading r = new SelfReading("r-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12),
                patientId, kind, value, second, timing, at);
        jdbc.sql("""
                        INSERT INTO self_readings (id, patient_id, kind, value, second, timing, taken_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)""")
                .params(r.id(), r.patientId(), r.kind().name(), r.value(), r.second(),
                        r.timing() == null ? null : r.timing().name(), OffsetDateTime.ofInstant(at, ZoneOffset.UTC))
                .update();
        return new ReadingInfo(r.id(), r.kind(), r.value(), r.second(), r.timing(), r.takenAt(), false);
    }

    /**
     * Attaches (or replaces) the photo of the meter.
     *
     * @param patientId whose reading
     * @param readingId the reading
     * @param jpeg      the photo
     * @throws NotFoundException if the patient has no such reading
     */
    public void attachPhoto(String patientId, String readingId, byte[] jpeg) {
        int changed = jdbc.sql("UPDATE self_readings SET photo = ? WHERE id = ? AND patient_id = ?")
                .params(jpeg, readingId, patientId).update();
        if (changed == 0) {
            throw new NotFoundException("Reading " + readingId + " not found");
        }
    }

    /**
     * @param patientId whose
     * @param readingId the reading
     * @return its photo, if it has one
     */
    public Optional<byte[]> photo(String patientId, String readingId) {
        return jdbc.sql("SELECT photo FROM self_readings WHERE id = ? AND patient_id = ? AND photo IS NOT NULL")
                .params(readingId, patientId).query((rs, n) -> rs.getBytes("photo")).optional();
    }

    /**
     * @param patientId whose
     * @param days      how far back, 1 to 90
     * @return the readings, newest first
     */
    public List<ReadingInfo> of(String patientId, int days) {
        checkDays(days);
        return jdbc.sql("""
                        SELECT id, kind, value, second, timing, taken_at, photo IS NOT NULL AS has_photo
                        FROM self_readings WHERE patient_id = ? AND taken_at >= ? ORDER BY taken_at DESC""")
                .params(patientId, OffsetDateTime.ofInstant(clock.instant().minus(Duration.ofDays(days)), ZoneOffset.UTC))
                .query((rs, n) -> reading(rs)).list();
    }

    /**
     * Saves how the member slept; a second answer for the same day replaces the first.
     *
     * @param patientId whose
     * @param day       the morning it is about; today or up to 7 days back
     * @param quality   1 to 5
     * @param hours     0 to 24
     * @throws IllegalArgumentException for a value out of range or a day too far off
     */
    public void checkIn(String patientId, LocalDate day, int quality, double hours) {
        if (day == null) {
            throw new IllegalArgumentException("day is required");
        }
        if (quality < 1 || quality > 5) {
            throw new IllegalArgumentException("quality must be 1 to 5");
        }
        if (Double.isNaN(hours) || hours < 0 || hours > 24) {
            throw new IllegalArgumentException("hours must be 0 to 24");
        }
        // the phone sends its own date, which can be a day ahead of UTC
        LocalDate today = LocalDate.now(clock);
        if (day.isAfter(today.plusDays(1)) || day.isBefore(today.minusDays(7))) {
            throw new IllegalArgumentException("Sleep can be added for today or up to 7 days back");
        }
        jdbc.sql("""
                        INSERT INTO sleep_checkins (patient_id, day, quality, hours) VALUES (?, ?, ?, ?)
                        ON CONFLICT (patient_id, day) DO UPDATE SET quality = EXCLUDED.quality, hours = EXCLUDED.hours""")
                .params(patientId, day, quality, Math.round(hours * 10) / 10.0).update();
    }

    /**
     * @param patientId whose
     * @param days      how far back, 1 to 90
     * @return the check-ins, newest first
     */
    public List<SleepInfo> sleepOf(String patientId, int days) {
        checkDays(days);
        return jdbc.sql("SELECT day, quality, hours FROM sleep_checkins WHERE patient_id = ? AND day > ? ORDER BY day DESC")
                .params(patientId, LocalDate.now(clock).minusDays(days))
                .query((rs, n) -> new SleepInfo(rs.getObject("day", LocalDate.class), rs.getInt("quality"),
                        rs.getDouble("hours")))
                .list();
    }

    private static void checkDays(int days) {
        if (days < 1 || days > MAX_DAYS) {
            throw new IllegalArgumentException("days must be 1 to " + MAX_DAYS);
        }
    }

    private static ReadingInfo reading(ResultSet rs) throws SQLException {
        String timing = rs.getString("timing");
        double second = rs.getDouble("second");
        Double lower = rs.wasNull() ? null : second;
        return new ReadingInfo(rs.getString("id"), ReadingKind.valueOf(rs.getString("kind")), rs.getDouble("value"),
                lower, timing == null ? null : MealTiming.valueOf(timing),
                rs.getObject("taken_at", OffsetDateTime.class).toInstant(), rs.getBoolean("has_photo"));
    }
}
