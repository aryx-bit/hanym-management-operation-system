CREATE TABLE IF NOT EXISTS auth_login_rate_limits (
  key_hash         text PRIMARY KEY,
  attempt_count    integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  window_started_at timestamptz NOT NULL,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_login_rate_limits_window
  ON auth_login_rate_limits(window_started_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON auth_login_rate_limits TO hanyym_app;

ALTER TABLE auth_login_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_login_rate_limits FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS auth_login_rate_limits_system_only ON auth_login_rate_limits;
CREATE POLICY auth_login_rate_limits_system_only ON auth_login_rate_limits
  USING (current_setting('app.role', true) = 'OWNER')
  WITH CHECK (current_setting('app.role', true) = 'OWNER');

ALTER TABLE idempotency_keys
  ADD COLUMN IF NOT EXISTS request_hash text;

ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS idempotency_actor_scope ON idempotency_keys;
CREATE POLICY idempotency_actor_scope ON idempotency_keys
  USING (
    current_setting('app.role', true) = 'OWNER'
    OR actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.role', true) = 'OWNER'
    OR actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  );
