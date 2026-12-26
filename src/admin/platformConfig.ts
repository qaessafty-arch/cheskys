import { subscribeConfig } from '../system/configFeed';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../utils/firebase';

/**
 * Platform switches and settings, stored in system_configs/platform (readable by
 * everyone, written by super admins only, every save audited and versioned in
 * config_history). Server switches are enforced by firestore.rules; panels and
 * modes only hide parts of the app, which keep their data.
 */

export type SwitchId = 'matchmaking' | 'onlinePlay' | 'tournaments' | 'chat' | 'friendRequests' | 'registration' | 'guestAccess' | 'notifications';
export type PanelId = 'puzzles' | 'analysis' | 'learn' | 'tournaments' | 'friends' | 'leaderboard';
export type ModeId = 'ai' | 'pass_and_play' | 'coach' | 'daily_puzzle' | 'puzzle_practice' | 'authoring';
export type AnnouncementTone = 'info' | 'warning' | 'critical';

export interface SwitchDef { id: SwitchId; label: string; impact: string; critical: boolean }
export interface PanelDef { id: PanelId; label: string; impact: string }
export interface ModeDef { id: ModeId; label: string; impact: string }

export const SWITCHES: SwitchDef[] = [
  { id: 'onlinePlay', label: 'Online multiplayer', critical: true,
    impact: 'No new online games or private rooms. Games already running finish normally. Bot games are not affected.' },
  { id: 'matchmaking', label: 'Matchmaking', critical: false,
    impact: 'Players cannot join the matchmaking queue. Private rooms and running games still work.' },
  { id: 'tournaments', label: 'Tournaments', critical: false,
    impact: 'Tournaments cannot be created, joined or updated. Existing tournaments are kept as they are.' },
  { id: 'chat', label: 'Chat', critical: false,
    impact: 'No new messages in games, rooms or private chats. Existing messages stay visible.' },
  { id: 'friendRequests', label: 'Friend requests', critical: false,
    impact: 'Players cannot send new friend requests. Existing friends and pending requests are kept.' },
  { id: 'registration', label: 'Account registration', critical: true,
    impact: 'New accounts cannot be created. Existing players sign in normally.' },
  { id: 'guestAccess', label: 'Guest access to online play', critical: false,
    impact: 'Signed-out visitors cannot create or join online games and rooms. They can still play bots, puzzles and analysis.' },
  { id: 'notifications', label: 'Notifications', critical: false,
    impact: 'Players cannot send each other notifications (invites, alerts). Existing notifications stay.' },
];

export const PANELS: PanelDef[] = [
  { id: 'puzzles', label: 'Puzzles', impact: 'Hides the puzzles section. Puzzle progress is kept.' },
  { id: 'analysis', label: 'Analysis', impact: 'Hides the analysis board.' },
  { id: 'learn', label: 'Learn (coach)', impact: 'Hides the learning and coach section.' },
  { id: 'tournaments', label: 'Tournaments', impact: 'Hides the tournaments section. Use the Tournaments switch to stop activity on the server.' },
  { id: 'friends', label: 'Friends', impact: 'Hides the friends panel. Friendships are kept.' },
  { id: 'leaderboard', label: 'Leaderboard', impact: 'Hides the leaderboard. Ratings keep updating.' },
];

export const MODES: ModeDef[] = [
  { id: 'ai', label: 'Play against bots', impact: 'Hides bot games, the default home screen. Players see a notice instead.' },
  { id: 'pass_and_play', label: 'Pass and play', impact: 'Hides two-players-one-device games.' },
  { id: 'coach', label: 'AI coach', impact: 'Hides the coach.' },
  { id: 'daily_puzzle', label: 'Daily puzzle', impact: 'Hides the daily puzzle.' },
  { id: 'puzzle_practice', label: 'Puzzle practice', impact: 'Hides puzzle practice.' },
  { id: 'authoring', label: 'Puzzle builder', impact: 'Hides the puzzle builder. Authored puzzles are kept.' },
];

export interface SecurityThresholds {
  /** Same two players, one always winning, at least this many games in 24 hours. */
  winTradingGames: number;
  /** New accounts in one hour before it counts as a burst. */
  signupBurstPerHour: number;
  /** Elo above what the games played allow (start rating + 64 per game) before flagging. */
  ratingSlack: number;
  /** App-reported permission errors from one account in 24 hours. */
  deniedPerDay: number;
}

export interface PlatformConfig {
  version: number;
  switches: Record<SwitchId, boolean>;
  panels: Record<PanelId, boolean>;
  modes: Record<ModeId, boolean>;
  announcement: { text: string; tone: AnnouncementTone; active: boolean };
  limits: { chatMessageMax: number };
  security: SecurityThresholds;
  emergency: { active: boolean; since: string | null; restore: Omit<PlatformConfig, 'version' | 'emergency' | 'updatedAt' | 'updatedBy' | 'reason'> | null };
  updatedAt: Date | null;
  updatedBy: string | null;
  reason: string;
}

