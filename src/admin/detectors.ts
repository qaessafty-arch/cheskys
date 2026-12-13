import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import * as live from '../services/liveDb';
import { db } from '../utils/firebase';
import { auditedBatch, type Actor } from './audit';
import type { SecurityThresholds } from './platformConfig';

/**
 * Integrity and abuse checks over data Cheskys actually stores. They only
 * flag; a person reviews every finding (open, investigating, false positive,
 * resolved) and decides on any sanction. Nothing here bans anyone.
 */

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type ReviewStatus = 'open' | 'investigating' | 'false_positive' | 'resolved';

export interface Finding {
  id: string;
  kind: 'win_trading' | 'rating_anomaly' | 'signup_burst' | 'denied_burst' | 'client_reports';
  title: string;
  severity: Severity;
  /** 0..1, how sure the heuristic is. */
  confidence: number;
  subject: string;
  subjectUid?: string;
  explanation: string;
  evidence: string[];
  recommendation: string;
  detectedAt: Date;
}

export interface MatchRecord {
  id: string;
  white: string; black: string;
  whiteName?: string; blackName?: string;
  winner: 'w' | 'b' | 'draw' | null;
  status: string;
  plies: number | null;
  at: number | null;
}

export interface UserRecord { uid: string; displayName: string; elo: number | null; gamesPlayed: number | null; createdAt: number | null }
export interface ClientEvent { reporterUid: string; kind: string; detail: string; page: string; at: number | null }

const FINISHED = new Set(['completed', 'checkmate', 'resigned', 'draw', 'timeout', 'abandoned']);

export function severityFor(confidence: number): Severity {
  if (confidence >= 0.9) return 'critical';
  if (confidence >= 0.75) return 'high';
  if (confidence >= 0.5) return 'medium';
  return 'low';
}

/**
 * Win trading: the same two accounts finish many games in 24 hours and one side
 * wins every time, more so when the games are very short.
 */
export function detectWinTrading(matches: MatchRecord[], t: SecurityThresholds, now = Date.now()): Finding[] {
  const day = 24 * 3600e3;
  const pairs = new Map<string, MatchRecord[]>();
  for (const m of matches) {
    if (!FINISHED.has(m.status) || !m.white || !m.black || m.white === m.black) continue;
    if (m.at !== null && now - m.at > day) continue;
    const key = [m.white, m.black].sort().join('|');
    pairs.set(key, [...(pairs.get(key) ?? []), m]);
  }
  const out: Finding[] = [];
  for (const [key, games] of pairs) {
    if (games.length < t.winTradingGames) continue;
    const winners = games.map(g => (g.winner === 'w' ? g.white : g.winner === 'b' ? g.black : null));
    const decisive = winners.filter(Boolean) as string[];
    if (decisive.length < t.winTradingGames) continue;
    const top = decisive.sort((a, b) => decisive.filter(x => x === b).length - decisive.filter(x => x === a).length)[0];
    const share = decisive.filter(w => w === top).length / games.length;
    if (share < 0.9) continue;
    const short = games.filter(g => g.plies !== null && g.plies < 20).length;
    const confidence = Math.min(0.97, 0.45 + 0.05 * (games.length - t.winTradingGames) + 0.3 * (short / games.length) + 0.1 * share);
    const loser = key.split('|').find(u => u !== top)!;
    const nameOf = (uid: string) => games.find(g => g.white === uid)?.whiteName || games.find(g => g.black === uid)?.blackName || uid;
    out.push({
      id: `win_trading_${key.replace('|', '_')}`,
      kind: 'win_trading', title: 'Possible win trading', severity: severityFor(confidence), confidence,
      subject: `${nameOf(top)} vs ${nameOf(loser)}`, subjectUid: top,
      explanation: `${games.length} games between the same two accounts in 24 hours; ${nameOf(top)} won ${Math.round(share * 100)}% of them.`,
      evidence: games.slice(0, 10).map(g => `Game ${g.id}: ${g.winner === 'draw' ? 'draw' : (g.winner === 'w' ? nameOf(g.white) : nameOf(g.black)) + ' won'}${g.plies !== null ? `, ${g.plies} moves (plies)` : ''}`),
      recommendation: 'Open both profiles and the games. Rating farming often uses quick resignations. Warn or suspend only after checking the games.',
      detectedAt: new Date(now),
    });
  }
  return out;
}

/**
 * Ratings the rules could not have produced: each game moves a rating by at
 * most 64, so elo above start + 64 × games (plus a margin) was set some other way.
 */
