-- A children's hospital takes only patients who need paediatric care, so the chooser never sends an adult there.
ALTER TABLE facilities ADD COLUMN children_only boolean NOT NULL DEFAULT false;
ALTER TABLE facilities ADD CONSTRAINT children_only_is_paediatric
    CHECK (NOT children_only OR (kind = 'HOSPITAL' AND 'PAEDIATRIC' = ANY (capabilities)));

-- The demo city's children's hospital was registered before this column; registering again is refused (409).
UPDATE facilities SET children_only = true WHERE id = 'blr-h-malleshwaram' AND 'PAEDIATRIC' = ANY (capabilities);
