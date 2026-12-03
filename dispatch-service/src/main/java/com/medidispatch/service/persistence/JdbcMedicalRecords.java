package com.medidispatch.service.persistence;

import com.medidispatch.service.MedicalRecord;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;

import java.sql.Types;
import java.util.List;
import java.util.Optional;

/**
 * The medical record on Postgres: {@code patients.blood_group} and the four lists as one JSON document in
 * {@code patients.medical_record} (jsonb). Not an engine port: the engine only needs the oxygen target, which
 * {@link JdbcPatientRepository} stores.
 *
 * <p>Column ownership: this class writes only {@code blood_group} and {@code medical_record}; it READS
 * {@code spo2_target_lowered} to return a whole record, but never writes it (that is the patient adapter's).
 */
public class JdbcMedicalRecords {

    // the JSON document's shape: the four lists, nothing else
    private record Lists(List<MedicalRecord.Allergy> allergies, List<MedicalRecord.Condition> conditions,
                         List<MedicalRecord.Medicine> medicines, List<MedicalRecord.Report> reports) {}

    private final JdbcClient jdbc;
    private final JsonMapper json;

    /**
     * @param jdbc Spring's fluent JDBC API over the application's DataSource
     * @param json turns the lists into JSON and back (Jackson 3, the one Spring Boot uses)
     */
    public JdbcMedicalRecords(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /**
     * @param patientId the patient
     * @return their record (empty lists if nobody filled it in), or empty if there is no such patient
     */
    public Optional<MedicalRecord> find(String patientId) {
        return jdbc.sql("""
                SELECT blood_group, spo2_target_lowered, medical_record::text AS lists
                FROM patients WHERE id = :id
                """)
                .param("id", patientId)
                .query((rs, rowNum) -> {
                    Lists lists = json.readValue(rs.getString("lists"), Lists.class);
                    return new MedicalRecord(rs.getString("blood_group"), rs.getBoolean("spo2_target_lowered"),
                            lists.allergies(), lists.conditions(), lists.medicines(), lists.reports());
                })
                .optional();
    }

    /**
     * Replaces the patient's blood group and lists. The oxygen target is stored by the patient adapter.
     *
     * @param patientId the patient, who must exist
     * @param record    the whole new record
     * @throws IllegalStateException if there is no such patient
     */
    public void save(String patientId, MedicalRecord record) {
        Lists lists = new Lists(record.allergies(), record.conditions(), record.medicines(), record.reports());
        int changed = jdbc.sql("""
                UPDATE patients SET blood_group = :bloodGroup, medical_record = CAST(:lists AS jsonb)
                WHERE id = :id
                """)
                .param("bloodGroup", record.bloodGroup(), Types.VARCHAR)
                .param("lists", json.writeValueAsString(lists))
                .param("id", patientId)
                .update();
        if (changed == 0) {
            throw new IllegalStateException("Patient " + patientId + " must be saved before their record");
        }
    }
}
