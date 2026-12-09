-- Social: friend requests, friendships (both directions, as now), blocks, notifications.
CREATE TABLE friend_requests (
  id         text PRIMARY KEY,               -- "<from>_<to>", as in Firestore
  from_uid   text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  to_uid     text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_uid <> to_uid),
  UNIQUE (from_uid, to_uid)
);
CREATE INDEX friend_requests_to_idx ON friend_requests (to_uid, status);

CREATE TABLE friendships (
  user_id   text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  friend_id text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

CREATE TABLE blocks (
  user_id     text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  blocked_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, blocked_uid),
  CHECK (user_id <> blocked_uid)
);

CREATE TABLE notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  sender_id   text REFERENCES users(uid) ON DELETE SET NULL,
  type        text NOT NULL CHECK (char_length(type) <= 40),
  title       text NOT NULL CHECK (char_length(title) <= 200),
  message     text NOT NULL CHECK (char_length(message) <= 1000),
  action_data jsonb,
  is_read     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_created_idx ON notifications (user_id, created_at DESC);
