-- SEC2b: patients sign in with their own phone, and wearables send readings with a device key.

-- The patient's own number (last 10 digits), unique when set; rows without one stay NULL.
ALTER TABLE patients ADD COLUMN phone text;
CREATE UNIQUE INDEX patients_phone ON patients (phone) WHERE phone IS NOT NULL;

-- A paired wearable. Only the SHA-256 of its key is kept: the key itself is shown once, when it is paired.
-- revoked_at set = switched off (a lost watch); last_seen_at = its last accepted reading.
CREATE TABLE devices (
    id           text        PRIMARY KEY,
    patient_id   text        NOT NULL REFERENCES patients (id),
    key_hash     text        NOT NULL UNIQUE,
    created_at   timestamptz NOT NULL,
    last_seen_at timestamptz,
    revoked_at   timestamptz
);

CREATE INDEX devices_by_patient ON devices (patient_id);
