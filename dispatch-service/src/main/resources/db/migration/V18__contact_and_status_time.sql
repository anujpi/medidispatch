-- A2, the "no contact" mark. status_since is when the trip took its current status, so the trip check counts silence
-- from then and not from the last step. contact_lost_at is since when the trip's unit has been out of contact; NULL
-- while in contact. Trips already stored count from the moment their unit was sent.
ALTER TABLE assignments ADD COLUMN status_since timestamptz, ADD COLUMN contact_lost_at timestamptz;
UPDATE assignments SET status_since = assigned_at;
ALTER TABLE assignments ALTER COLUMN status_since SET NOT NULL;
