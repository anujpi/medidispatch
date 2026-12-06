-- Step 5: one chat per case (the patient, their people, the crew on the way and the control room).
-- seq orders the thread and is the cursor a phone polls with (?after=seq). EVENT lines are written by the app
-- itself when a unit is sent, arrives, and so on; they have no sender.
CREATE TABLE chat_messages (
    seq     bigserial PRIMARY KEY,
    case_id text        NOT NULL REFERENCES cases (id),
    at      timestamptz NOT NULL,
    kind    text        NOT NULL CHECK (kind IN ('TEXT', 'EVENT')),
    sender  text,
    name    text        NOT NULL,
    role    text        NOT NULL CHECK (role IN ('PATIENT', 'CREW', 'CIRCLE', 'CONTROL', 'SYSTEM')),
    urgent  boolean     NOT NULL DEFAULT false,
    text    text        NOT NULL CHECK (length(text) BETWEEN 1 AND 500)
);

-- reading a thread from a cursor
CREATE INDEX chat_messages_case ON chat_messages (case_id, seq);
-- "at most 20 messages a minute" counts one sender's recent rows
CREATE INDEX chat_messages_sender ON chat_messages (case_id, sender, at);
