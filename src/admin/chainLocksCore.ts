/**
 * Chain locks (the rules, with no Firebase dependency so the game server shares them): the owner closes parts of the app so that only chosen people can open them.
 *
 * system_configs/locks says which targets are locked and which staff roles still get in.
 * Everyone can read it, so the app can draw the chains. lock_grants/{uid} lists the targets
 * one person may open anyway; only that person and staff can read it, so the list of who has
 * access is not public. Only super admins can write either, each change audited
 * (firestore.rules). Super admins (the owner) can always open everything.
 *
 * The game server checks the same rule before serving locked features that it runs (the
 * Academy's KÛRO API, the leaderboard): server/security/chainLocks.ts. Screens that run
 * entirely in the browser (the analysis board, bot games) are closed by the app itself.
 */
import type { GameMode } from '../types/chess';
import type { StaffRole } from './roles';

export type LockKind = 'section' | 'screen' | 'panel';

export interface LockTarget {
  id: string;
  label: string;
  kind: LockKind;
  /** The section a screen belongs to, for grouping in the manager. */
  parent?: string;
  /** Game modes this target closes. */
  modes: GameMode[];
  /** What players see closed, in plain words. */
  impact: string;
}

/** Everything that can be chained. Home, Settings and the sign-in screen never can. */
export const LOCK_TARGETS: LockTarget[] = [
  // Phase 1: the sidebar sections and the profile page.
  { id: 'play', label: 'Play', kind: 'section', modes: ['multiplayer', 'ai', 'pass_and_play', 'private_room', 'online_match'], impact: 'Every way to play: online, bots, pass and play and private rooms.' },
  { id: 'puzzles', label: 'Puzzles', kind: 'section', modes: ['puzzle', 'daily_puzzle', 'puzzle_race', 'puzzle_practice'], impact: 'Puzzles, the daily puzzle, the puzzle race and the tactics trainer.' },
  { id: 'analysis', label: 'Analysis', kind: 'section', modes: ['analysis'], impact: 'The analysis board.' },
  { id: 'learn', label: 'Learn', kind: 'section', modes: ['coach', 'academy'], impact: 'The coach and the Academy, including KÛRO earning and the shop.' },
  { id: 'shop', label: 'Shop', kind: 'section', modes: ['shop'], impact: 'The shop: buying, equipping and the inventory.' },
  { id: 'watch', label: 'Watch', kind: 'section', modes: ['watch'], impact: 'Watching live games.' },
  { id: 'tournaments', label: 'Tournaments', kind: 'section', modes: ['tournament'], impact: 'The tournaments section.' },
  { id: 'friends', label: 'Friends', kind: 'section', modes: [], impact: 'The friends panel.' },
  { id: 'profile', label: 'Profile', kind: 'section', modes: ['profile_page'], impact: 'Player profile pages.' },
  // Screens inside a section.
  { id: 'screen.multiplayer', label: 'Play online', kind: 'screen', parent: 'play', modes: ['multiplayer', 'online_match'], impact: 'Online games and matchmaking.' },
  { id: 'screen.ai', label: 'Play bots', kind: 'screen', parent: 'play', modes: ['ai'], impact: 'Games against bots.' },
  { id: 'screen.pass_and_play', label: 'Pass and play', kind: 'screen', parent: 'play', modes: ['pass_and_play'], impact: 'Two players on one device.' },
  { id: 'screen.private_room', label: 'Private room', kind: 'screen', parent: 'play', modes: ['private_room'], impact: 'Private rooms.' },
  { id: 'screen.daily_puzzle', label: 'Daily puzzle', kind: 'screen', parent: 'puzzles', modes: ['daily_puzzle'], impact: 'The daily puzzle.' },
  { id: 'screen.puzzle_race', label: 'Puzzle race', kind: 'screen', parent: 'puzzles', modes: ['puzzle_race'], impact: 'The puzzle race.' },
  { id: 'screen.puzzle_practice', label: 'Tactics trainer', kind: 'screen', parent: 'puzzles', modes: ['puzzle_practice'], impact: 'The tactics trainer.' },
  { id: 'screen.academy', label: 'Academy', kind: 'screen', parent: 'learn', modes: ['academy'], impact: 'The Academy, KÛRO earning and the shop.' },
  { id: 'screen.coach', label: 'Coach', kind: 'screen', parent: 'learn', modes: ['coach'], impact: 'The AI coach.' },
  // Phase 2: dashboard panels.
  { id: 'panel.home.daily', label: 'Home: Daily puzzle panel', kind: 'panel', modes: [], impact: 'The daily puzzle panel on Home.' },
  { id: 'panel.home.recent', label: 'Home: Recent games panel', kind: 'panel', modes: [], impact: 'The recent games panel on Home.' },
  { id: 'panel.home.stats', label: 'Home: Your stats panel', kind: 'panel', modes: [], impact: 'The stats panel on Home.' },
  { id: 'panel.leaderboard', label: 'Leaderboard', kind: 'panel', modes: ['leaderboard'], impact: 'The leaderboard, in the app and from the server.' },
];

export const LOCK_TARGET_IDS = LOCK_TARGETS.map(t => t.id);
export const lockTarget = (id: string) => LOCK_TARGETS.find(t => t.id === id);

/** Staff roles that can be let through a lock (super admins always are). */
export const LOCK_ROLES: StaffRole[] = ['admin', 'moderator'];

