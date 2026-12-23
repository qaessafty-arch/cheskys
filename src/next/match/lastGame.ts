const KEY = 'cheskys_next_game';

/** The game this player last sat in, so Play can offer the way back. Private games are in no list. */
export const lastGame = {
  get(): string | null { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(id: string): void { try { localStorage.setItem(KEY, id); } catch { /* storage blocked: no shortcut back */ } },
};
