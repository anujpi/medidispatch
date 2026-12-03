package com.medidispatch.service.persistence;

import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.service.MedicalRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The medical record on a real Postgres: the whole record survives the JSON round trip, a new patient reads as an
 * empty record, and the record and the patient adapter never overwrite each other's columns.
 */
class JdbcMedicalRecordsTest {

    private static final Location HOME = new Location(12.925, 77.5938);

    private JdbcPatientRepository patients;
    private JdbcMedicalRecords records;

    @BeforeEach
    void onePatient() {
        TestDatabase.reset();
        patients = new JdbcPatientRepository(TestDatabase.jdbc());
        records = new JdbcMedicalRecords(TestDatabase.jdbc(), JsonMapper.builder().build());
        patients.save(new Patient("p1", HOME));
    }

    private static MedicalRecord asha() {
        return new MedicalRecord("B+", false,
                List.of(new MedicalRecord.Allergy("Penicillin", "Rash, 2014")),
                List.of(new MedicalRecord.Condition("High blood pressure", 2016),
                        new MedicalRecord.Condition("Type 2 diabetes", 2019)),
                List.of(new MedicalRecord.Medicine("Metformin", "500 mg", "Twice a day"),
                        new MedicalRecord.Medicine("Amlodipine", "5 mg", null)),
                List.of(new MedicalRecord.Report("ECG, 12-lead", LocalDate.of(2026, 11, 14), "Sinus rhythm")));
    }

    @Test
    void aNewPatientHasAnEmptyRecord() {
        assertEquals(Optional.of(MedicalRecord.empty()), records.find("p1"));
        assertEquals(Optional.empty(), records.find("nobody"));
    }

    @Test
    void theWholeRecordSurvivesTheRoundTrip() {
        records.save("p1", asha());

        assertEquals(asha(), records.find("p1").orElseThrow());
    }

    @Test
    void savingAgainReplacesTheRecord() {
        records.save("p1", asha());
        MedicalRecord fewer = new MedicalRecord(null, false, null, null, null, null);

        records.save("p1", fewer);

        assertEquals(MedicalRecord.empty(), records.find("p1").orElseThrow());
    }

    @Test
    void theRecordAndThePatientAdapterKeepToTheirOwnColumns() {
        records.save("p1", asha());
        Patient p = patients.findById("p1").orElseThrow();
        p.setSpo2TargetLowered(true);

        patients.save(p);                                         // must not wipe the record

        MedicalRecord after = records.find("p1").orElseThrow();
        assertTrue(after.spo2TargetLowered());                    // read from the patient's column
        assertEquals("B+", after.bloodGroup());
        assertEquals(asha().allergies(), after.allergies());

        records.save("p1", asha());                               // asha() says false: the record never writes the flag
        assertTrue(patients.findById("p1").orElseThrow().spo2TargetLowered());
    }

    @Test
    void aRecordForAPatientWhoDoesNotExistIsRefused() {
        assertThrows(IllegalStateException.class, () -> records.save("nobody", asha()));
    }
}
