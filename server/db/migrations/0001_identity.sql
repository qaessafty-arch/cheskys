-- Identity and profiles. Keys are the Firebase Auth uid (text), so existing accounts keep their identity.
CREATE TABLE users (
  uid           text PRIMARY KEY,
  display_name  text,
  username      text UNIQUE,
  photo_url     text,
  avatar        jsonb,
  country       text,
  flag          text,
  role          text NOT NULL DEFAULT 'player',
  throne_seat   text,
  is_public     boolean NOT NULL DEFAULT true,
  is_guest      boolean NOT NULL DEFAULT false,
  elo_blitz     integer NOT NULL DEFAULT 800,
  elo_rapid     integer NOT NULL DEFAULT 800,
  elo_bullet    integer NOT NULL DEFAULT 800,
  respect_points integer NOT NULL DEFAULT 100,
  games_played  integer NOT NULL DEFAULT 0,
  wins          integer NOT NULL DEFAULT 0,
  losses        integer NOT NULL DEFAULT 0,
  draws         integer NOT NULL DEFAULT 0,
  presence      jsonb NOT NULL DEFAULT '{}'::jsonb,
  profile       jsonb NOT NULL DEFAULT '{}'::jsonb,
  settings      jsonb NOT NULL DEFAULT '{}'::jsonb,
  restriction   jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Private fields. Only the player and staff may read this table (enforced in the server API).
CREATE TABLE user_private (
  uid        text PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  email      text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Reserved usernames. Claim and profile change happen in one transaction.
CREATE TABLE usernames (
  name TEXT PRIMARY KEY,
  uid  text NOT NULL UNIQUE REFERENCES users(uid) ON DELETE CASCADE
);
