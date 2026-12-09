-- Staff and operations. Retention (design decision 3): security_events 90 days,
-- matchmaking rows 1 hour, audit and config history kept forever (append-only).

ALTER TABLE users ADD COLUMN sessions_revoked_at timestamptz;

CREATE TABLE staff (
  uid          text PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('developer', 'admin', 'moderator')),
  display_name text,
  granted_by   text NOT NULL,
  granted_at   timestamptz NOT NULL DEFAULT now(),
  audit_id     bigint
);

CREATE TABLE admin_audit (
  id         bigserial PRIMARY KEY,
  actor_uid  text NOT NULL,
  action     text NOT NULL CHECK (char_length(action) <= 80),
  target     text CHECK (char_length(target) <= 300),
  details    jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_actor_idx ON admin_audit (actor_uid, created_at DESC);

CREATE TABLE system_configs (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE config_history (
  id         bigserial PRIMARY KEY,
  key        text NOT NULL,
  value      jsonb NOT NULL,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

-- Audit and config history can be added to but never edited or removed.
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER admin_audit_append_only BEFORE UPDATE OR DELETE ON admin_audit
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER config_history_append_only BEFORE UPDATE OR DELETE ON config_history
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE security_events (
  id           bigserial PRIMARY KEY,
  reporter_uid text,
  kind         text NOT NULL CHECK (char_length(kind) <= 60),
  detail       text CHECK (char_length(detail) <= 2000),
  page         text CHECK (char_length(page) <= 300),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX security_events_created_idx ON security_events (created_at);
CREATE INDEX security_events_reporter_idx ON security_events (reporter_uid, created_at DESC);

CREATE TABLE matchmaking (
  uid       text PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  elo       integer NOT NULL,
  status    text NOT NULL DEFAULT 'waiting',
  last_ping timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX matchmaking_last_ping_idx ON matchmaking (last_ping);
