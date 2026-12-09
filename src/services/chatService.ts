import { apiV2, ensureMe, listenRoomEvent, pgSocialEnabled, watchRoom } from './pgApi';
import { chatMetaFromRow, rowToDirectMessage, unreadPartners } from './pgMapping';
import { 
  collection, 
  doc, 
  onSnapshot, 
  query, 
  orderBy, 
  limit, 
  serverTimestamp,
  getDocs,
  Timestamp,
  addDoc,
  setDoc,
  deleteDoc,
  updateDoc
} from 'firebase/firestore';
import { auth, db, safeAddDoc, safeSetDoc } from '../utils/firebase';
import { DirectMessageItem } from '../types/chess';

// --- Direct Messages (Private Friends Chat) ---
// Only friends can write to each other; the rules check that from the chat id.

// Derives a deterministic Chat ID for any two users
export const getChatId = (uid1: string, uid2: string): string => {
  return [uid1, uid2].sort().join('_');
};

export type DirectMessageType = 'text' | 'quick' | 'voice' | 'challenge';

export interface OutgoingDirectMessage {
  senderId: string;
  senderName: string;
  senderAvatar?: string | null;
  senderBadge?: string;
  text: string;
  type?: DirectMessageType;
  /** Voice clip as a data: URL (Opus or AAC), at most about 30 seconds. */
  audio?: string;
  audioMs?: number;
  challengeData?: any;
}

const preview = (m: OutgoingDirectMessage) =>
  m.type === 'voice' ? '🎤 Voice message' : m.type === 'challenge' ? '⚔️ Game challenge' : m.text.slice(0, 120);

/** Sends a message and updates the chat summary. Throws if Firestore refuses it. */
export const sendDirectMessage = async (chatId: string, message: OutgoingDirectMessage): Promise<string> => {
  if (pgSocialEnabled()) {
    const toUid = chatId.split('_').find(p => p !== message.senderId) || '';
    await ensureMe();
    await apiV2('POST', '/direct-messages', {
      toUid,
      text: message.text,
      senderName: message.senderName,
      kind: message.type || 'text',
      audio: message.audio,
      audioMs: message.audioMs,
      challengeData: message.challengeData,
      senderAvatar: message.senderAvatar || null,
      senderBadge: message.senderBadge || null,
    });
    return chatId;
  }
  const now = new Date().toISOString();
  const clean: Record<string, unknown> = { ...message, type: message.type || 'text', createdAt: now };
  for (const k of Object.keys(clean)) if (clean[k] === undefined) delete clean[k];
  const ref = await addDoc(collection(db, `direct_messages/${chatId}/messages`), clean);
  await setDoc(
    doc(db, 'direct_messages', chatId),
    { lastMessage: preview(message), lastMessageTime: now, senderId: message.senderId, [`lastRead_${message.senderId}`]: now },
    { merge: true }
  );
  return ref.id;
};

// Listen to private messages in real-time (the latest 100).
export const listenToDirectMessages = (
  chatId: string,
  callback: (messages: DirectMessageItem[]) => void,
  onError?: (message: string) => void
) => {
  if (!chatId) return () => {};
  if (pgSocialEnabled()) {
    let stopped = false;
    const refetch = () => {
      apiV2<Record<string, unknown>[]>('GET', `/direct-chats/${encodeURIComponent(chatId)}/messages`)
        .then(rows => { if (!stopped) callback(rows.map(r => rowToDirectMessage(r, chatId))); })
        .catch(() => { if (!stopped) onError?.('Could not load messages.'); });
    };
    const stop = watchRoom(`dm:${chatId}`, ['dm:message'], refetch);
    return () => { stopped = true; stop(); };
  }
  const q = query(collection(db, `direct_messages/${chatId}/messages`), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    snap => callback(snap.docs.map(d => ({ id: d.id, chatId, ...d.data() } as DirectMessageItem)).reverse()),
    err => {
      console.warn('Direct messages listener error:', err);
      onError?.(err.code === 'permission-denied' ? 'You can only chat with your friends.' : 'Could not load messages.');
    }
  );
};

/** Marks the chat as read by `uid` (used for read receipts and unread dots). */
export const markChatRead = async (chatId: string, uid: string) => {
  if (pgSocialEnabled()) {
    await apiV2('POST', `/direct-chats/${encodeURIComponent(chatId)}/read`).catch(() => {});
    return;
  }
  try {
    await setDoc(doc(db, 'direct_messages', chatId), { [`lastRead_${uid}`]: new Date().toISOString() }, { merge: true });
  } catch {
    // Not friends any more, or offline: nothing to mark.
  }
};

