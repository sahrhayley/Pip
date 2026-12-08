-- Parent password recovery. Additive migration; existing accounts are preserved.
BEGIN;

CREATE TABLE IF NOT EXISTS pip_password_resets (
  token_hash text PRIMARY KEY,
  credential_id uuid NOT NULL REFERENCES pip_credentials (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pip_password_resets_credential ON pip_password_resets (credential_id);

ALTER TABLE pip_password_resets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON pip_password_resets
FROM
  PUBLIC;

COMMIT;
