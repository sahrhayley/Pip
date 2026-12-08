-- Family-wide chore schedule templates; legacy child-specific assignments are unchanged.
BEGIN;

CREATE TABLE IF NOT EXISTS family_chore_rules (
  family_id uuid NOT NULL REFERENCES families (id),
  chore_id uuid PRIMARY KEY,
  recurrence text NOT NULL CHECK (
    recurrence IN ('once', 'daily', 'weekly', 'custom')
  ),
  starts_on date NOT NULL,
  ends_on date CHECK (ends_on >= starts_on),
  UNIQUE (family_id, chore_id),
  FOREIGN KEY (family_id, chore_id) REFERENCES chores (family_id, id)
);

CREATE TABLE IF NOT EXISTS family_chore_rule_days (
  family_id uuid NOT NULL,
  chore_id uuid NOT NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  PRIMARY KEY (chore_id, weekday),
  FOREIGN KEY (family_id, chore_id) REFERENCES family_chore_rules (family_id, chore_id)
);

ALTER TABLE family_chore_rules ENABLE ROW LEVEL SECURITY;

ALTER TABLE family_chore_rule_days ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON family_chore_rules,
family_chore_rule_days
FROM
  PUBLIC;

COMMIT;
