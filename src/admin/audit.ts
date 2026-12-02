import {
  collection, doc, getDocs, limit, orderBy, query, serverTimestamp, startAfter, where, writeBatch,
  type DocumentSnapshot, type QueryConstraint, type WriteBatch,
} from 'firebase/firestore';
import { db } from '../utils/firebase';
import type { StaffRole } from './roles';

export interface Actor {
  uid: string;
  email: string;
  role: StaffRole;
  displayName?: string;
}

export type AuditCategory = 'config' | 'moderation' | 'session' | 'export' | 'emergency' | 'staff' | 'security' | 'backup' | 'incident';

export interface AuditInput {
  action: string;
  category: AuditCategory;
  /** Document path the action is about, e.g. "users/abc" or "system_configs/platform". */
  target: string;
  targetLabel?: string;
  reason?: string;
  before?: unknown;
  after?: unknown;
  details?: Record<string, unknown>;
}

export interface AuditEntry extends AuditInput {
  id: string;
  actorUid: string;
  actorEmail?: string;
  actorRole: StaffRole;
  at: Date | null;
  result: 'ok';
  correlationId: string;
}

/** Random id, also used as the request correlation id. */
export function newAuditId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return 'a' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/** Firestore rejects undefined; nested values are kept as JSON-safe copies. */
function clean<T>(value: T): T | null {
  if (value === undefined) return null;
  try { return JSON.parse(JSON.stringify(value)); } catch { return null; }
}

/**
 * Runs a privileged change together with its audit entry in one atomic batch.
 * The rules refuse the change unless the batch creates a new audit entry, by this
 * user, naming the same target, and the changed documents carry its id (auditId).
 */
export async function auditedBatch(actor: Actor, entry: AuditInput, apply: (batch: WriteBatch, auditId: string) => void): Promise<string> {
  const id = newAuditId();
  const batch = writeBatch(db);
  batch.set(doc(db, 'admin_audit', id), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: entry.action.slice(0, 80),
    category: entry.category,
    target: entry.target,
    targetLabel: (entry.targetLabel || '').slice(0, 200),
    reason: (entry.reason || '').slice(0, 1000),
    before: clean(entry.before),
    after: clean(entry.after),
    details: clean(entry.details ?? null),
    at: serverTimestamp(),
    result: 'ok',
    correlationId: id,
  });
  apply(batch, id);
  await batch.commit();
  return id;
}

export interface AuditFilter {
  category?: AuditCategory | '';
  actorUid?: string;
  /** Inclusive range on the entry time. */
  from?: Date | null;
  to?: Date | null;
  /** Only my own entries (admins and moderators can read nothing else). */
  mine?: string;
}

export interface AuditPage {
  entries: AuditEntry[];
  cursor: DocumentSnapshot | null;
}

export function toAuditEntry(snap: DocumentSnapshot): AuditEntry {
  const d = snap.data() || {};
  const at = d.at && typeof d.at.toDate === 'function' ? d.at.toDate() : null;
  return { ...(d as any), id: snap.id, at };
}

/**
 * One page of the audit log, newest first. Filters on category or actor plus a
 * time range need composite indexes (firestore.indexes.json).
 */
export async function listAudit(filter: AuditFilter, pageSize = 50, cursor: DocumentSnapshot | null = null): Promise<AuditPage> {
  const c: QueryConstraint[] = [];
  const actor = filter.mine || filter.actorUid;
  if (actor) c.push(where('actorUid', '==', actor));
  if (filter.category) c.push(where('category', '==', filter.category));
  if (filter.from) c.push(where('at', '>=', filter.from));
  if (filter.to) c.push(where('at', '<=', filter.to));
  c.push(orderBy('at', 'desc'), limit(pageSize));
  if (cursor) c.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'admin_audit'), ...c));
  return { entries: snap.docs.map(toAuditEntry), cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null };
}

/** Client-side text search over a loaded page (action, target, reason, actor). */
export function matchesAuditText(e: AuditEntry, text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t) return true;
  return [e.action, e.target, e.targetLabel, e.reason, e.actorEmail, e.actorUid, e.category]
    .some(v => typeof v === 'string' && v.toLowerCase().includes(t));
}
