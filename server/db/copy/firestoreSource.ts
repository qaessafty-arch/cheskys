/** Reads Firestore through the Admin SDK in pages ordered by document path, for runCopy. */
import { FieldPath, type Firestore } from 'firebase-admin/firestore';
import type { CopySource, SourceDoc, Stage } from './firestoreCopy';

const PLAIN: Partial<Record<Stage, string>> = { users: 'users', friend_requests: 'friend_requests', direct_chats: 'direct_messages', game_logs: 'game_logs', staff: 'staff' };
const GROUP: Partial<Record<Stage, string>> = { friends: 'friends', blocked: 'blocked', notifications: 'notifications', dm_messages: 'messages' };

export function firestoreSource(db: Firestore): CopySource {
  return {
    async page(stage, after, size) {
      const plain = PLAIN[stage];
      let q = plain
        ? db.collection(plain).orderBy(FieldPath.documentId())
        : db.collectionGroup(GROUP[stage]!).orderBy(FieldPath.documentId());
      // A plain collection continues after a document id; a collection group after a full path.
      if (after) q = q.startAfter(plain ? after.split('/').pop()! : after);
      const snap = await q.limit(size).get();
      return snap.docs.map((d): SourceDoc => ({ path: d.ref.path, data: d.data() }));
    },
  };
}
