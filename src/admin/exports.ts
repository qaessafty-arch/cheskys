import { collection, doc, getCountFromServer, getDocs, limit, orderBy, query, serverTimestamp, startAfter, documentId, type DocumentSnapshot } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { auditedBatch, type Actor } from './audit';

/**
 * Data exports run in the developer's browser with their own (rules-checked)
 * read access. Secrets are removed and emails masked before anything is written
 * to a file; every export is recorded in export_jobs and the audit log with its
 * row count, size and SHA-256 checksum, so a file can be verified later. The
 * file itself never leaves the developer's device (no server storage is set up).
 */

export type ExportCategory = 'users' | 'leaderboard' | 'matches' | 'tournaments' | 'moderation' | 'security' | 'audit' | 'config' | 'reports';
export type ExportFormat = 'csv' | 'json';

export interface ExportDef {
  id: ExportCategory;
  label: string;
  collection: string;
  /** Field used for the date filter, if the records have one. */
  dateField?: string;
  description: string;
  /** Turn a stored record into an export row (after redaction). */
  pick?: (r: Record<string, unknown>) => Record<string, unknown>;
}

export const EXPORTS: ExportDef[] = [
  { id: 'users', label: 'User records', collection: 'users', dateField: 'createdAt',
    description: 'Profiles with emails masked; voice clips, tokens and secrets removed.' },
  { id: 'leaderboard', label: 'Ratings and leaderboard', collection: 'users', dateField: 'createdAt',
    description: 'Player id, name, rating and record only.',
    pick: r => ({ uid: r.uid, displayName: r.displayName, elo: r.elo, gamesPlayed: r.gamesPlayed, wins: r.wins, losses: r.losses, draws: r.draws }) },
  { id: 'matches', label: 'Match history (online)', collection: 'online_matches', dateField: 'createdAt',
    description: 'Online games: players, result, moves (PGN) and times.' },
  { id: 'tournaments', label: 'Tournament records', collection: 'tournaments', dateField: 'createdAt', description: 'All tournaments.' },
  { id: 'moderation', label: 'Moderation records', collection: 'moderation_events', dateField: 'at', description: 'Warnings, suspensions, bans, lifts, appeals and notes.' },
  { id: 'security', label: 'Security events', collection: 'security_events', dateField: 'at', description: 'Events reported by the app.' },
  { id: 'audit', label: 'Audit log', collection: 'admin_audit', dateField: 'at', description: 'Every privileged action.' },
  { id: 'config', label: 'Configuration history (backup)', collection: 'config_history', dateField: 'savedAt',
    description: 'Every saved platform configuration. Can be restored from the Backups section.' },
  { id: 'reports', label: 'Player reports and feedback', collection: 'feedbacks', dateField: 'createdAt', description: 'Reports, bug reports and appeals.' },
];

const SECRET_KEY = /(password|passwd|secret|token|api[_-]?key|private[_-]?key|session|credential|audio|idToken|refresh)/i;

export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at < 1) return '***';
  return email[0] + '***' + email.slice(at);
}

/** Converts Firestore values to plain JSON and removes or masks sensitive fields. */
export function redact(value: unknown, key = ''): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'object' && value !== null && typeof (value as any).toDate === 'function') return (value as any).toDate().toISOString();
  if (Array.isArray(value)) return value.map(v => redact(v));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY.test(k)) continue;
      out[k] = redact(v, k);
    }
    return out;
  }
  if (typeof value === 'string' && /email/i.test(key) && value.includes('@')) return maskEmail(value);
  if (typeof value === 'string' && value.startsWith('data:') && value.length > 200) return '[binary data removed]';
  return value;
}

function toMillis(v: unknown): number | null {
  if (v && typeof (v as any).toMillis === 'function') return (v as any).toMillis();
  if (typeof v === 'string') { const t = Date.parse(v); return Number.isNaN(t) ? null : t; }
  if (typeof v === 'number') return v;
  return null;
}

export function inRange(record: Record<string, unknown>, field: string | undefined, from: Date | null, to: Date | null): boolean {
  if (!field || (!from && !to)) return true;
  const t = toMillis(record[field]);
  if (t === null) return false;
  if (from && t < from.getTime()) return false;
  if (to && t > to.getTime()) return false;
  return true;
}

