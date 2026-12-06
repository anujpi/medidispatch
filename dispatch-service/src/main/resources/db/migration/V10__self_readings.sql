-- Step 3: readings a member took themselves with a meter and typed in. Kept apart from the band's vitals: they never
-- start a dispatch. A photo of the meter can be attached as proof (JPEG, at most 2 MB).
CREATE TABLE self_readings (
    id         text             PRIMARY KEY,
    patient_id text             NOT NULL REFERENCES patients (id),
    kind       text             NOT NULL CHECK (kind IN ('BLOOD_SUGAR', 'BLOOD_PRESSURE', 'PULSE', 'OXYGEN', 'TEMPERATURE')),
    value      double precision NOT NULL,
    second     double precision,
    timing     text             CHECK (timing IN ('FASTING', 'BEFORE_MEAL', 'AFTER_MEAL', 'ANY_TIME')),
    taken_at   timestamptz      NOT NULL,
    photo      bytea,
    created_at timestamptz      NOT NULL DEFAULT now()
);
CREATE INDEX self_readings_patient ON self_readings (patient_id, taken_at DESC);

-- How someone without a band slept: one answer per night, the later answer replaces the earlier.
CREATE TABLE sleep_checkins (
    patient_id text         NOT NULL REFERENCES patients (id),
    day        date         NOT NULL,
    quality    smallint     NOT NULL CHECK (quality BETWEEN 1 AND 5),
    hours      numeric(3,1) NOT NULL CHECK (hours BETWEEN 0 AND 24),
    PRIMARY KEY (patient_id, day)
);
