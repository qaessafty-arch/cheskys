import { doc, collection, getDocs, query, orderBy, limit, where } from 'firebase/firestore';
import { db, safeSetDoc } from '../utils/firebase';
import { MatchLogRecord, GameMode, PieceColor } from '../types/chess';
import { apiV2, ensureMe, pgGamesEnabled } from './pgApi';

const LOCAL_STORAGE_LOGS_KEY = 'chesskys_match_history_logs';
const LOCAL_STORAGE_AUDIT_KEY = 'chesskys_system_audit_logs';

export interface AuditEvent {
  id: string;
  timestamp: string;
  category: 'auth' | 'game' | 'respect' | 'theme' | 'multiplayer' | 'puzzle' | 'system';
  message: string;
  details?: string;
  level: 'info' | 'success' | 'warn' | 'error';
}

// Logs from an earlier version that seeded made-up games into every player's history
const isSeededSample = (log: MatchLogRecord) => String(log?.id ?? '').startsWith('log-sample-');

export function getLocalGameLogs(): MatchLogRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const real = parsed.filter((log: MatchLogRecord) => !isSeededSample(log));
    if (real.length !== parsed.length) localStorage.setItem(LOCAL_STORAGE_LOGS_KEY, JSON.stringify(real));
    return real;
  } catch (e) {
    console.error('Error reading game logs from storage:', e);
    return [];
  }
}

export function saveLocalGameLogs(logs: MatchLogRecord[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_LOGS_KEY, JSON.stringify(logs.slice(0, 100)));
  } catch (e) {
    console.error('Error saving game logs to storage:', e);
  }
}

