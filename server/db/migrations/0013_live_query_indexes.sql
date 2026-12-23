-- The lists the app shows (open games, live games, my rooms, join by code) filter live_docs by a
-- field inside the document. Without these indexes each list reads every game ever played.
-- The expressions are the ones repo/liveDocs.ts writes: (data #> '{field}'::text[]).
-- Lookups of one value use hash indexes, which take a value of any length.
CREATE INDEX live_docs_status_json_idx ON live_docs (parent, (data #> '{status}'::text[]));
CREATE INDEX live_docs_code_idx ON live_docs USING hash ((data #> '{code}'::text[]));
CREATE INDEX live_docs_room_code_idx ON live_docs USING hash ((data #> '{roomCode}'::text[]));
CREATE INDEX live_docs_host_idx ON live_docs USING hash ((data #> '{hostId}'::text[]));
CREATE INDEX live_docs_creator_idx ON live_docs USING hash ((data #> '{creatorId}'::text[]));
