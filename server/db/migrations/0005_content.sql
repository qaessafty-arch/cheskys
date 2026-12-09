-- Chat, direct messages, tournaments, authored puzzles, feedback and announcements.
-- Rooms and the live match document move with the Socket.IO game work (phase 4).

CREATE TABLE match_chat (
  id          bigserial PRIMARY KEY,
  match_id    text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sender_uid  text NOT NULL,
  sender_name text CHECK (char_length(sender_name) <= 60),
  text        text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500),
  kind        text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'canned', 'emote')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX match_chat_match_idx ON match_chat (match_id, created_at DESC);

-- One row per pair. id = the two uids sorted and joined by "_", as in Firestore.
CREATE TABLE direct_chats (
  id         text PRIMARY KEY,
  user_a     text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  user_b     text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_a < user_b),
  CHECK (id = user_a || '_' || user_b)
);

CREATE TABLE dm_messages (
  id             bigserial PRIMARY KEY,
  chat_id        text NOT NULL REFERENCES direct_chats(id) ON DELETE CASCADE,
  sender_id      text NOT NULL,
  sender_name    text,
  text           text NOT NULL CHECK (char_length(text) <= 2000),
  kind           text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'quick', 'voice', 'challenge')),
  audio          text CHECK (char_length(audio) <= 400000),
  audio_ms       integer,
  challenge_data jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX dm_messages_chat_idx ON dm_messages (chat_id, created_at DESC);

CREATE TABLE tournaments (
  id           text PRIMARY KEY,
  creator_uid  text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  status       text NOT NULL DEFAULT 'registration' CHECK (status IN ('registration', 'in_progress', 'completed')),
  max_players  integer NOT NULL CHECK (max_players IN (2, 4, 8, 16, 32, 64)),
  time_control jsonb,
  bracket      jsonb NOT NULL DEFAULT '[]'::jsonb,
  winner_id    text,
  start_at     timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tournaments_status_idx ON tournaments (status, created_at DESC);

CREATE TABLE tournament_players (
  tournament_id text NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  uid           text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  seat          integer NOT NULL,
  joined_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, uid),
  UNIQUE (tournament_id, seat)
);

CREATE TABLE authored_puzzles (
  id             text PRIMARY KEY,
  author_uid     text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  author_name    text,
  title          text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description    text CHECK (char_length(description) <= 1000),
  theme          text CHECK (char_length(theme) <= 60),
  difficulty     text NOT NULL DEFAULT 'Easy' CHECK (difficulty IN ('Easy', 'Medium', 'Hard', 'Master')),
  rating         integer,
  fen            text NOT NULL CHECK (char_length(fen) <= 100),
  player_color   text NOT NULL DEFAULT 'w' CHECK (player_color IN ('w', 'b')),
  solution_moves jsonb NOT NULL CHECK (jsonb_typeof(solution_moves) = 'array' AND jsonb_array_length(solution_moves) <= 60),
  hints          jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(hints) = 'array' AND jsonb_array_length(hints) <= 10),
  likes_count    integer NOT NULL DEFAULT 0,
  solves_count   integer NOT NULL DEFAULT 0,
  is_published   boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- One like per player; the count on the puzzle moves with this table in the same transaction.
CREATE TABLE puzzle_likes (
  puzzle_id text NOT NULL REFERENCES authored_puzzles(id) ON DELETE CASCADE,
  uid       text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  liked_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (puzzle_id, uid)
);

CREATE TABLE feedbacks (
  id         bigserial PRIMARY KEY,
  user_id    text NOT NULL,                      -- a uid, or "guest_..." for signed-out senders
  user_name  text NOT NULL CHECK (char_length(user_name) <= 100),
  user_email text CHECK (char_length(user_email) <= 254),
  category   text NOT NULL CHECK (category IN ('feature', 'bug', 'chess_engine', 'theme_lore', 'general')),
  rating     numeric NOT NULL CHECK (rating BETWEEN 0 AND 5),
  title      text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  message    text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 5000),
  appeal_for text CHECK (char_length(appeal_for) <= 64),
  technical  text CHECK (char_length(technical) <= 2000),
  page       text CHECK (char_length(page) <= 300),
  user_agent text CHECK (char_length(user_agent) <= 300),
  status     text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedbacks_user_idx ON feedbacks (user_id, created_at DESC);

CREATE TABLE announcements (
  id         bigserial PRIMARY KEY,
  title      text NOT NULL CHECK (char_length(title) <= 200),
  body       text NOT NULL CHECK (char_length(body) <= 5000),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