/** Nested objects are flattened to dotted columns; lists become JSON text. */
export function flatten(obj: Record<string, unknown>, prefix = '', out: Record<string, unknown> = {}): Record<string, unknown> {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v as Record<string, unknown>, key, out);
    else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return out;
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  // Spreadsheet formula injection: a cell starting with = + - @ would run as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(rows: Record<string, unknown>[]): string {
  const flat = rows.map(r => flatten(r));
  const cols: string[] = [];
  for (const r of flat) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  return [cols.map(csvCell).join(','), ...flat.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\r\n');
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

export async function countRecords(def: ExportDef): Promise<number> {
  const snap = await getCountFromServer(collection(db, def.collection));
  return snap.data().count;
}

export interface ExportResult {
  jobId: string;
  fileName: string;
  content: string;
  mime: string;
  rows: number;
  scanned: number;
  bytes: number;
  sha256: string;
}

const PAGE = 500;
/** Upper bound on documents read by one export (about $0.03 of reads). */
export const EXPORT_READ_CAP = 50_000;

export async function runExport(
  actor: Actor,
  def: ExportDef,
  opts: { format: ExportFormat; from: Date | null; to: Date | null; reason: string },
  onProgress: (scanned: number) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const rows: Record<string, unknown>[] = [];
  let cursor: DocumentSnapshot | null = null;
  let scanned = 0;
  for (;;) {
    if (signal?.aborted) throw Object.assign(new Error('Export cancelled.'), { code: 'cancelled' });
    const parts: any[] = [orderBy(documentId()), limit(PAGE)];
    if (cursor) parts.push(startAfter(cursor));
    const snap = await getDocs(query(collection(db, def.collection), ...parts));
    for (const d of snap.docs) {
      const raw = { id: d.id, ...d.data() } as Record<string, unknown>;
      if (!inRange(raw, def.dateField, opts.from, opts.to)) continue;
      const clean = redact(raw) as Record<string, unknown>;
      rows.push(def.pick ? { id: d.id, ...def.pick(clean) } : clean);
    }
    scanned += snap.docs.length;
    onProgress(scanned);
    if (snap.docs.length < PAGE || scanned >= EXPORT_READ_CAP) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  const content = opts.format === 'csv'
    ? toCSV(rows)
    : JSON.stringify({ category: def.id, exportedAt: new Date().toISOString(), filters: { from: opts.from?.toISOString() ?? null, to: opts.to?.toISOString() ?? null }, rows }, null, 2);
  const sha256 = await sha256Hex(content);
  const bytes = new TextEncoder().encode(content).length;
  const jobId = 'x' + sha256.slice(0, 20) + Date.now().toString(36);
  const fileName = `chesskys-${def.id}-${new Date().toISOString().slice(0, 10)}.${opts.format}`;
  await auditedBatch(actor, {
    action: 'export.create', category: def.id === 'config' ? 'backup' : 'export', target: `export_jobs/${jobId}`, targetLabel: def.label,
    reason: opts.reason, details: { category: def.id, format: opts.format, rows: rows.length, scanned, bytes, sha256, truncated: scanned >= EXPORT_READ_CAP },
  }, (batch, auditId) => {
    batch.set(doc(db, 'export_jobs', jobId), {
      category: def.id, format: opts.format, fileName, rows: rows.length, scanned, bytes, sha256,
      from: opts.from?.toISOString() ?? null, to: opts.to?.toISOString() ?? null, truncated: scanned >= EXPORT_READ_CAP,
      createdBy: actor.uid, createdByEmail: actor.email, createdAt: serverTimestamp(), reason: opts.reason.slice(0, 500), auditId,
    });
  });
  return { jobId, fileName, content, mime: opts.format === 'csv' ? 'text/csv' : 'application/json', rows: rows.length, scanned, bytes, sha256 };
}

export interface ExportJob {
  id: string; category: ExportCategory; format: ExportFormat; fileName: string; rows: number; bytes: number; sha256: string;
  createdByEmail: string; createdAt: Date | null; reason: string; truncated: boolean;
}

export async function listExportJobs(max = 50): Promise<ExportJob[]> {
  const snap = await getDocs(query(collection(db, 'export_jobs'), orderBy('createdAt', 'desc'), limit(max)));
  return snap.docs.map(d => ({ ...(d.data() as any), id: d.id, createdAt: d.data().createdAt?.toDate?.() ?? null }));
}

/** A file is genuine if its checksum matches a recorded export. */
export async function verifyExportFile(content: string): Promise<{ sha256: string; job: ExportJob | null }> {
  const sha256 = await sha256Hex(content);
  const jobs = await listExportJobs(500);
  return { sha256, job: jobs.find(j => j.sha256 === sha256) ?? null };
}

export function downloadFile(name: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