export async function logCompletedGame(record: Omit<MatchLogRecord, 'id' | 'date'> & { id?: string; userId?: string }): Promise<MatchLogRecord> {
  // A game with its own id is kept once.
  const kept = record.id ? getLocalGameLogs().find(l => l.id === record.id) : undefined;
  if (kept) return kept;
  const newLog: MatchLogRecord = {
    ...record,
    id: record.id ?? `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    date: new Date().toISOString()
  };

  // 1. Save to local storage
  const currentLogs = getLocalGameLogs();
  const updatedLogs = [newLog, ...currentLogs];
  saveLocalGameLogs(updatedLogs);

  // 2. Add audit event
  addAuditLog({
    category: 'game',
    level: newLog.result === 'win' || newLog.result === 'executed' ? 'success' : 'info',
    message: `Game Finished: ${newLog.mode.toUpperCase()} vs ${newLog.opponentName} (${newLog.result.toUpperCase()})`,
    details: `${newLog.reason} - Respect ${newLog.respectChange >= 0 ? '+' : ''}${newLog.respectChange}`
  });

  // 3. Save to the player's cloud history so it follows them to other devices. Guests have
  // no account to save it under (the database refuses a log that is not the player's own).
  if (record.userId && pgGamesEnabled()) {
    try {
      await ensureMe();
      const whole = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : undefined);
      await apiV2('POST', `/users/${encodeURIComponent(record.userId)}/game-logs`, {
        ...newLog,
        opponentElo: whole(newLog.opponentElo), movesCount: whole(newLog.movesCount),
        respectChange: whole(newLog.respectChange), eloChange: whole(newLog.eloChange),
      });
    } catch (err) {
      console.warn('Could not save game log to the server:', err);
    }
  } else if (record.userId) {
    try {
      await safeSetDoc(doc(db, 'game_logs', newLog.id), { ...newLog, userId: record.userId });
    } catch (err) {
      console.warn('Could not sync game log to Firestore (offline):', err);
    }
  }

  return newLog;
}

const CLOUD_LOG_LIMIT = 100;

const toLogRecord = (data: Record<string, unknown>): MatchLogRecord => {
  const { userId: _owner, ...log } = data;
  return log as unknown as MatchLogRecord;
};

/** The signed-in player's own games from the cloud, newest first. */
/** A Postgres game_logs row in the app's shape. */
const fromRow = (r: Record<string, any>): MatchLogRecord => ({
  id: r.id,
  date: new Date(r.date).toISOString(),
  mode: r.mode as GameMode,
  opponentName: r.opponent_name ?? '',
  opponentElo: r.opponent_elo ?? undefined,
  playerColor: (r.player_color === 'b' ? 'b' : 'w') as PieceColor,
  result: r.result,
  reason: r.reason ?? '',
  movesCount: r.moves_count ?? 0,
  timeControlName: r.time_control_name ?? '',
  pgn: r.pgn ?? '',
  finalFen: r.final_fen ?? '',
  respectChange: r.respect_change ?? 0,
  eloChange: r.elo_change ?? 0,
  accuracy: r.accuracy == null ? undefined : Number(r.accuracy),
});

export async function fetchCloudGameLogs(userId: string): Promise<MatchLogRecord[]> {
  if (pgGamesEnabled()) {
    await ensureMe();
    const rows = await apiV2<Record<string, any>[]>('GET', `/users/${encodeURIComponent(userId)}/game-logs`);
    return rows.map(fromRow);
  }
  const coll = collection(db, 'game_logs');
  try {
    const snap = await getDocs(query(coll, where('userId', '==', userId), orderBy('date', 'desc'), limit(CLOUD_LOG_LIMIT)));
    return snap.docs.map(d => toLogRecord(d.data()));
  } catch (err: any) {
    // Until the (userId, date) index is deployed, read the player's logs unordered and sort here.
    if (err?.code !== 'failed-precondition') throw err;
    const snap = await getDocs(query(coll, where('userId', '==', userId), limit(CLOUD_LOG_LIMIT)));
    return snap.docs.map(d => toLogRecord(d.data())).sort((a, b) => b.date.localeCompare(a.date));
  }
}

// The cloud history is read once per player per visit; games played afterwards are added
// to this device's history as they finish.
const syncedUsers = new Map<string, Promise<MatchLogRecord[]>>();

/**
 * Merges the player's cloud history into this device's history (by log id, newest first)
 * and returns the result. On failure the device's history is returned unchanged.
 */
export function syncGameLogs(userId: string): Promise<MatchLogRecord[]> {
  const pending = syncedUsers.get(userId);
  if (pending) return pending.then(() => getLocalGameLogs());
  const run = fetchCloudGameLogs(userId).then(cloud => {
    const byId = new Map<string, MatchLogRecord>();
    for (const log of [...getLocalGameLogs(), ...cloud]) if (log?.id && !byId.has(log.id)) byId.set(log.id, log);
    const merged = [...byId.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    saveLocalGameLogs(merged);
    return merged;
  });
  syncedUsers.set(userId, run);
  run.catch(err => {
    console.warn('Could not load cloud game history:', err?.message ?? err);
    syncedUsers.delete(userId);
  });
  return run.catch(() => getLocalGameLogs());
}

export function clearGameLogs(): void {
  try {
    localStorage.removeItem(LOCAL_STORAGE_LOGS_KEY);
    addAuditLog({
      category: 'system',
      level: 'warn',
      message: 'User cleared local match history logs.'
    });
  } catch (e) {
    console.error('Failed to clear logs:', e);
  }
}

// ----------------------------------------------------------------------------
// AUDIT EVENT LOGGING
// ----------------------------------------------------------------------------

export function getAuditLogs(): AuditEvent[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_AUDIT_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function addAuditLog(event: Omit<AuditEvent, 'id' | 'timestamp'>): void {
  try {
    const newEvent: AuditEvent = {
      ...event,
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString()
    };
    const current = getAuditLogs();
    const updated = [newEvent, ...current].slice(0, 150);
    localStorage.setItem(LOCAL_STORAGE_AUDIT_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to append audit log:', e);
  }
}

// ----------------------------------------------------------------------------
// PGN & DATA EXPORTS
// ----------------------------------------------------------------------------

export function exportLogsToPGN(logs: MatchLogRecord[]): string {
  return logs
    .map(log => {
      const dateStr = log.date.split('T')[0].replace(/-/g, '.');
      const white = log.playerColor === 'w' ? 'Player' : log.opponentName;
      const black = log.playerColor === 'b' ? 'Player' : log.opponentName;
      const resultStr = log.result === 'win' || log.result === 'executed'
        ? (log.playerColor === 'w' ? '1-0' : '0-1')
        : log.result === 'loss'
        ? (log.playerColor === 'w' ? '0-1' : '1-0')
        : '1/2-1/2';

      return [
        `[Event "Cheskys Match - ${log.mode}"]`,
        `[Site "Erbil Citadel, Kurdistan"]`,
        `[Date "${dateStr}"]`,
        `[White "${white}"]`,
        `[Black "${black}"]`,
        `[Result "${resultStr}"]`,
        `[TimeControl "${log.timeControlName}"]`,
        `[Termination "${log.reason}"]`,
        '',
        log.pgn || '1. e4 e5',
        ''
      ].join('\n');
    })
    .join('\n\n');
}

export function exportLogsToJSON(logs: MatchLogRecord[]): string {
  return JSON.stringify(logs, null, 2);
}