export interface TargetLock {
  locked: boolean;
  /** Staff roles that may still open it. */
  roles: StaffRole[];
  /** Shown to players on the lock screen. */
  note: string;
  lockedAt: number | null;
  lockedBy: string | null;
}

export interface LockConfig {
  version: number;
  targets: Record<string, TargetLock>;
  updatedAt: Date | null;
  updatedBy: string | null;
}

export const EMPTY_LOCKS: LockConfig = { version: 0, targets: {}, updatedAt: null, updatedBy: null };
export const NOTE_MAX = 200;
export const GRANT_MAX = 40;

/** Reads a stored config defensively: unknown targets are dropped, broken values mean "open". */
export function parseLocks(raw: unknown): LockConfig {
  if (!raw || typeof raw !== 'object') return EMPTY_LOCKS;
  const d = raw as Record<string, any>;
  const targets: Record<string, TargetLock> = {};
  const src = d.targets && typeof d.targets === 'object' ? d.targets : {};
  for (const id of LOCK_TARGET_IDS) {
    const t = src[id];
    if (!t || typeof t !== 'object') continue;
    targets[id] = {
      locked: t.locked === true,
      roles: Array.isArray(t.roles) ? t.roles.filter((r: unknown): r is StaffRole => LOCK_ROLES.includes(r as StaffRole)) : [],
      note: typeof t.note === 'string' ? t.note.slice(0, NOTE_MAX) : '',
      lockedAt: typeof t.lockedAt === 'number' ? t.lockedAt : null,
      lockedBy: typeof t.lockedBy === 'string' ? t.lockedBy : null,
    };
  }
  return {
    version: typeof d.version === 'number' && Number.isInteger(d.version) && d.version >= 0 ? d.version : 0,
    targets,
    updatedAt: d.updatedAt && typeof d.updatedAt.toDate === 'function' ? d.updatedAt.toDate() : null,
    updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : null,
  };
}

/** Problems with a set of target locks, in plain words (empty when valid). */
export function validateTargets(targets: Record<string, TargetLock>): string[] {
  const out: string[] = [];
  for (const [id, t] of Object.entries(targets)) {
    if (!lockTarget(id)) { out.push(`"${id}" is not something that can be locked.`); continue; }
    if (typeof t.locked !== 'boolean') out.push(`${id}: locked must be true or false.`);
    if (!Array.isArray(t.roles) || t.roles.some(r => !LOCK_ROLES.includes(r))) out.push(`${id}: roles must be admin and/or moderator.`);
    if (typeof t.note !== 'string' || t.note.length > NOTE_MAX) out.push(`${id}: the note must be at most ${NOTE_MAX} characters.`);
  }
  return out;
}

export function validateGrant(targets: unknown): string[] {
  if (!Array.isArray(targets)) return ['The grant must be a list of targets.'];
  if (targets.length > GRANT_MAX) return [`At most ${GRANT_MAX} targets per person.`];
  return targets.filter(t => typeof t !== 'string' || !lockTarget(t)).map(t => `"${String(t)}" is not something that can be locked.`);
}

/** Who is asking: their staff role (null for players) and the targets granted to them. */
export interface Viewer {
  role: StaffRole | null;
  grants: readonly string[];
}

/** Whether this viewer may open a target. Open targets are open to all. */
export function canOpen(cfg: LockConfig, targetId: string, viewer: Viewer): boolean {
  const t = cfg.targets[targetId];
  if (!t?.locked) return true;
  if (viewer.role === 'super_admin') return true;
  if (viewer.role && t.roles.includes(viewer.role)) return true;
  return viewer.grants.includes(targetId);
}

/** The targets that guard a game mode: its section first, then its screen. */
export function targetsForMode(mode: GameMode): LockTarget[] {
  return LOCK_TARGETS.filter(t => t.modes.includes(mode)).sort((a, b) => (a.kind === 'section' ? -1 : 0) - (b.kind === 'section' ? -1 : 0));
}

/** The first locked target that keeps this viewer out of a mode, or null when they may enter. */
export function blockingTarget(cfg: LockConfig, mode: GameMode, viewer: Viewer): LockTarget | null {
  return targetsForMode(mode).find(t => !canOpen(cfg, t.id, viewer)) ?? null;
}

/** How a target looks to this viewer: open, locked but they may enter, or closed to them. */
export type LockView = 'open' | 'unlocked-for-you' | 'locked';
export function lockView(cfg: LockConfig, targetId: string, viewer: Viewer): LockView {
  if (!cfg.targets[targetId]?.locked) return 'open';
  return canOpen(cfg, targetId, viewer) ? 'unlocked-for-you' : 'locked';
}

/** Lines describing what changes between two lock configs, for the confirmation and the audit log. */
export function diffLocks(a: Record<string, TargetLock>, b: Record<string, TargetLock>): string[] {
  const out: string[] = [];
  for (const t of LOCK_TARGETS) {
    const x = a[t.id], y = b[t.id];
    const xl = !!x?.locked, yl = !!y?.locked;
    if (xl !== yl) out.push(`${t.label}: ${xl ? 'locked' : 'open'} → ${yl ? 'locked' : 'open'}`);
    else if (yl) {
      const xr = (x?.roles ?? []).join(', ') || 'none', yr = (y?.roles ?? []).join(', ') || 'none';
      if (xr !== yr) out.push(`${t.label}: roles allowed ${xr} → ${yr}`);
      if ((x?.note ?? '') !== (y?.note ?? '')) out.push(`${t.label}: note changed`);
    }
  }
  return out;
}

