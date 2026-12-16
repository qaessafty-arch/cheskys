import { storedGuestUid } from '../services/guestSession';

const TAB_UID_KEY = 'chess_tab_player_uid';
const LOCAL_UID_KEY = 'chess_local_player_uid';

const randomGuestUid = () => `guest_${Math.random().toString(36).slice(2, 10)}`;

/**
 * Stable identity for players who are not signed in, so online matches,
 * chat and matchmaking all recognise the same person across views/reloads.
 */
export const getLocalPlayerUid = (): string => {
  // The guest id the server signed (services/guestSession.ts) is the one the game server accepts.
  const signed = storedGuestUid();
  if (signed) return signed;
  try {
    const tabExisting = sessionStorage.getItem(TAB_UID_KEY);
    if (tabExisting) return tabExisting;

    const existing = localStorage.getItem(LOCAL_UID_KEY);
    if (existing) {
      sessionStorage.setItem(TAB_UID_KEY, existing);
      return existing;
    }
    const uid = randomGuestUid();
    localStorage.setItem(LOCAL_UID_KEY, uid);
    sessionStorage.setItem(TAB_UID_KEY, uid);
    return uid;
  } catch {
    return randomGuestUid();
  }
};
