-- Step 4, My people: members connect to the people who look out for them. An invite goes to a phone number (which
-- may have no account yet); accepting it makes two shares rows, one per direction, each with its owner's choices.
-- Vitals, a call for help and the phone number are always shared inside a connection; these three are chosen.
CREATE TABLE invites (
    id           text        PRIMARY KEY,
    from_patient text        NOT NULL REFERENCES patients (id),
    phone        text        NOT NULL,
    location     boolean     NOT NULL,
    record       boolean     NOT NULL,
    insurance    boolean     NOT NULL,
    status       text        NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invites_phone ON invites (phone) WHERE status = 'PENDING';
CREATE INDEX invites_from ON invites (from_patient, created_at DESC);

-- What from_patient lets to_patient see.
CREATE TABLE shares (
    from_patient text        NOT NULL REFERENCES patients (id),
    to_patient   text        NOT NULL REFERENCES patients (id),
    location     boolean     NOT NULL,
    record       boolean     NOT NULL,
    insurance    boolean     NOT NULL,
    since        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (from_patient, to_patient),
    CHECK (from_patient <> to_patient)
);
CREATE INDEX shares_to ON shares (to_patient);
