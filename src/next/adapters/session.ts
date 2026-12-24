import { useAuth } from '../../context/AuthContext';

/** Who is here, taken from the app's own sign-in. 2.0 keeps no accounts of its own. */
export function useSession() {
  const auth = useAuth();
  const signedIn = !!auth.user || auth.isGuest;
  return {
    loading: auth.loading,
    signedIn,
    isGuest: auth.isGuest,
    uid: signedIn ? auth.profile?.uid ?? auth.user?.uid ?? null : null,
    // Guests are named by the current app; 2.0 shows only the neutral part of that name.
    name: signedIn ? (auth.profile?.displayName || auth.user?.displayName || 'Player').replace(/^Guest Peshmerga #/, 'Guest #') : null,
    error: auth.authError,
    clearError: auth.clearAuthError,
    signInAsGuest: () => auth.signInAsGuest(),
    signInWithGoogle: auth.signInWithGoogle,
    signInWithEmail: auth.signInWithEmail,
    signOut: auth.signOut,
  };
}
export type Session = ReturnType<typeof useSession>;
