-- SEC2a: who looked at whose medical data, and whether they were let in. MediDispatch keeps the patient's file;
-- hospitals and crews read it from us, and every read (or refusal) leaves a row here.
CREATE TABLE access_log (
    id         bigserial   PRIMARY KEY,
    at         timestamptz NOT NULL,
    phone      text        NOT NULL,
    role       text        NOT NULL,
    patient_id text        NOT NULL,
    what       text        NOT NULL,
    allowed    boolean     NOT NULL
);

-- "who has seen this patient's file", newest first
CREATE INDEX access_log_patient ON access_log (patient_id, at DESC);
