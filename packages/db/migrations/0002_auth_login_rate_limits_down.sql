ALTER TABLE idempotency_keys
  DROP COLUMN IF EXISTS request_hash;

DROP POLICY IF EXISTS idempotency_actor_scope ON idempotency_keys;
ALTER TABLE idempotency_keys NO FORCE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys DISABLE ROW LEVEL SECURITY;

DROP TABLE IF EXISTS auth_login_rate_limits;
