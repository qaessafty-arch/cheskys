/** Who is asking. Built from the verified Firebase session on the server, never from the request body. */
export interface Caller {
  uid: string;
  isStaff: boolean; // admin, moderator or super admin
}

export class AccessDenied extends Error {
  readonly code = 'permission-denied';
  constructor(message = 'permission denied') {
    super(message);
    this.name = 'AccessDenied';
  }
}

/** Owner of the row, or staff. Mirrors `isOwnerOf` and staff checks in firestore.rules. */
export function canActAs(caller: Caller, uid: string): boolean {
  return caller.uid === uid || caller.isStaff;
}

export function requireOwnerOrStaff(caller: Caller, uid: string): void {
  if (!canActAs(caller, uid)) throw new AccessDenied();
}

export function requireOwner(caller: Caller, uid: string): void {
  if (caller.uid !== uid) throw new AccessDenied();
}
