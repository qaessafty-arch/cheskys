-- One row per player per analysed rated game (server/security/fairPlayService.ts).
-- Evidence for a human reviewer only. No key to users: rows are written by the game
-- server for any rated player, and account deletion removes them by uid.
CREATE TABLE fair_play_games (
  id           bigserial PRIMARY KEY,
  match_id     text NOT NULL,
  uid          text NOT NULL,
  color        text NOT NULL CHECK (color IN ('w', 'b')),
  rating       integer NOT NULL,
  stats        jsonb NOT NULL,
  verdict      text NOT NULL CHECK (verdict IN ('none', 'watch', 'review')),
  engine_score double precision NOT NULL,
  z            double precision NOT NULL,
  reasons      jsonb NOT NULL,
  analysed_at  timestamptz NOT NULL
);
CREATE INDEX fair_play_games_uid_idx ON fair_play_games (uid, analysed_at DESC);
CREATE INDEX fair_play_games_review_idx ON fair_play_games (analysed_at DESC) WHERE verdict = 'review';
