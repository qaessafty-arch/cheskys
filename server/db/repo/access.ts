/** Staff roles, as stored in the `staff` table (Firestore `staff/{uid}.role`). */
export type StaffRole = 'developer' | 'admin' | 'moderator';

/** Who is asking. Built on the server from the verified Firebase session, never from the request body. */
export interface Caller {
  uid: string;
  role?: StaffRole | null; // 'developer' is the super admin
  isRestricted?: boolean; // account under an active restriction
  limits?: string[]; // features closed by an active "limit" restriction, e.g. ['chat']
}

export class AccessDenied extends Error {
  readonly code = 'permission-denied';
  constructor(message = 'permission denied') {
    super(message);
    this.name = 'AccessDenied';
  }
}

// Names follow firestore.rules so the two can be compared line by line.
export const isSuperAdmin = (c: Caller) => c.role === 'developer';
/** firestore.rules `isDeveloper()`: super admins and admins (moderation powers). */
export const isAdminOrAbove = (c: Caller) => c.role === 'developer' || c.role === 'admin';
/** firestore.rules `isAnyStaff()`: any staff role, moderators included. */
export const isAnyStaff = (c: Caller) => c.role === 'developer' || c.role === 'admin' || c.role === 'moderator';

/** firestore.rules `blockedFrom(scope)`: restricted, or this feature limited. */
export const blockedFrom = (c: Caller, scope: string) => !!c.isRestricted || (c.limits ?? []).includes(scope);

/** Strictly the player themselves (own profile edits, username claims). */
export function requireOwner(caller: Caller, uid: string): void {
  if (caller.uid !== uid) throw new AccessDenied();
}

/** firestore.rules `isOwnerOf(uid)`: the player, or an admin or super admin. */
export function requireOwnerOrAdmin(caller: Caller, uid: string): void {
  if (caller.uid !== uid && !isAdminOrAbove(caller)) throw new AccessDenied();
}

/** The player or any staff (private email: `isOwnerOf || isAnyStaff`). */
export function requireOwnerOrStaff(caller: Caller, uid: string): void {
  if (caller.uid !== uid && !isAnyStaff(caller)) throw new AccessDenied();
}

/** Bad input the repository refuses before touching the database. The HTTP layer maps it to 400. */
export class InvalidInput extends Error {
  readonly code = 'invalid-argument';
  constructor(message: string) {
    super(message);
    this.name = 'InvalidInput';
  }
}
