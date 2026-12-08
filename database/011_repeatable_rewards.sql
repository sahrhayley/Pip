-- Preserve existing one-time rewards; new prizes may be repeatable.
ALTER TABLE public.prizes
ADD COLUMN IF NOT EXISTS repeatable boolean NOT NULL DEFAULT false;
