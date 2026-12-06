-- Per-profile button sound loudness, independent of speech and celebrations.
BEGIN;

ALTER TABLE parents
ADD COLUMN IF NOT EXISTS button_volume smallint NOT NULL DEFAULT 50 CHECK (button_volume BETWEEN 0 AND 100);

ALTER TABLE children
ADD COLUMN IF NOT EXISTS button_volume smallint NOT NULL DEFAULT 50 CHECK (button_volume BETWEEN 0 AND 100);

COMMIT;
