-- Pip dev: server-side credentials, sessions and theme/media support.
-- Additive only. Apply once before starting the API.
BEGIN;

ALTER TABLE parents
ADD COLUMN IF NOT EXISTS email text,
ADD COLUMN IF NOT EXISTS emoji text NOT NULL DEFAULT '🌱',
ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'lavender',
ADD COLUMN IF NOT EXISTS avatar_media_id uuid REFERENCES media (id);

ALTER TABLE children
ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'lavender',
ADD COLUMN IF NOT EXISTS avatar_media_id uuid REFERENCES media (id);

ALTER TABLE chores
ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#b6ffcc';

ALTER TABLE prizes
ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#ffdfb6';

ALTER TABLE media
ADD COLUMN IF NOT EXISTS data bytea;

CREATE UNIQUE INDEX IF NOT EXISTS pip_parent_email ON parents (lower(email))
WHERE
  email IS NOT NULL;

CREATE TABLE IF NOT EXISTS pip_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families (id),
  parent_id uuid,
  child_id uuid,
  login text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  CHECK ((parent_id IS NULL) <> (child_id IS NULL)),
  UNIQUE (parent_id),
  UNIQUE (child_id),
  FOREIGN KEY (family_id, parent_id) REFERENCES parents (family_id, id),
  FOREIGN KEY (family_id, child_id) REFERENCES children (family_id, id)
);

CREATE TABLE IF NOT EXISTS pip_sessions (
  token_hash text PRIMARY KEY,
  credential_id uuid NOT NULL REFERENCES pip_credentials (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pip_session_expiry ON pip_sessions (expires_at);

CREATE TABLE IF NOT EXISTS pip_login_attempts (
  bucket text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  reset_at timestamptz NOT NULL
);

ALTER TABLE pip_credentials ENABLE ROW LEVEL SECURITY;

ALTER TABLE pip_sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE pip_login_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON pip_credentials,
pip_sessions,
pip_login_attempts
FROM
  PUBLIC;

COMMIT;
