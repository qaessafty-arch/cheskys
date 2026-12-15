/**
 * The shared settings documents every visitor's app needs (maintenance, platform switches, locks,
 * stickers, About Us), watched once by the server and handed to browsers over HTTP, with a socket
 * nudge when one changes. Each browser used to keep its own Firestore listener on each document,
 * a read per document per page load; now the server pays one read per document per change.
 *
 * Firestore timestamps are sent as { __ts: ms } (the app turns them back into dates).
 */

export const RELAYED_CONFIGS = ['maintenance', 'platform', 'locks', 'stickers', 'aboutUs'] as const;
export type RelayedConfig = (typeof RELAYED_CONFIGS)[number];

export const isRelayedConfig = (name: unknown): name is RelayedConfig =>
  typeof name === 'string' && (RELAYED_CONFIGS as readonly string[]).includes(name);

/** Firestore values made safe for JSON: timestamps become { __ts: ms }. */
export function toJsonSafe(value: unknown, depth = 0): unknown {
  if (depth > 20 || value === null || value === undefined) return value ?? null;
  if (typeof value !== 'object') return value;
  const v = value as Record<string, unknown> & { toMillis?: () => number };
  if (typeof v.toMillis === 'function') return { __ts: v.toMillis() };
  if (Array.isArray(value)) return value.map(x => toJsonSafe(x, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) out[k] = toJsonSafe(x, depth + 1);
  return out;
}

/** Starts a live watch of one document; returns a function that stops it. */
export type WatchDoc = (
  name: RelayedConfig,
  onNext: (data: Record<string, unknown> | null) => void,
  onError: (err: unknown) => void,
) => () => void;

type Entry = { known: true; data: Record<string, unknown> | null } | { known: false };

export class ConfigRelay {
  private readonly entries = new Map<RelayedConfig, Entry>();
  private readonly stops: (() => void)[] = [];

  constructor(watch: WatchDoc, onChange: (name: RelayedConfig) => void, log: (msg: string) => void = () => {}) {
    for (const name of RELAYED_CONFIGS) {
      this.entries.set(name, { known: false });
      this.stops.push(watch(
        name,
        (data) => {
          const first = !this.entries.get(name)?.known;
          this.entries.set(name, { known: true, data: data ? (toJsonSafe(data) as Record<string, unknown>) : null });
          if (!first) onChange(name);
        },
        (err) => {
          this.entries.set(name, { known: false });
          log(`[config] watch of ${name} stopped; browsers read it directly: ${(err as Error)?.message ?? err}`);
        },
      ));
    }
  }

  /** The current document (null when it does not exist), or undefined when not known. */
  get(name: RelayedConfig): { data: Record<string, unknown> | null } | undefined {
    const e = this.entries.get(name);
    return e && e.known ? { data: e.data } : undefined;
  }

  stop(): void {
    for (const s of this.stops.splice(0)) { try { s(); } catch { /* already stopped */ } }
  }
}