export interface ChatMeta {
  lastMessage?: string;
  lastMessageTime?: string;
  senderId?: string;
  [key: `lastRead_${string}`]: string | undefined;
}

export const listenToChatMeta = (chatId: string, callback: (meta: ChatMeta | null) => void) =>
  pgSocialEnabled() ? pgChatMeta(chatId, callback) : firestoreChatMeta(chatId, callback);

const pgChatMeta = (chatId: string, callback: (meta: ChatMeta | null) => void) => {
  const me = auth.currentUser?.uid || '';
  let stopped = false;
  const refetch = () => {
    apiV2<Record<string, unknown>[]>('GET', '/direct-chats')
      .then(rows => {
        if (stopped) return;
        const row = rows.find(r => r.id === chatId);
        callback(row ? (chatMetaFromRow(row, me) as ChatMeta) : null);
      })
      .catch(() => { if (!stopped) callback(null); });
  };
  const stop = watchRoom(`dm:${chatId}`, ['dm:message'], refetch);
  return () => { stopped = true; stop(); };
};

const firestoreChatMeta = (chatId: string, callback: (meta: ChatMeta | null) => void) =>
  onSnapshot(
    doc(db, 'direct_messages', chatId),
    snap => callback(snap.exists() ? (snap.data() as ChatMeta) : null),
    () => callback(null)
  );

/** Friends with a message you have not read yet. */
export const listenToUnreadChats = (myUid: string, friendUids: string[], callback: (unread: Set<string>) => void) => {
  if (pgSocialEnabled()) {
    let stopped = false;
    const refetch = () => {
      apiV2<Record<string, unknown>[]>('GET', '/direct-chats')
        .then(rows => {
          if (stopped) return;
          const partners = unreadPartners(rows, myUid);
          callback(new Set(friendUids.filter(f => partners.has(f))));
        })
        .catch(() => {});
    };
    const stop = watchRoom(`user:${myUid}`, ['dm:message'], refetch);
    return () => { stopped = true; stop(); };
  }
  const unread = new Set<string>();
  const unsubs = friendUids.map(friendUid =>
    listenToChatMeta(getChatId(myUid, friendUid), meta => {
      const isUnread = !!meta?.lastMessageTime && meta.senderId !== myUid && (!meta[`lastRead_${myUid}`] || meta[`lastRead_${myUid}`]! < meta.lastMessageTime);
      if (isUnread) unread.add(friendUid);
      else unread.delete(friendUid);
      callback(new Set(unread));
    })
  );
  return () => unsubs.forEach(u => u());
};

/** Typing indicator: refreshed while typing, cleared on send. */
export const setDirectTyping = async (chatId: string, uid: string, typing: boolean) => {
  if (pgSocialEnabled()) {
    // Typing is sent at most every two seconds; the receiver's side expires it on its own.
    const now = Date.now();
    if (typing && now - (lastTypingSent.get(chatId) || 0) < 2000) return;
    lastTypingSent.set(chatId, now);
    await apiV2('POST', `/direct-chats/${encodeURIComponent(chatId)}/typing`, { typing }).catch(() => {});
    return;
  }
  try {
    const ref = doc(db, `direct_messages/${chatId}/typing/${uid}`);
    if (typing) await setDoc(ref, { at: new Date().toISOString() });
    else await deleteDoc(ref);
  } catch {
    // Typing hints are best effort.
  }
};

export const listenToDirectTyping = (chatId: string, otherUid: string, callback: (typing: boolean) => void) =>
  pgSocialEnabled() ? pgTyping(chatId, otherUid, callback) : firestoreTyping(chatId, otherUid, callback);

const lastTypingSent = new Map<string, number>();

/** Typing from the other player: on while they type, and off after four quiet seconds. */
const pgTyping = (chatId: string, otherUid: string, callback: (typing: boolean) => void) => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = listenRoomEvent<{ uid: string; typing: boolean }>(`dm:${chatId}`, 'dm:typing', p => {
    if (p.uid !== otherUid) return;
    callback(p.typing);
    if (timer) clearTimeout(timer);
    timer = p.typing ? setTimeout(() => callback(false), 4000) : null;
  });
  callback(false);
  return () => { if (timer) clearTimeout(timer); stop(); };
};