export function detectRatingAnomalies(users: UserRecord[], t: SecurityThresholds, staffUids: Set<string>, now = Date.now()): Finding[] {
  const out: Finding[] = [];
  for (const u of users) {
    if (u.elo === null || staffUids.has(u.uid)) continue;
    const games = Math.max(0, u.gamesPlayed ?? 0);
    const ceiling = 1200 + 64 * games + t.ratingSlack;
    if (u.elo <= ceiling) continue;
    const excess = u.elo - ceiling;
    const confidence = Math.min(0.95, 0.6 + excess / 2000);
    out.push({
      id: `rating_${u.uid}`, kind: 'rating_anomaly', title: 'Rating higher than games allow', severity: severityFor(confidence), confidence,
      subject: u.displayName, subjectUid: u.uid,
      explanation: `Rating ${u.elo} after ${games} games; the most those games allow is about ${ceiling - t.ratingSlack}.`,
      evidence: [`elo ${u.elo}`, `gamesPlayed ${games}`, `allowed ceiling with margin ${ceiling}`],
      recommendation: 'Check whether staff set this rating on purpose (audit log). If not, reset it and look for other accounts on the same pattern.',
      detectedAt: new Date(now),
    });
  }
  return out;
}

/** Many new accounts in a single hour, a sign of automated sign-ups. */
export function detectSignupBursts(users: UserRecord[], t: SecurityThresholds, now = Date.now()): Finding[] {
  const hour = 3600e3;
  const buckets = new Map<number, UserRecord[]>();
  for (const u of users) {
    if (u.createdAt === null || now - u.createdAt > 7 * 24 * hour) continue;
    const b = Math.floor(u.createdAt / hour);
    buckets.set(b, [...(buckets.get(b) ?? []), u]);
  }
  const out: Finding[] = [];
  for (const [b, list] of buckets) {
    if (list.length < t.signupBurstPerHour) continue;
    const ratio = list.length / t.signupBurstPerHour;
    const confidence = Math.min(0.9, 0.4 + 0.15 * ratio);
    const start = new Date(b * hour);
    out.push({
      id: `signup_${b}`, kind: 'signup_burst', title: 'Burst of new accounts', severity: severityFor(confidence), confidence,
      subject: `${list.length} accounts, ${start.toISOString().slice(0, 13).replace('T', ' ')}:00 UTC`,
      explanation: `${list.length} accounts were created in one hour (threshold ${t.signupBurstPerHour}).`,
      evidence: list.slice(0, 12).map(u => `${u.displayName} (${u.uid})`),
      recommendation: 'Look for similar names. If they are automated, turn registration off for a while from Global Controls.',
      detectedAt: new Date(now),
    });
  }
  return out;
}

/** Repeated "permission denied" reports from one account: probing for staff powers or a broken client. */
export function detectDeniedBursts(events: ClientEvent[], t: SecurityThresholds, now = Date.now()): Finding[] {
  const byUser = new Map<string, ClientEvent[]>();
  for (const e of events) {
    if (e.at !== null && now - e.at > 24 * 3600e3) continue;
    if (e.kind !== 'permission_denied' && e.kind !== 'admin_route_denied') continue;
    byUser.set(e.reporterUid, [...(byUser.get(e.reporterUid) ?? []), e]);
  }
  const out: Finding[] = [];
  for (const [uid, list] of byUser) {
    const adminTries = list.filter(e => e.kind === 'admin_route_denied').length;
    if (list.length < t.deniedPerDay && adminTries < 3) continue;
    const confidence = Math.min(0.85, 0.35 + 0.02 * list.length + 0.1 * adminTries);
    out.push({
      id: `denied_${uid}`, kind: 'denied_burst', title: adminTries ? 'Repeated attempts to open admin tools' : 'Repeated permission errors',
      severity: severityFor(confidence), confidence, subject: uid, subjectUid: uid,
      explanation: `${list.length} refused actions reported in 24 hours${adminTries ? `, ${adminTries} of them on the command center` : ''}. These reports come from the player's own browser and could be faked or caused by a bug.`,
      evidence: list.slice(0, 10).map(e => `${e.kind} on ${e.page || '?'}: ${e.detail}`),
      recommendation: 'Usually a bug or curiosity. Put the account under investigation if it continues; the rules already refused every attempt.',
      detectedAt: new Date(now),
    });
  }
  return out;
}

export interface ScanData { matches: MatchRecord[]; users: UserRecord[]; events: ClientEvent[]; scannedAt: Date; reads: number }

const ms = (v: any): number | null => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'string' ? (Number.isNaN(Date.parse(v)) ? null : Date.parse(v)) : typeof v === 'number' ? v : null);

