-- Read markers for direct chats: when each player last opened a chat (unread dots, read receipts).
CREATE TABLE direct_chat_reads (
  chat_id text NOT NULL REFERENCES direct_chats(id) ON DELETE CASCADE,
  uid     text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, uid)
);
