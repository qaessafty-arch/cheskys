import { doc, collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db, safeSetDoc } from '../utils/firebase';
import { MatchLogRecord, GameMode, PieceColor } from '../types/chess';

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

export async function logCompletedGame(record: Omit<MatchLogRecord, 'id' | 'date'> & { userId?: string }): Promise<MatchLogRecord> {
  const newLog: MatchLogRecord = {
    ...record,
    id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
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

  // 3. Persist to Firestore if available
  try {
    const ref = doc(db, 'game_logs', newLog.id);
    await safeSetDoc(ref, {
      ...newLog,
      userId: record.userId || 'guest'
    });
  } catch (err) {
    console.warn('Could not sync game log to Firestore (offline/guest):', err);
  }

  return newLog;
}

export async function fetchCloudGameLogs(userId: string): Promise<MatchLogRecord[]> {
  try {
    const coll = collection(db, 'game_logs');
    const q = query(coll, orderBy('date', 'desc'), limit(50));
    const snap = await getDocs(q);
    const logs: MatchLogRecord[] = [];
    snap.forEach(d => {
      logs.push(d.data() as MatchLogRecord);
    });
    return logs;
  } catch (err) {
    console.warn('Could not fetch cloud game logs:', err);
    return getLocalGameLogs();
  }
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
        `[Event "Chesskys Match - ${log.mode}"]`,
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
