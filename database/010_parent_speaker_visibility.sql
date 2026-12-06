-- Read-aloud visibility belongs to the parent's own account.
BEGIN;

ALTER TABLE parents
ADD COLUMN IF NOT EXISTS show_speaker_buttons boolean NOT NULL DEFAULT true;

COMMIT;
