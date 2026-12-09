/**
 * Turns rows from the /api/v2 Postgres API into the shapes the app already uses.
 * Pure functions, so they can be tested without a browser or a database.
 */
import type { DirectMessageItem, FriendRequestItem, FriendUser, Notification, UserRole } from '../types/chess';

/** A player counts as online if their app checked in within this window (matches friendService). */
const ONLINE_WINDOW_MS = 420_000;

const num = (v: unknown, fallback: number) => {
  const n = typeof v === 'number' ? v : Number.parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
};
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const iso = (v: unknown) => {
  if (typeof v !== 'string' && !(v instanceof Date)) return undefined;
  const t = new Date(v as string).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
};

export function presenceOnline(presence: unknown, now = Date.now()): { isOnline: boolean; lastSeen?: string } {
  const p = (presence && typeof presence === 'object' ? presence : {}) as { status?: string; lastSeen?: string };
  const lastSeen = iso(p.lastSeen);
  if (!lastSeen || p.status === 'offline') return { isOnline: false, lastSeen };
  return { isOnline: now - Date.parse(lastSeen) < ONLINE_WINDOW_MS, lastSeen };
}

/** A row from GET /users/:uid/friends. */
export function rowToFriendUser(row: Record<string, unknown>, now = Date.now()): FriendUser {
  const { isOnline, lastSeen } = presenceOnline(row.presence, now);
  return {
    uid: String(row.friend_id ?? row.uid),
    displayName: str(row.display_name) || 'Player',
    username: str(row.username),
    photoURL: str(row.photo_url),
    elo: num(row.elo, 800),
    respectPoints: num(row.respect_points, 100),
    honorRank: str(row.honor_rank) || 'Peshmerga Tactician',
    rankBadge: str(row.rank_badge) || '🌿',
    role: (str(row.role) as UserRole) || undefined,
    badgeNumber: row.badge_number == null ? undefined : num(row.badge_number, 0),
    isPublic: typeof row.is_public === 'boolean' ? row.is_public : undefined,
    isOnline,
    lastSeen,
  };
}

/** A row from GET /friend-requests. */
export function rowToFriendRequest(row: Record<string, unknown>): FriendRequestItem {
  return {
    id: String(row.id),
    fromUserId: String(row.from_uid),
    fromUserName: str(row.from_name) || 'Player',
    fromUsername: str(row.from_username),
    fromUserAvatar: str(row.from_photo),
    fromUserElo: num(row.from_elo, 800),
    fromUserHonorRank: str(row.from_honor_rank) || 'Peshmerga Tactician',
    toUserId: String(row.to_uid),
    toUsername: str(row.to_username),
    status: (str(row.status) || 'pending') as FriendRequestItem['status'],
    createdAt: iso(row.created_at) || new Date(0).toISOString(),
  };
}

/** Splits GET /friend-requests rows into pending incoming and outgoing lists for one player. */
export function splitPendingRequests(rows: Record<string, unknown>[], uid: string) {
  const pending = rows.map(rowToFriendRequest).filter((r) => r.status === 'pending');
  return {
    incoming: pending.filter((r) => r.toUserId === uid),
    outgoing: pending.filter((r) => r.fromUserId === uid),
  };
}

export type FriendshipResult = 'sent' | 'accepted' | 'already_friends' | 'pending' | 'you_blocked';

/** The same messages the Firestore path shows, keyed by the server's answer. */
export function friendshipMessage(result: FriendshipResult, name: string): { success: boolean; message: string } {
  switch (result) {
    case 'sent': return { success: true, message: `Friend request sent to ${name}.` };
    case 'accepted': return { success: true, message: `You and ${name} are now friends!` };
    case 'already_friends': return { success: false, message: `You and ${name} are already friends.` };
    case 'pending': return { success: false, message: 'Your request is already waiting for an answer.' };
    case 'you_blocked': return { success: false, message: 'You have blocked this player. Unblock them first.' };
  }
}

/** A row from GET /users/:uid/notifications, as the app's Notification shape. */
export function rowToNotification(row: Record<string, unknown>): Notification {
  const action = (row.action_data && typeof row.action_data === 'object' ? row.action_data : undefined) as Notification['actionData'];
  return {
    id: String(row.id),
    userId: String(row.user_id),
    type: String(row.type) as Notification['type'],
    title: String(row.title ?? ''),
    message: String(row.message ?? ''),
    isRead: row.is_read === true,
    createdAt: iso(row.created_at) || new Date(0).toISOString(),
    actionData: action,
  };
}

/** A message as the chat window reads it: the app's DirectMessageItem plus voice and sender details. */
export type DirectMessageView = DirectMessageItem & {
  type: 'text' | 'quick' | 'voice' | 'challenge';
  audio?: string;
  audioMs?: number;
  senderAvatar?: string;
  senderBadge?: string;
};

/** A row from GET /direct-chats/:chatId/messages. */
export function rowToDirectMessage(row: Record<string, unknown>, chatId: string): DirectMessageView {
  const challenge = row.challenge_data && typeof row.challenge_data === 'object' ? row.challenge_data : undefined;
  return {
    id: String(row.id),
    chatId,
    senderId: String(row.sender_id),
    senderName: str(row.sender_name) || 'Player',
    senderAvatar: str(row.sender_avatar),
    senderBadge: str(row.sender_badge),
    text: String(row.text ?? ''),
    type: (str(row.kind) as DirectMessageView['type']) || 'text',
    audio: str(row.audio),
    audioMs: row.audio_ms == null ? undefined : num(row.audio_ms, 0),
    challengeData: challenge as DirectMessageItem['challengeData'],
    createdAt: iso(row.created_at) || new Date(0).toISOString(),
  };
}

/** The part of a chat summary the app reads (last message and read receipt for `me`). */
export function chatMetaFromRow(row: Record<string, unknown>, me: string): Record<string, string | undefined> {
  return {
    lastMessage: str(row.last_text),
    lastMessageTime: iso(row.last_at),
    senderId: str(row.last_sender),
    [`lastRead_${me}`]: iso(row.read_at),
  };
}

/** Chats with an unread message for `me`, keyed by the other player's uid. */
export function unreadPartners(rows: Record<string, unknown>[], me: string): Set<string> {
  const out = new Set<string>();
  for (const r of rows) {
    if (r.unread !== true) continue;
    const other = String(r.user_a) === me ? String(r.user_b) : String(r.user_a);
    out.add(other);
  }
  return out;
}
