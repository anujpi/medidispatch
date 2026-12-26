-- A3, the backup unit. A second unit sent beside a crew that stays out of contact has the role BACKUP. V1's column
-- CHECK got Postgres's automatic name, assignments_role_check; both steps are one ALTER TABLE, so there is never a
-- moment without the rule.
ALTER TABLE assignments
    DROP CONSTRAINT assignments_role_check,
    ADD CONSTRAINT assignments_role_check CHECK (role IN ('PRIMARY', 'SUPPORT', 'BACKUP'));
