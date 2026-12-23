import type { OnlineMatchPlayer } from '../../types/chess';
import { useAuth } from '../../context/AuthContext';
import { getLocalPlayerUid } from '../../utils/identity';

/** How this player appears to the opponent, from the profile they already have. */
export function usePlayer(): OnlineMatchPlayer {
  const { profile, user } = useAuth();
  const photoURL = profile?.photoURL || user?.photoURL;
  return {
    uid: profile?.uid || user?.uid || getLocalPlayerUid(),
    displayName: profile?.displayName || user?.displayName || 'Player',
    elo: Number(profile?.elo) || 800,
    ...(profile?.username ? { username: profile.username } : {}),
    ...(profile?.honorRank ? { honorRank: profile.honorRank } : {}),
    ...(profile?.rankBadge ? { rankBadge: profile.rankBadge } : {}),
    ...(profile?.country ? { country: profile.country } : {}),
    ...(profile?.flag ? { flag: profile.flag } : {}),
    ...(photoURL ? { photoURL, avatar: photoURL } : {}),
  };
}
