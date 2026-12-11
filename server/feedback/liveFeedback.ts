// Validates a feedback form submission before the server writes it to the staff inbox
// (`feedbacks`). Mirrors the bounds in firestore.rules so the server path and the rules agree.
// Only the fields listed here are copied: nothing else from the request reaches the document.

export const FEEDBACK_CATEGORIES = ['feature', 'bug', 'chess_engine', 'theme_lore', 'general'] as const;

export interface LiveFeedbackDoc {
  category: string;
  rating: number;
  title: string;
  message: string;
  userId: string;
  userName: string;
  userEmail: string | null;
  userBadge: string | null;
  status: 'pending';
  appealFor?: string;
  technical?: string;
  page?: string;
  userAgent?: string;
}

export type LiveFeedbackResult = { ok: true; doc: LiveFeedbackDoc } | { ok: false; error: string };

const GUEST_ID = /^guest(_[A-Za-z0-9_-]{1,80})?$/;

function text(v: unknown, max: number): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') return undefined;
  return v.slice(0, max);
}

/**
 * @param body   the parsed JSON body from the client
 * @param uid    the signed-in player's uid from the verified session cookie, or null for guests
 */
export function validateLiveFeedback(body: unknown, uid: string | null): LiveFeedbackResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Feedback must be an object.' };
  const b = body as Record<string, unknown>;

  const category = typeof b.category === 'string' ? b.category : '';
  if (!(FEEDBACK_CATEGORIES as readonly string[]).includes(category)) return { ok: false, error: 'Unknown feedback category.' };

  const rating = b.rating === undefined ? 0 : Number(b.rating);
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) return { ok: false, error: 'Rating must be 0 to 5.' };

  const title = text(b.title, 200);
  if (!title || title.trim().length === 0) return { ok: false, error: 'A title is required.' };

  const message = text(b.message, 5000);
  if (!message || message.trim().length === 0) return { ok: false, error: 'A message is required.' };

  const userName = text(b.userName, 100) ?? 'Anonymous Player';
  const userEmail = text(b.userEmail, 254) ?? null;
  const userBadge = text(b.userBadge, 20) ?? null;

  // A signed-in player is always filed under their own session uid. A guest is filed as a guest id.
  let userId: string;
  if (uid) {
    userId = uid;
  } else {
    const claimed = typeof b.userId === 'string' ? b.userId : 'guest';
    if (!GUEST_ID.test(claimed)) return { ok: false, error: 'Guest feedback needs a guest id.' };
    userId = claimed;
  }

  const doc: LiveFeedbackDoc = {
    category,
    rating,
    title,
    message,
    userId,
    userName,
    userEmail: uid ? userEmail : null,
    userBadge,
    status: 'pending',
  };
  const appealFor = text(b.appealFor, 64);
  const technical = text(b.technical, 2000);
  const page = text(b.page, 300);
  const userAgent = text(b.userAgent, 300);
  if (appealFor !== undefined) doc.appealFor = appealFor;
  if (technical !== undefined) doc.technical = technical;
  if (page !== undefined) doc.page = page;
  if (userAgent !== undefined) doc.userAgent = userAgent;
  return { ok: true, doc };
}
