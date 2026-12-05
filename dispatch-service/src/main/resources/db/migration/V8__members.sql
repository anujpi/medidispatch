-- A1: anyone can make an account with their phone. Every member is a patient row; these are the extra things
-- sign-up asks for.
ALTER TABLE patients ADD COLUMN date_of_birth         date;
ALTER TABLE patients ADD COLUMN address_text          text;
ALTER TABLE patients ADD COLUMN insurance_provider    text;
ALTER TABLE patients ADD COLUMN insurance_policy      text;
ALTER TABLE patients ADD COLUMN insurance_valid_until date;
ALTER TABLE patients ADD COLUMN created_at            timestamptz NOT NULL DEFAULT now();

-- The bands people can pick. Only approved ones (tested for accuracy) can be paired; the rest show "Being tested".
-- Approved by hand for now: UPDATE band_models SET approved = true, approved_at = now() WHERE id = '...'.
CREATE TABLE band_models (
    id          text        PRIMARY KEY,
    brand       text        NOT NULL,
    model       text        NOT NULL,
    measures    text[]      NOT NULL,
    approved    boolean     NOT NULL DEFAULT false,
    approved_at timestamptz
);

-- The demo band stands in for the band we will make, so the pairing screen can be shown before any real band passes.
INSERT INTO band_models (id, brand, model, measures, approved, approved_at) VALUES
    ('medidispatch-demo', 'MediDispatch', 'Demo band', ARRAY['HEART_RATE', 'SPO2', 'SLEEP'], true, now());

INSERT INTO band_models (id, brand, model, measures) VALUES
    ('apple-watch',   'Apple',   'Watch Series 9+', ARRAY['HEART_RATE', 'SPO2', 'SLEEP']),
    ('galaxy-watch',  'Samsung', 'Galaxy Watch 6+', ARRAY['HEART_RATE', 'SPO2', 'SLEEP']),
    ('fitbit-charge', 'Fitbit',  'Charge 6',        ARRAY['HEART_RATE', 'SPO2', 'SLEEP']);
