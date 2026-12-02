/**
 * Staff roles as the security rules define them (firestore.rules, "Staff roles").
 * The browser uses this only to decide what to show; the rules decide what happens.
 */
export type StaffRole = 'super_admin' | 'admin' | 'moderator';

export type Capability =
  | 'view'              // open the command center
  | 'moderate'          // warnings and chat limits
  | 'sanction'          // suspensions, bans, all limits, unban, appeals
  | 'investigate'       // open/close investigations, incidents
  | 'platform'          // platform switches, announcement, panels, modes, config, rollback
  | 'maintenance'
  | 'emergency'
  | 'sessions'          // end a player's sessions
  | 'staff'             // grant or remove staff roles
  | 'export'            // data exports and config backups
  | 'audit_all';        // read every audit entry (others see only their own)

const MATRIX: Record<StaffRole, Capability[]> = {
  super_admin: ['view', 'moderate', 'sanction', 'investigate', 'platform', 'maintenance', 'emergency', 'sessions', 'staff', 'export', 'audit_all'],
  admin: ['view', 'moderate', 'sanction', 'investigate'],
  moderator: ['view', 'moderate'],
};

export function can(role: StaffRole | null | undefined, cap: Capability): boolean {
  return !!role && MATRIX[role].includes(cap);
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  super_admin: 'Developer (super admin)',
  admin: 'Administrator',
  moderator: 'Moderator',
};

/**
 * Mirrors the rules: founders and verified admin emails are fixed; everyone else
 * gets the role stored in staff/{uid} ('developer' counts as super admin).
 */
export function resolveStaffRole(input: {
  email?: string | null;
  emailVerified?: boolean;
  staffDocRole?: string | null;
  founderEmails: string[];
  adminEmails: string[];
}): StaffRole | null {
  const email = (input.email || '').toLowerCase().trim();
  const verified = input.emailVerified === true;
  if (verified && input.founderEmails.some(e => e.toLowerCase() === email)) return 'super_admin';
  if (input.staffDocRole === 'developer') return 'super_admin';
  if (verified && input.adminEmails.some(e => e.toLowerCase() === email)) return 'admin';
  if (input.staffDocRole === 'admin') return 'admin';
  if (input.staffDocRole === 'moderator') return 'moderator';
  return null;
}
