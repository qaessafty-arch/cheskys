-- Live and finished games. The PGN is the source of truth for history; no per-move rows (design decision 2).
CREATE TABLE matches (
  id                 text PRIMARY KEY,
  code               text UNIQUE,
  host_uid           text REFERENCES users(uid) ON DELETE SET NULL,
  guest_uid          text REFERENCES users(uid) ON DELETE SET NULL,
  white_uid          text REFERENCES users(uid) ON DELETE SET NULL,
  black_uid          text REFERENCES users(uid) ON DELETE SET NULL,
  status             text NOT NULL,
  winner             text,
  reason             text,
  fen                text NOT NULL,
  pgn                text NOT NULL DEFAULT '',
  turn               text NOT NULL DEFAULT 'w',
  time_control       jsonb,
  white_seconds      numeric,
  black_seconds      numeric,
  last_move_at       timestamptz,
  fate_deadline      timestamptz,
  draw_offer_from    text,
  rematch_offer_from text,
  tournament_id      text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  ended_at           timestamptz
);

CREATE TABLE game_logs (
  id               text PRIMARY KEY,
  user_id          text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  date             timestamptz NOT NULL,
  mode             text,
  opponent_name    text,
  opponent_elo     integer,
  player_color     text,
  result           text,
  reason           text,
  moves_count      integer,
  time_control_name text,
  pgn              text,
  final_fen        text,
  respect_change   integer,
  elo_change       integer,
  accuracy         numeric
);
CREATE INDEX game_logs_user_date_idx ON game_logs (user_id, date DESC);
