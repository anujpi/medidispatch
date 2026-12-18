-- Where help was asked from (the phone's position) lives on the case, so asking for help never rewrites the
-- patient's saved home. Both columns are NULL, or both are set.
ALTER TABLE cases ADD COLUMN help_lat double precision, ADD COLUMN help_lon double precision,
    ADD CONSTRAINT help_location_complete CHECK ((help_lat IS NULL) = (help_lon IS NULL));
