-- Document ids are ordered byte by byte (COLLATE "C"), the order Firestore and JavaScript use,
-- whatever language setting the database server was created with. This index serves the admin
-- pages that walk a collection in id order (repo/liveDocs.ts: parent = $1 AND path > $2).
CREATE INDEX live_docs_parent_path_c_idx ON live_docs (parent, (path COLLATE "C"));
