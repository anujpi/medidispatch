package com.medidispatch.service.auth;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Who looked at whose medical data, and whether they were let in (table access_log, V6). MediDispatch keeps the
 * patient's file and hospitals and crews read it from us; this log is how we can later answer "who has seen Asha's
 * file?". Written for hospital and crew reads, allowed or refused; the control room's own reads are not logged yet
 * (BACKLOG).
 */
@Component
public class AccessLog {

    private final JdbcClient jdbc;
    private final Clock clock;

    /**
     * @param jdbc  the database
     * @param clock the shared clock (the time of each entry)
     */
    public AccessLog(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * @param who       the person reading
     * @param patientId whose data
     * @param what      which part: details, vitals, record, news2, case
     * @param allowed   whether they were let in
     */
    public void record(Caller who, String patientId, String what, boolean allowed) {
        jdbc.sql("INSERT INTO access_log (at, phone, role, patient_id, what, allowed) VALUES (?, ?, ?, ?, ?, ?)")
                .params(Timestamp.from(clock.instant()), who.phone(), who.role().name(), patientId, what, allowed)
                .update();
    }

    /**
     * @param patientId the patient
     * @return every look at their data, newest first
     */
    public List<Entry> forPatient(String patientId) {
        return jdbc.sql("SELECT at, phone, role, what, allowed FROM access_log WHERE patient_id = ? ORDER BY at DESC, id DESC")
                .param(patientId)
                .query((rs, n) -> new Entry(rs.getTimestamp("at").toInstant(), rs.getString("phone"),
                        Role.valueOf(rs.getString("role")), rs.getString("what"), rs.getBoolean("allowed")))
                .list();
    }

    /**
     * One look at a patient's data.
     *
     * @param at      when
     * @param phone   who (their number)
     * @param role    what they are
     * @param what    which part
     * @param allowed whether they were let in
     */
    public record Entry(Instant at, String phone, Role role, String what, boolean allowed) {
    }
}
