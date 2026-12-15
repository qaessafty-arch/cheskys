/**
 * Opens a player's profile from anywhere (leaderboard, friends, a finished game) without passing
 * callbacks down: the app listens for this event and switches to the profile screen.
 */
export const OPEN_PROFILE_EVENT = 'cheskys:open-profile';

/** key: a uid, or @username. */
export function openPlayerProfile(key: string): void {
  if (typeof window === 'undefined' || !key) return;
  window.dispatchEvent(new CustomEvent<string>(OPEN_PROFILE_EVENT, { detail: key }));
}
