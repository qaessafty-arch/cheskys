// The owner and Sky accounts. firestore.rules (isFounder) must list the same emails.

/** Founder (owner) accounts. */
export const DEVELOPER_EMAILS = [
  'qayssafty@gmail.com',
  'qaessafty@gmail.com'
];

/** The Sky account (@sky): signing in with this email is Sky, with the founders' powers. */
export const SKY_EMAILS = [
  'stargirlllhelin@gmail.com'
];

/** Stats shown for the owner and Sky accounts. Shown as ∞; kept in memory, never written. */
export const INFINITE_STAT = 999999;

/** "∞" for the owner and Sky accounts' infinite stats, the number otherwise. */
export const showStat = (value: number | string): number | string =>
  typeof value === 'number' && value >= INFINITE_STAT ? '∞' : value;

export const emailIn = (list: string[], email?: string | null) => {
  if (!email) return false;
  const lower = email.toLowerCase().trim();
  return list.some(e => e.toLowerCase() === lower);
};

/**
 * The founder's throne on the leaderboard: 1 or 2, by their place in DEVELOPER_EMAILS,
 * or 0 for any other address. Stored on the founder's profile so the board can order
 * the two thrones without reading anyone's email.
 */
export function founderSeat(email?: string | null): number {
  if (!email) return 0;
  const lower = email.toLowerCase().trim();
  return DEVELOPER_EMAILS.findIndex(e => e.toLowerCase() === lower) + 1;
}

export type PrivilegedAccount = 'founder' | 'sky';

/** Which privileged account an email belongs to, whether or not it is verified yet. */
export function privilegedAccountForEmail(email?: string | null): PrivilegedAccount | null {
  if (emailIn(DEVELOPER_EMAILS, email)) return 'founder';
  if (emailIn(SKY_EMAILS, email)) return 'sky';
  return null;
}

/**
 * The privileged account a signed-in user holds. Only a verified email counts: the
 * database rules and the Command Center require it, and anyone can create an
 * unverified email/password account with someone else's address.
 */
export function privilegedAccountOf(user?: { email?: string | null; emailVerified?: boolean } | null): PrivilegedAccount | null {
  if (!user || user.emailVerified !== true) return null;
  return privilegedAccountForEmail(user.email);
}

/**
 * The fields that make a saved profile the Sky account: the name `sky`, the Sky role and
 * badge that the leaderboard pins (see leaderboardService pickPinned). Written to the
 * signed-in Sky account's own profile, so the account is the Sky account in the database,
 * not only on screen.
 */
export function skyProfileFields(): { displayName: string; username: string; flag: string; role: 'grandmaster'; badgeNumber: number; honorRank: string; rankBadge: string; customBadge: string } {
  return {
    displayName: 'sky',
    username: 'sky',
    flag: '🦋',
    role: 'grandmaster',
    badgeNumber: 999,
    honorRank: 'CELESTIAL IMMORTAL 🦋',
    rankBadge: '🦋',
    customBadge: '🦋 CELESTIAL',
  };
}
