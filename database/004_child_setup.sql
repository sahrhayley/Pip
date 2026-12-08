-- Add child self-enrollment and encrypted, parent-revealable picture sequences.
BEGIN;

ALTER TABLE pip_credentials
ADD COLUMN IF NOT EXISTS child_setup_pending boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS child_setup_hash text,
ADD COLUMN IF NOT EXISTS child_setup_expires_at timestamptz,
ADD COLUMN IF NOT EXISTS child_picture_ciphertext text;

CREATE UNIQUE INDEX IF NOT EXISTS pip_child_setup_hash_idx ON pip_credentials (child_setup_hash)
WHERE
  child_setup_hash IS NOT NULL;

COMMIT;