const allTrue = <K extends string>(ids: K[]) => Object.fromEntries(ids.map(id => [id, true])) as Record<K, boolean>;

export const DEFAULT_THRESHOLDS: SecurityThresholds = { winTradingGames: 4, signupBurstPerHour: 25, ratingSlack: 150, deniedPerDay: 20 };

export const DEFAULT_PLATFORM: PlatformConfig = {
  version: 0,
  switches: allTrue(SWITCHES.map(s => s.id)),
  panels: allTrue(PANELS.map(p => p.id)),
  modes: allTrue(MODES.map(m => m.id)),
  announcement: { text: '', tone: 'info', active: false },
  limits: { chatMessageMax: 2000 },
  security: DEFAULT_THRESHOLDS,
  emergency: { active: false, since: null, restore: null },
  updatedAt: null,
  updatedBy: null,
  reason: '',
};

const bool = (v: unknown, fallback = true) => (typeof v === 'boolean' ? v : fallback);
const int = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;

function boolMap<K extends string>(ids: K[], raw: unknown): Record<K, boolean> {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(ids.map(id => [id, bool(src[id])])) as Record<K, boolean>;
}

/** Reads a stored config defensively: unknown or broken values fall back to "on". */
export function parsePlatformConfig(raw: unknown): PlatformConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_PLATFORM;
  const d = raw as Record<string, any>;
  const a = d.announcement && typeof d.announcement === 'object' ? d.announcement : {};
  const sec = d.security && typeof d.security === 'object' ? d.security : {};
  const em = d.emergency && typeof d.emergency === 'object' ? d.emergency : {};
  return {
    version: int(d.version, 0, 0, Number.MAX_SAFE_INTEGER),
    switches: boolMap(SWITCHES.map(s => s.id), d.switches),
    panels: boolMap(PANELS.map(p => p.id), d.panels),
    modes: boolMap(MODES.map(m => m.id), d.modes),
    announcement: {
      text: typeof a.text === 'string' ? a.text.slice(0, 500) : '',
      tone: a.tone === 'warning' || a.tone === 'critical' ? a.tone : 'info',
      active: a.active === true && typeof a.text === 'string' && a.text.trim().length > 0,
    },
    limits: { chatMessageMax: int(d.limits?.chatMessageMax, 2000, 1, 2000) },
    security: {
      winTradingGames: int(sec.winTradingGames, DEFAULT_THRESHOLDS.winTradingGames, 2, 50),
      signupBurstPerHour: int(sec.signupBurstPerHour, DEFAULT_THRESHOLDS.signupBurstPerHour, 2, 10000),
      ratingSlack: int(sec.ratingSlack, DEFAULT_THRESHOLDS.ratingSlack, 0, 5000),
      deniedPerDay: int(sec.deniedPerDay, DEFAULT_THRESHOLDS.deniedPerDay, 1, 1000),
    },
    emergency: {
      active: em.active === true,
      since: typeof em.since === 'string' ? em.since : null,
      restore: em.restore && typeof em.restore === 'object' ? stripMeta(parsePlatformConfig({ ...em.restore, version: 0 })) : null,
    },
    updatedAt: d.updatedAt && typeof d.updatedAt.toDate === 'function' ? d.updatedAt.toDate() : null,
    updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : null,
    reason: typeof d.reason === 'string' ? d.reason : '',
  };
}

export type ConfigBody = Omit<PlatformConfig, 'version' | 'emergency' | 'updatedAt' | 'updatedBy' | 'reason'>;

/** The parts of a config that a rollback or a backup restores. */
export function stripMeta(c: PlatformConfig): ConfigBody {
  return { switches: { ...c.switches }, panels: { ...c.panels }, modes: { ...c.modes }, announcement: { ...c.announcement }, limits: { ...c.limits }, security: { ...c.security } };
}

