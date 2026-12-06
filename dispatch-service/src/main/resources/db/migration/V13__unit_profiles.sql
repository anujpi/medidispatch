-- Who and what a unit is, for the control room's hover card: the vehicle, the people on board, the equipment, and
-- the connecting line that rings the crew through a switchboard. Dispatch never reads any of it.

ALTER TABLE units
    -- vehicle number, staff and equipment as ONE document, always read and written whole (like the medical record)
    ADD COLUMN profile      jsonb NOT NULL DEFAULT '{}',
    -- the number people call instead of a personal phone; NULL until one is given
    ADD COLUMN connect_line text;

-- One line rings one unit, so no two units may share it.
CREATE UNIQUE INDEX one_unit_per_line ON units (connect_line) WHERE connect_line IS NOT NULL;
