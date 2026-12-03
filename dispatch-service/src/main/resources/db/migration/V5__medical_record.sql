-- V5: the medical record.
-- spo2_target_lowered: a clinician prescribed an oxygen target of 88-92% (NEWS2 then uses SpO2 scale 2). The engine
--   reads it, so it is a real column, owned by JdbcPatientRepository.
-- blood_group and medical_record (allergies, conditions, medicines, reports as one JSON document): only people read
--   them, always whole, never across patients, so one jsonb column instead of four tables. Owned by
--   JdbcMedicalRecords; JdbcPatientRepository never writes them (and the other way round).
ALTER TABLE patients
    ADD COLUMN spo2_target_lowered boolean NOT NULL DEFAULT false,
    ADD COLUMN blood_group text CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    ADD COLUMN medical_record jsonb NOT NULL DEFAULT '{}'::jsonb;
