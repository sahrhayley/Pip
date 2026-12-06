-- Shared chores have one active completion per family and scheduled day.
BEGIN;

ALTER TABLE family_chore_rules
ADD COLUMN IF NOT EXISTS shared boolean NOT NULL DEFAULT false;

ALTER TABLE chore_completions
ADD COLUMN IF NOT EXISTS shared_chore_id uuid REFERENCES chores (id);

CREATE OR REPLACE FUNCTION pip_set_shared_chore_completion () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT CASE WHEN r.shared THEN a.chore_id ELSE NULL END INTO NEW.shared_chore_id
 FROM chore_assignments a LEFT JOIN family_chore_rules r ON r.chore_id=a.chore_id AND r.family_id=a.family_id
 WHERE a.id=NEW.assignment_id AND a.family_id=NEW.family_id;
 RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pip_shared_chore_completion ON chore_completions;

CREATE TRIGGER pip_shared_chore_completion BEFORE INSERT
OR
UPDATE OF assignment_id,
family_id,
shared_chore_id ON chore_completions FOR EACH ROW
EXECUTE FUNCTION pip_set_shared_chore_completion ();

CREATE UNIQUE INDEX IF NOT EXISTS pip_shared_chore_one_completion ON chore_completions (family_id, shared_chore_id, occurrence_date)
WHERE
  shared_chore_id IS NOT NULL
  AND status IN ('pending', 'approved');

COMMIT;