/** Reads the recent data the checks need (bounded: about 1,500 reads at most). */
export async function loadScanData(): Promise<ScanData> {
  const [m, u, e] = await Promise.all([
    live.getDocs(live.query(live.collection(db, 'online_matches'), live.orderBy('createdAt', 'desc'), live.limit(500))).catch(() => null),
    getDocs(query(collection(db, 'users'), orderBy('elo', 'desc'), limit(500))).catch(() => null),
    getDocs(query(collection(db, 'security_events'), orderBy('at', 'desc'), limit(500))).catch(() => null),
  ]);
  const newest = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(500))).catch(() => null);
  const users = new Map<string, UserRecord>();
  for (const d of [...(u?.docs ?? []), ...(newest?.docs ?? [])]) {
    const x = d.data();
    users.set(d.id, { uid: d.id, displayName: x.displayName || d.id, elo: typeof x.elo === 'number' ? x.elo : null, gamesPlayed: typeof x.gamesPlayed === 'number' ? x.gamesPlayed : null, createdAt: ms(x.createdAt) });
  }
  return {
    matches: (m?.docs ?? []).map(d => {
      const x = d.data();
      const moves = Array.isArray(x.moves) ? x.moves.length : typeof x.pgn === 'string' && x.pgn ? x.pgn.split(/\s+/).filter((t: string) => !/^\d+\.$/.test(t)).length : null;
      return { id: d.id, white: x.whitePlayer?.uid || x.whiteId || '', black: x.blackPlayer?.uid || x.blackId || '', whiteName: x.whitePlayer?.displayName, blackName: x.blackPlayer?.displayName, winner: x.winner ?? null, status: x.status || '', plies: moves, at: ms(x.updatedAt) ?? ms(x.createdAt) };
    }),
    users: [...users.values()],
    events: (e?.docs ?? []).map(d => { const x = d.data(); return { reporterUid: x.reporterUid, kind: x.kind, detail: x.detail || '', page: x.page || '', at: ms(x.at) }; }),
    scannedAt: new Date(),
    reads: (m?.size ?? 0) + (u?.size ?? 0) + (e?.size ?? 0) + (newest?.size ?? 0),
  };
}

export function runDetections(data: ScanData, t: SecurityThresholds, staffUids: Set<string>): Finding[] {
  const now = data.scannedAt.getTime();
  return [
    ...detectWinTrading(data.matches, t, now),
    ...detectRatingAnomalies(data.users, t, staffUids, now),
    ...detectSignupBursts(data.users, t, now),
    ...detectDeniedBursts(data.events, t, now),
  ].sort((a, b) => b.confidence - a.confidence);
}

export interface Review { status: ReviewStatus; note: string; updatedBy: string; updatedAt: Date | null }

export async function loadReviews(): Promise<Map<string, Review>> {
  const snap = await getDocs(query(collection(db, 'security_reviews'), limit(500)));
  return new Map(snap.docs.map(d => [d.id, { status: d.data().status, note: d.data().note || '', updatedBy: d.data().updatedBy, updatedAt: d.data().updatedAt?.toDate?.() ?? null }]));
}

export async function reviewFinding(actor: Actor, finding: Finding, status: ReviewStatus, note: string): Promise<void> {
  await auditedBatch(actor, {
    action: `security.review.${status}`, category: 'security', target: `security_reviews/${finding.id}`, targetLabel: finding.title,
    reason: note, details: { kind: finding.kind, subject: finding.subject, confidence: finding.confidence },
  }, (batch, auditId) => {
    batch.set(doc(db, 'security_reviews', finding.id), {
      status, note: note.slice(0, 2000), kind: finding.kind, title: finding.title, subject: finding.subject, subjectUid: finding.subjectUid ?? null,
      severity: finding.severity, confidence: finding.confidence, updatedBy: actor.uid, updatedAt: serverTimestamp(), auditId,
    });
  });
}

/** Live feed of app-reported events (newest first). */
/**
 * Live feed of the newest events: the first delivery reads `max` documents, after
 * that each new event costs one read (polling re-read all of them every time).
 */
export function subscribeClientEvents(max: number, onData: (rows: any[]) => void, onError: (e: unknown) => void) {
  return onSnapshot(
    query(collection(db, 'security_events'), orderBy('at', 'desc'), limit(max)),
    snap => onData(snap.docs.map(d => ({ id: d.id, ...(d.data() as any), at: d.data().at?.toDate?.() ?? null }))),
    onError,
  );
}

export async function listClientEvents(max = 100) {
  const snap = await getDocs(query(collection(db, 'security_events'), orderBy('at', 'desc'), limit(max)));
  return snap.docs.map(d => ({ id: d.id, ...(d.data() as any), at: d.data().at?.toDate?.() ?? null }));
}

