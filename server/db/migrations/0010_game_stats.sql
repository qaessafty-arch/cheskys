-- Game stats owned by Postgres. executions and merciesGranted lived only in Firestore so far.
-- stats_updated_at paces stat writes (at most one every 5 seconds, as firestore.rules did) and
-- tells the Firestore copy not to overwrite stats that Postgres now owns.
ALTER TABLE users
  ADD COLUMN executions       integer NOT NULL DEFAULT 0,
  ADD COLUMN mercies_granted  integer NOT NULL DEFAULT 0,
  ADD COLUMN stats_updated_at timestamptz;

-- Leaderboards: top players by rating or respect, guests left out.
CREATE INDEX users_board_elo     ON users (elo_rapid DESC)      WHERE NOT is_guest AND is_public;
CREATE INDEX users_board_respect ON users (respect_points DESC) WHERE NOT is_guest AND is_public;
