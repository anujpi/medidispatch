-- V4: whether the patient was on supplemental oxygen when a reading was taken. NEWS2 adds 2 points for it.
-- NULL means "not told" and is read as room air: a wearable at home does not know, a crew in the ambulance does.
-- Old rows keep NULL, which is what they always meant.
ALTER TABLE vitals ADD COLUMN on_oxygen boolean;
