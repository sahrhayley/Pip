-- One chore-completion sound per family, picked by a parent.
-- Additive only: existing families get the default and no other data changes.
ALTER TABLE public.families
ADD COLUMN IF NOT EXISTS completion_sound text NOT NULL DEFAULT 'level-up'
  CHECK (completion_sound IN ('ta-da', 'level-up', 'bubble-party', 'woo-hoo'));
