-- Chat ids are "a_b" with a before b in JavaScript (byte) order, as the app has always built them.
-- The original check compared with the database's default collation, which can order ids differently
-- (e.g. "abe" before "Zed"), so a new chat between such players was rejected. Compare in byte order.
ALTER TABLE direct_chats DROP CONSTRAINT IF EXISTS direct_chats_check;
ALTER TABLE direct_chats ADD CONSTRAINT direct_chats_byte_order CHECK ((user_a COLLATE "C") < (user_b COLLATE "C"));
