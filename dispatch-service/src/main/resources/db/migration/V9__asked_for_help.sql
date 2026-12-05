-- Step 2 of the member app: a patient can ask for help from the app. Such a case is never stood down by a calm
-- reading (a person who feels wrong may still read normal), so the flag is kept with the case.
ALTER TABLE cases ADD COLUMN asked_for_help boolean NOT NULL DEFAULT false;
