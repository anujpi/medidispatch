package com.medidispatch.service.persistence;

import com.medidispatch.service.UnitProfile;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;

import java.sql.Types;
import java.util.List;
import java.util.Optional;

/**
 * Unit profiles on Postgres: the connecting line in {@code units.connect_line}, the rest as one JSON document in
 * {@code units.profile} (jsonb). Not an engine port: dispatch never needs any of it.
 *
 * <p>Column ownership: this class writes only {@code profile} and {@code connect_line};
 * {@link JdbcResourceRepository} writes the unit's other columns and never these two.
 */
public class JdbcUnitProfiles {

    // the JSON document's shape: everything except the connecting line, which has its own column
    private record Document(String vehicleNumber, List<UnitProfile.StaffMember> staff, List<String> equipment) {}

    private final JdbcClient jdbc;
    private final JsonMapper json;

    /**
     * @param jdbc Spring's fluent JDBC API over the application's DataSource
     * @param json turns the document into JSON and back (Jackson 3, the one Spring Boot uses)
     */
    public JdbcUnitProfiles(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /**
     * @param unitId the unit
     * @return its profile ({@link UnitProfile#empty()} if nobody filled it in), or empty if there is no such unit
     */
    public Optional<UnitProfile> find(String unitId) {
        return jdbc.sql("SELECT connect_line, profile::text AS document FROM units WHERE id = :id")
                .param("id", unitId)
                .query((rs, rowNum) -> {
                    Document d = json.readValue(rs.getString("document"), Document.class);
                    return new UnitProfile(d.vehicleNumber(), rs.getString("connect_line"), d.staff(), d.equipment());
                })
                .optional();
    }

    /**
     * Replaces the unit's whole profile, its connecting line included.
     *
     * @param unitId  the unit, which must exist
     * @param profile the whole new profile
     * @throws IllegalStateException if there is no such unit
     * @throws org.springframework.dao.DuplicateKeyException if another unit already has this connecting line
     */
    public void save(String unitId, UnitProfile profile) {
        Document d = new Document(profile.vehicleNumber(), profile.staff(), profile.equipment());
        int changed = jdbc.sql("""
                UPDATE units SET connect_line = :line, profile = CAST(:document AS jsonb)
                WHERE id = :id
                """)
                .param("line", profile.connectLine(), Types.VARCHAR)
                .param("document", json.writeValueAsString(d))
                .param("id", unitId)
                .update();
        if (changed == 0) {
            throw new IllegalStateException("Unit " + unitId + " must be saved before its profile");
        }
    }
}
