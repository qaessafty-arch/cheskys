-- Phase 6: copying from Firestore. Original Firestore ids make the copy safe to run again
-- (rows are updated, not duplicated), and progress is saved so a stopped copy resumes.
ALTER TABLE notifications ADD COLUMN legacy_id text UNIQUE;
ALTER TABLE dm_messages  ADD COLUMN legacy_id text UNIQUE;

CREATE TABLE copy_progress (
  stage      text PRIMARY KEY,
  cursor     text,
  copied     integer NOT NULL DEFAULT 0,
  skipped    integer NOT NULL DEFAULT 0,
  done       boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Each label in COPY_FROM_FIRESTORE (other than "1") starts one full re-copy, once.
CREATE TABLE copy_runs (
  label       text PRIMARY KEY,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
