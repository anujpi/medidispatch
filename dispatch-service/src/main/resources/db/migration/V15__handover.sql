-- Step 4: the crew's handover to the hospital, in SBAR order (situation, background, assessment, recommendation)
-- plus what was given in the ambulance. One per trip, written while on scene or on the way in; saving again
-- replaces it. written_by is the crew phone, for the record.
CREATE TABLE handovers (
    trip_id        text PRIMARY KEY REFERENCES assignments (id),
    situation      text        NOT NULL CHECK (length(situation) BETWEEN 1 AND 500),
    background     text        NOT NULL CHECK (length(background) <= 1000),
    assessment     text        NOT NULL CHECK (length(assessment) <= 1000),
    recommendation text        NOT NULL CHECK (length(recommendation) <= 1000),
    treatments     text        NOT NULL CHECK (length(treatments) <= 1000),
    written_at     timestamptz NOT NULL,
    written_by     text        NOT NULL
);
