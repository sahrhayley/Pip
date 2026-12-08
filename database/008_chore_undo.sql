-- Undo retains the original credit, reversing it with a linked ledger adjustment.
BEGIN;

ALTER TABLE chore_completions
DROP CONSTRAINT IF EXISTS chore_completions_status_check;

ALTER TABLE chore_completions
ADD CONSTRAINT chore_completions_status_check CHECK (
  status IN ('pending', 'approved', 'rejected', 'undone')
);

ALTER TABLE reward_transactions
ADD COLUMN IF NOT EXISTS chore_adjustment_completion_id uuid;

ALTER TABLE reward_transactions
ADD CONSTRAINT reward_chore_adjustment_completion_fk FOREIGN KEY (
  family_id,
  chore_adjustment_completion_id,
  child_id,
  currency_id
) REFERENCES chore_completions (family_id, id, child_id, currency_id);

ALTER TABLE reward_transactions
ADD CONSTRAINT reward_chore_adjustment_kind CHECK (
  chore_adjustment_completion_id IS NULL
  OR kind = 'adjustment'
);

CREATE INDEX IF NOT EXISTS reward_chore_adjustment_idx ON reward_transactions (chore_adjustment_completion_id)
WHERE
  chore_adjustment_completion_id IS NOT NULL;

CREATE OR REPLACE VIEW public.reward_balances
WITH
  (security_invoker = true) AS
SELECT
  family_id,
  child_id,
  currency_id,
  sum(amount)::bigint AS balance,
  coalesce(
    sum(amount) FILTER (
      WHERE
        kind IN ('chore', 'bonus')
        OR chore_adjustment_completion_id IS NOT NULL
    ),
    0
  )::bigint AS lifetime_earned
FROM
  public.reward_transactions
GROUP BY
  family_id,
  child_id,
  currency_id;

COMMIT;