const firestoreTyping = (chatId: string, otherUid: string, callback: (typing: boolean) => void) =>
  onSnapshot(
    doc(db, `direct_messages/${chatId}/typing/${otherUid}`),
    snap => callback(snap.exists() && Date.now() - Date.parse(snap.data().at) < 8000),
    () => callback(false)
  );

/** Answers a game challenge sent in the chat. */
export const setChallengeStatus = async (chatId: string, messageId: string, challengeData: any, status: 'accepted' | 'declined') => {
  if (pgSocialEnabled()) {
    await apiV2('POST', `/direct-chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/challenge`, {
      challengeData: { ...challengeData, status },
    });
    return;
  }
  await updateDoc(doc(db, `direct_messages/${chatId}/messages/${messageId}`), { challengeData: { ...challengeData, status } });
};

// --- In-Game Match Chat (Live Arena Chat) ---

export interface InGameMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  type: 'text' | 'canned' | 'emote' | 'system';
  timestamp: any; // serverTimestamp
}

export const sendInGameMessage = async (
  gameId: string,
  message: Omit<InGameMessage, 'id' | 'timestamp'>
): Promise<string | null> => {
  try {
    const messagesRef = collection(db, `online_matches/${gameId}/chat`);
    const docRef = await safeAddDoc(messagesRef, {
      ...message,
      timestamp: serverTimestamp()
    });
    return docRef?.id || 'offline_chat';
  } catch (e) {
    console.error('Error sending in-game message:', e);
    return null;
  }
};

export const listenToInGameMessages = (
  gameId: string,
  callback: (messages: InGameMessage[]) => void
) => {
  if (!gameId) return () => {};

  try {
    const q = query(
      collection(db, `online_matches/${gameId}/chat`),
      orderBy('timestamp', 'asc'),
      limit(200)
    );

    const unsub = onSnapshot(q, snap => {
      const msgs: InGameMessage[] = snap.docs.map(d => {
        const data = d.data();
        return {
          id: d.id,
          ...data,
          // Handle potential null timestamp immediately after sending
          timestamp: data.timestamp ? (data.timestamp as Timestamp).toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'just now'
        } as unknown as InGameMessage;
      });
      callback(msgs);
    }, err => {
      console.warn('In-game chat listener error:', err);
    });

    return unsub;
  } catch (e) {
    console.error('Failed to listen to in-game messages:', e);
    return () => {};
  }
};

// The chat box reports typing on every keystroke; each write is also a read for everyone
// watching the game. Write only when the state changes, and while typing refresh it every
// 3 s (the listener ignores a "typing" older than 5 s).
const TYPING_REFRESH_MS = 3000;
const lastTypingWrite = new Map<string, { isTyping: boolean; at: number }>();

export const setInGameTypingStatus = async (
  gameId: string,
  uid: string,
  isTyping: boolean
) => {
  const key = `${gameId}/${uid}`;
  const last = lastTypingWrite.get(key);
  const now = Date.now();
  if (last && last.isTyping === isTyping && (!isTyping || now - last.at < TYPING_REFRESH_MS)) return;
  lastTypingWrite.set(key, { isTyping, at: now });
  try {
    const typingDocRef = doc(db, `online_matches/${gameId}/typing`, uid);
    await safeSetDoc(typingDocRef, {
      isTyping,
      updatedAt: serverTimestamp()
    });
  } catch (e) {
    console.error('Error setting typing status:', e);
  }
};

export const listenToInGameTypingStatus = (
  gameId: string,
  callback: (typingMap: Record<string, boolean>) => void
) => {
  if (!gameId) return () => {};

  try {
    const typingRef = collection(db, `online_matches/${gameId}/typing`);
    const unsub = onSnapshot(typingRef, snap => {
      const typingMap: Record<string, boolean> = {};
      snap.forEach(d => {
        const data = d.data();
        // Only count as typing if updated in last 5 seconds to prevent stale states
        const lastUpdate = data.updatedAt ? (data.updatedAt as Timestamp).toMillis() : 0;
        const now = Date.now();
        if (data.isTyping && now - lastUpdate < 5000) {
          typingMap[d.id] = true;
        }
      });
      callback(typingMap);
    }, err => {
      console.warn('Typing status listener error:', err);
    });

    return unsub;
  } catch (e) {
    console.error('Failed to listen to typing status:', e);
    return () => {};
  }
};
