-- Persist voice preferences per profile without storing audio.
BEGIN;

ALTER TABLE parents
ADD COLUMN IF NOT EXISTS speech_voice text NOT NULL DEFAULT '',
ADD COLUMN IF NOT EXISTS speech_rate real NOT NULL DEFAULT 1 CHECK (speech_rate BETWEEN 0.7 AND 1.3),
ADD COLUMN IF NOT EXISTS speech_pitch real NOT NULL DEFAULT 1 CHECK (speech_pitch BETWEEN 0.7 AND 1.3);

ALTER TABLE children
ADD COLUMN IF NOT EXISTS speech_voice text NOT NULL DEFAULT '',
ADD COLUMN IF NOT EXISTS speech_rate real NOT NULL DEFAULT 1 CHECK (speech_rate BETWEEN 0.7 AND 1.3),
ADD COLUMN IF NOT EXISTS speech_pitch real NOT NULL DEFAULT 1 CHECK (speech_pitch BETWEEN 0.7 AND 1.3);

COMMIT;