/** Validates a config body typed or imported by staff. Returns problems in plain words. */
export function validateConfigBody(body: unknown): string[] {
  const problems: string[] = [];
  if (!body || typeof body !== 'object') return ['The configuration must be a JSON object.'];
  const b = body as Record<string, any>;
  const checkBools = (key: string, ids: string[]) => {
    const m = b[key];
    if (m === undefined) return;
    if (!m || typeof m !== 'object' || Array.isArray(m)) { problems.push(`"${key}" must be an object of true/false values.`); return; }
    for (const k of Object.keys(m)) {
      if (!ids.includes(k)) problems.push(`"${key}.${k}" is not a known setting.`);
      else if (typeof m[k] !== 'boolean') problems.push(`"${key}.${k}" must be true or false.`);
    }
  };
  checkBools('switches', SWITCHES.map(s => s.id));
  checkBools('panels', PANELS.map(p => p.id));
  checkBools('modes', MODES.map(m => m.id));
  if (b.announcement !== undefined) {
    const a = b.announcement;
    if (!a || typeof a !== 'object') problems.push('"announcement" must be an object.');
    else {
      if (a.text !== undefined && (typeof a.text !== 'string' || a.text.length > 500)) problems.push('"announcement.text" must be text of at most 500 characters.');
      if (a.tone !== undefined && !['info', 'warning', 'critical'].includes(a.tone)) problems.push('"announcement.tone" must be info, warning or critical.');
      if (a.active !== undefined && typeof a.active !== 'boolean') problems.push('"announcement.active" must be true or false.');
    }
  }
  if (b.security !== undefined) {
    const s = b.security;
    const ranges: Record<string, [number, number]> = { winTradingGames: [2, 50], signupBurstPerHour: [2, 10000], ratingSlack: [0, 5000], deniedPerDay: [1, 1000] };
    if (!s || typeof s !== 'object') problems.push('"security" must be an object.');
    else for (const [k, v] of Object.entries(s)) {
      const r = ranges[k];
      if (!r) problems.push(`"security.${k}" is not a known threshold.`);
      else if (typeof v !== 'number' || !Number.isInteger(v) || v < r[0] || v > r[1]) problems.push(`"security.${k}" must be a whole number from ${r[0]} to ${r[1]}.`);
    }
  }
  if (b.limits !== undefined) {
    const v = b.limits?.chatMessageMax;
    if (v !== undefined && (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 2000)) problems.push('"limits.chatMessageMax" must be a whole number from 1 to 2000.');
  }
  for (const k of Object.keys(b)) {
    if (!['switches', 'panels', 'modes', 'announcement', 'limits', 'security'].includes(k)) problems.push(`"${k}" is not a configurable section.`);
  }
  return problems;
}

/** Lines describing what changes between two configs, for confirmations and the audit log. */
export function diffConfig(a: ConfigBody, b: ConfigBody): string[] {
  const out: string[] = [];
  const onOff = (v: boolean) => (v ? 'on' : 'off');
  for (const s of SWITCHES) if (a.switches[s.id] !== b.switches[s.id]) out.push(`${s.label}: ${onOff(a.switches[s.id])} → ${onOff(b.switches[s.id])}`);
  for (const p of PANELS) if (a.panels[p.id] !== b.panels[p.id]) out.push(`Panel "${p.label}": ${a.panels[p.id] ? 'shown' : 'hidden'} → ${b.panels[p.id] ? 'shown' : 'hidden'}`);
  for (const m of MODES) if (a.modes[m.id] !== b.modes[m.id]) out.push(`Mode "${m.label}": ${onOff(a.modes[m.id])} → ${onOff(b.modes[m.id])}`);
  const an = a.announcement, bn = b.announcement;
  if (an.active !== bn.active || an.text !== bn.text || an.tone !== bn.tone) {
    out.push(bn.active ? `Announcement (${bn.tone}): "${bn.text}"` : 'Announcement removed');
  }
  if (a.limits.chatMessageMax !== b.limits.chatMessageMax) out.push(`Chat message limit: ${a.limits.chatMessageMax} → ${b.limits.chatMessageMax}`);
  for (const k of Object.keys(a.security) as (keyof SecurityThresholds)[]) {
    if (a.security[k] !== b.security[k]) out.push(`Threshold ${k}: ${a.security[k]} → ${b.security[k]}`);
  }
  return out;
}

/** Live platform config; on a read error the app behaves as if everything is on. */
export function subscribePlatform(callback: (c: PlatformConfig) => void, onError?: (e: unknown) => void): () => void {
  return subscribeConfig('platform', data => callback(data ? parsePlatformConfig(data) : DEFAULT_PLATFORM), () => onSnapshot(
    doc(db, 'system_configs', 'platform'),
    snap => callback(snap.exists() ? parsePlatformConfig(snap.data()) : DEFAULT_PLATFORM),
    err => { callback(DEFAULT_PLATFORM); onError?.(err); },
  ));
}

/** Services turned off by an emergency lockdown. Bot games, puzzles and analysis keep working. */
export const LOCKDOWN_SWITCHES: SwitchId[] = ['onlinePlay', 'matchmaking', 'tournaments', 'chat', 'friendRequests', 'registration', 'guestAccess', 'notifications'];

export function lockdownBody(current: PlatformConfig, message: string): ConfigBody {
  const body = stripMeta(current);
  for (const id of LOCKDOWN_SWITCHES) body.switches[id] = false;
  body.announcement = { text: message.trim() || 'Some online features are paused while we fix a problem.', tone: 'critical', active: true };
  return body;
}

export function isModeDisabled(config: PlatformConfig, mode: string): boolean {
  const modeOff = (MODES.map(m => m.id) as string[]).includes(mode) && config.modes[mode as ModeId] === false;
  const panelFor: Record<string, PanelId> = {
    puzzle: 'puzzles', puzzle_practice: 'puzzles', puzzle_race: 'puzzles', daily_puzzle: 'puzzles', analysis: 'analysis', coach: 'learn', academy: 'learn',
    tournament: 'tournaments', leaderboard: 'leaderboard',
  };
  const p = panelFor[mode];
  return modeOff || (!!p && config.panels[p] === false);
}
