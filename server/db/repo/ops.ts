import type { Pool } from 'pg';
import { AccessDenied, InvalidInput, type Caller, type StaffRole, isAnyStaff, isSuperAdmin } from './access';

export const SECURITY_EVENT_RETENTION_DAYS = 90;
export const MATCHMAKING_RETENTION_MINUTES = 60;

/** firestore.rules restrictionIsActive: a suspension or ban, not expired, with no accepted appeal. */
export function restrictionIsActive(r: unknown, nowMs = Date.now()): boolean {
  if (!r || typeof r !== 'object') return false;
  const rec = r as { type?: string; expiresAtMs?: number | null; appeal?: { status?: string } };
  if (rec.type !== 'suspension' && rec.type !== 'ban') return false;
  if (rec.expiresAtMs != null && nowMs >= rec.expiresAtMs) return false;
  return rec.appeal?.status !== 'accepted';
}

/** firestore.rules limitIsActive: the feature scopes closed by an active "limit" restriction. */
export function activeLimits(r: unknown, nowMs = Date.now()): string[] {
  if (!r || typeof r !== 'object') return [];
  const rec = r as { type?: string; scopes?: unknown; expiresAtMs?: number | null; appeal?: { status?: string } };
  if (rec.type !== 'limit' || !Array.isArray(rec.scopes)) return [];
  if (rec.expiresAtMs != null && nowMs >= rec.expiresAtMs) return [];
  if (rec.appeal?.status === 'accepted') return [];
  return rec.scopes.filter((s): s is string => typeof s === 'string');
}

export interface SessionFacts {
  /** Firebase token `auth_time`, in milliseconds. */
  authTimeMs: number;
  /** Super admin from the verified token (founder email or custom claim), decided by the session layer. */
  superAdminFromToken?: boolean;
}

/**
 * Builds the caller for a verified Firebase uid: role from the staff table (or the token),
 * restricted when a restriction is active or the session started before a revoke.
 */
export async function loadCaller(pool: Pool, uid: string, session: SessionFacts): Promise<Caller> {
  const { rows } = await pool.query(
    `SELECT u.restriction, u.sessions_revoked_at, s.role
       FROM users u LEFT JOIN staff s ON s.uid = u.uid
      WHERE u.uid = $1`,
    [uid],
  );
  const row = rows[0];
  const role: StaffRole | null = session.superAdminFromToken ? 'developer' : (row?.role ?? null);
  if (!row) return { uid, role, isRestricted: false, limits: [] };
  const revokedAt: Date | null = row.sessions_revoked_at;
  const revoked = revokedAt != null && session.authTimeMs < revokedAt.getTime();
  return { uid, role, isRestricted: restrictionIsActive(row.restriction) || revoked, limits: activeLimits(row.restriction) };
}

// ---------- Audit (kept forever) ----------

export async function recordAudit(
  pool: Pool, caller: Caller, action: string, target: string | null, details?: Record<string, unknown>,
): Promise<number> {
  if (!isAnyStaff(caller)) throw new AccessDenied();
  const { rows } = await pool.query(
    'INSERT INTO admin_audit (actor_uid, action, target, details) VALUES ($1,$2,$3,$4) RETURNING id',
    [caller.uid, action, target, details ?? null],
  );
  return Number(rows[0].id);
}

/** firestore.rules: super admins read all; other staff read only their own entries. */
export async function listAudit(pool: Pool, caller: Caller, limit = 100) {
  if (!isAnyStaff(caller)) throw new AccessDenied();
  const n = Math.min(Math.max(limit, 1), 500);
  const { rows } = isSuperAdmin(caller)
    ? await pool.query('SELECT * FROM admin_audit ORDER BY created_at DESC LIMIT $1', [n])
    : await pool.query('SELECT * FROM admin_audit WHERE actor_uid = $1 ORDER BY created_at DESC LIMIT $2', [caller.uid, n]);
  return rows;
}

// ---------- Security events (90 days) ----------

/** Any signed-in player may report, at most one event per minute (the Firestore id scheme's limit). */
export async function recordSecurityEvent(
  pool: Pool, caller: Caller, e: { kind: string; detail?: string; page?: string },
): Promise<boolean> {
  const recent = await pool.query(
    "SELECT 1 FROM security_events WHERE reporter_uid = $1 AND created_at > now() - interval '1 minute' LIMIT 1",
    [caller.uid],
  );
  if ((recent.rowCount ?? 0) > 0) return false;
  await pool.query('INSERT INTO security_events (reporter_uid, kind, detail, page) VALUES ($1,$2,$3,$4)', [
    caller.uid, e.kind, e.detail ?? null, e.page ?? null,
  ]);
  return true;
}

export async function listSecurityEvents(pool: Pool, caller: Caller, limit = 100) {
  if (!isAnyStaff(caller)) throw new AccessDenied();
  const { rows } = await pool.query('SELECT * FROM security_events ORDER BY created_at DESC LIMIT $1', [
    Math.min(Math.max(limit, 1), 500),
  ]);
  return rows;
}

// ---------- Retention ----------

/** Deletes expired security events and stale matchmaking rows. Audit and config history are never touched. */
export async function runRetention(pool: Pool): Promise<{ securityEvents: number; matchmaking: number }> {
  const se = await pool.query(
    `DELETE FROM security_events WHERE created_at < now() - make_interval(days => $1)`,
    [SECURITY_EVENT_RETENTION_DAYS],
  );
  const mm = await pool.query(
    `DELETE FROM matchmaking WHERE last_ping < now() - make_interval(mins => $1)`,
    [MATCHMAKING_RETENTION_MINUTES],
  );
  return { securityEvents: se.rowCount ?? 0, matchmaking: mm.rowCount ?? 0 };
}
