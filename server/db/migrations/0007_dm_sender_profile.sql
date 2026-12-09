-- Who sent a direct message: the avatar and rank badge shown beside it.
ALTER TABLE dm_messages
  ADD COLUMN sender_avatar text CHECK (char_length(sender_avatar) <= 2048),
  ADD COLUMN sender_badge  text CHECK (char_length(sender_badge) <= 20);
