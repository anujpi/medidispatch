package com.medidispatch.service.persistence;

import com.medidispatch.core.domain.AssignmentStatus;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.time.Instant;
import java.util.Optional;

/**
 * Questions about a unit's past trips, for the control room's hover card. Read-only: it never writes, so it owns no
 * columns. Not an engine port: dispatch never looks at history.
 */
public class JdbcUnitHistory {

    /**
     * A trip that ended badly.
     *
     * @param status    FAILED (broke down, lost signal) or TIMED_OUT (the crew never answered)
     * @param startedAt when that trip was given to the unit (trips store no end time)
     */
    public record Problem(AssignmentStatus status, Instant startedAt) {}

    private final JdbcClient jdbc;

    /** @param jdbc Spring's fluent JDBC API over the application's DataSource */
    public JdbcUnitHistory(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * @param unitId the unit
     * @param from   the start of the period, for example midnight today
     * @return how many trips the unit was given since then, whatever became of them
     */
    public int tripsSince(String unitId, Instant from) {
        return jdbc.sql("SELECT count(*) FROM assignments WHERE unit_id = :unit AND assigned_at >= :from")
                .param("unit", unitId)
                .param("from", DbTime.toDb(from))
                .query(Integer.class)
                .single();
    }

    /**
     * @param unitId the unit
     * @param from   how far back to look
     * @return the newest trip since then that FAILED or TIMED_OUT, or empty if none did
     */
    public Optional<Problem> lastProblemSince(String unitId, Instant from) {
        return jdbc.sql("""
                SELECT status, assigned_at FROM assignments
                WHERE unit_id = :unit AND status IN ('FAILED', 'TIMED_OUT') AND assigned_at >= :from
                ORDER BY assigned_at DESC LIMIT 1
                """)
                .param("unit", unitId)
                .param("from", DbTime.toDb(from))
                .query((rs, rowNum) -> new Problem(AssignmentStatus.valueOf(rs.getString("status")),
                        DbTime.fromDb(rs, "assigned_at")))
                .optional();
    }
}
