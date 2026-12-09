-- Manual bonus chores may be completed several times a day, up to a parent-set limit.
-- Existing chores keep a limit of 1 and existing completions become repeat number 1.
BEGIN;

ALTER TABLE public.chores
ADD COLUMN IF NOT EXISTS daily_limit smallint NOT NULL DEFAULT 1 CHECK (daily_limit BETWEEN 1 AND 5);

ALTER TABLE public.chore_completions
ADD COLUMN IF NOT EXISTS repeat_number smallint NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS pip_completion_one_per_repeat ON public.chore_completions (assignment_id, occurrence_date, repeat_number);

ALTER TABLE public.chore_completions
DROP CONSTRAINT IF EXISTS chore_completions_assignment_id_occurrence_date_key;

COMMIT;
