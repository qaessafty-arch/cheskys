-- Live game documents moved from Firestore: online_matches, matchmaking_queue and rooms, with
-- their sub-collections (match chat and typing, room invites/chat/messages). Each document is
-- kept whole, under its Firestore path, so the app's match logic reads and writes the same
-- shapes it always has. The server checks the rules firestore.rules enforced (repo/liveDocs.ts).
CREATE TABLE live_docs (
  path       text PRIMARY KEY CHECK (char_length(path) <= 400),
  parent     text NOT NULL,
  id         text NOT NULL,
  data       jsonb NOT NULL,
  version    bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX live_docs_parent_idx ON live_docs (parent, updated_at DESC);
CREATE INDEX live_docs_status_idx ON live_docs (parent, (data ->> 'status'));
