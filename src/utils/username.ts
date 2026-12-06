/**
 * Username rules, shared by the app and mirrored in firestore.rules (isValidUsername,
 * isReservedUsername). Keep both in step.
 *
 * A username is 3 to 20 characters: lowercase letters, digits and underscores, with
 * single dots allowed between them (e.g. "q.brz"), never at the start or end.
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const USERNAME_PATTERN = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

/** Names only the owner accounts may take, so nobody can pose as staff. */
export const RESERVED_USERNAMES = [
  'admin', 'administrator', 'cheskys', 'cheskyspro', 'support', 'help', 'moderator', 'mod',
  'owner', 'founder', 'developer', 'dev', 'staff', 'system', 'official', 'root', 'security',
  'sky', 'q.brz', 'qbrz', 'q_brz', 'peshmerga', 'guest', 'anonymous', 'null', 'undefined',
] as const;

/** Trims, drops a leading @ and lowercases what the player typed. */
export function normalizeUsername(input: string): string {
  return (input || '').trim().replace(/^@+/, '').toLowerCase();
}

export function isReservedUsername(name: string): boolean {
  return (RESERVED_USERNAMES as readonly string[]).includes(normalizeUsername(name));
}

/** Returns a plain-language problem with the name, or null if it is fine. */
export function usernameProblem(input: string, opts: { privileged?: boolean } = {}): string | null {
  const name = normalizeUsername(input);
  if (name.length < USERNAME_MIN) return `Use at least ${USERNAME_MIN} characters.`;
  if (name.length > USERNAME_MAX) return `Use at most ${USERNAME_MAX} characters.`;
  if (!USERNAME_PATTERN.test(name)) return 'Use only letters, numbers, _ and single dots (not at the start or end).';
  if (!opts.privileged && isReservedUsername(name)) return 'That name is reserved.';
  return null;
}

export function isValidUsername(input: string, opts: { privileged?: boolean } = {}): boolean {
  return usernameProblem(input, opts) === null;
}

/** A share link that opens the app with this player's search filled in. */
export function profileLinkFor(name: string, origin: string): string {
  return `${origin.replace(/\/$/, '')}/?u=${encodeURIComponent(normalizeUsername(name))}`;
}
