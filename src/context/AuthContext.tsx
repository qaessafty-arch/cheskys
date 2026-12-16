import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  linkWithPopup,
  unlink,
  EmailAuthProvider,
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  signOut as firebaseSignOut,
  getAdditionalUserInfo,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  sendPasswordResetEmail,
  OAuthProvider,
  reauthenticateWithPopup,
  updateProfile as firebaseUpdateProfile,
  sendEmailVerification
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  onSnapshot, 
  serverTimestamp,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  getCountFromServer
} from 'firebase/firestore';
import { 
  auth, 
  db, 
  googleProvider, 
  handleFirestoreError, 
  OperationType,
  safeSetDoc,
  safeUpdateDoc,
  safeDeleteDoc,
  isFirestoreQuotaExhausted
} from '../utils/firebase';
import { RespectLeaderboardEntry, UserRole, UserFeedback, UserPermissions } from '../types/chess';
import { getHonorRank } from '../utils/respectSystem';
import { establishSecureSession } from '../utils/security';
import { fetchRankedPlayers } from '../services/leaderboardService';
import { adoptLegacyUsername, claimUsername, usernamesAvailable } from '../services/usernames';

// Firebase auth error codes mapped to messages a player can act on.
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'auth/unauthorized-domain': 'This website is not authorised for sign-in yet. Add it under Firebase Console → Authentication → Settings → Authorized domains.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled. Enable it under Firebase Console → Authentication → Sign-in method.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/user-not-found': 'No account exists with this email.',
  'auth/email-already-in-use': 'An account already exists with this email. Sign in instead.',
  'auth/weak-password': 'Password must be at least 8 characters.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/account-exists-with-different-credential': 'This email is already linked to another sign-in method. Use that method, then link this one from your profile.',
  'auth/invalid-phone-number': 'Enter the phone number in international format, e.g. +964 750 123 4567.',
  'auth/missing-phone-number': 'Please enter your phone number.',
  'auth/quota-exceeded': 'SMS limit reached for today. Try again later or use email.',
  'auth/invalid-verification-code': 'That code is not correct. Check the SMS and try again.',
  'auth/code-expired': 'That code has expired. Request a new one.',
  'auth/captcha-check-failed': 'Verification failed. Reload the page and try again.',
  'auth/internal-error': 'Sign-in could not reach Google. Check your connection, turn off content blockers for this site, and try again.',
};

export function describeAuthError(error: any): string {
  const code = error?.code as string | undefined;
  // Name the exact host: each Vercel preview deployment has its own address
  if (code === 'auth/unauthorized-domain' && typeof window !== 'undefined') {
    return `This website (${window.location.hostname}) is not authorised for sign-in yet. Add it under Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code && AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];
  return error?.message || 'Sign-in failed. Please try again.';
}

function friendlyAuthError(error: any): Error {
  const err = new Error(describeAuthError(error));
  (err as any).code = error?.code;
  return err;
}

// Popup sign-in fails in embedded browsers, some mobile browsers, and when pop-ups
// are blocked; these are the cases where a full-page redirect still works.
const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-environment',
  'auth/web-storage-unsupported',
  'auth/cancelled-popup-request',
]);

import { loadContactEmails, syncPrivateContact, withoutEmail } from '../services/privateContact';
import { DEVELOPER_EMAILS, SKY_EMAILS, INFINITE_STAT, emailIn, privilegedAccountForEmail, privilegedAccountOf, founderSeat, skyProfileFields, type PrivilegedAccount } from '../config/privilegedAccounts';
import { ApiError, apiV2, ensureMe, pgGamesEnabled } from '../services/pgApi';
import { ensureGuestSession, storedGuestUid, GUEST_ID_EVENT } from '../services/guestSession';
export { DEVELOPER_EMAILS, SKY_EMAILS, INFINITE_STAT, privilegedAccountForEmail, privilegedAccountOf, type PrivilegedAccount };

// Admin accounts: admin role without owner powers. None at the moment; staff roles are
// granted in the Command Center instead. Matches isAdminAccount() in firestore.rules.
export const ADMIN_EMAILS: string[] = [];

/** Stats shown for the owner and Sky accounts: infinite. Kept in memory, never written. */
export const ADMIN_INFINITE_STATS = {
  elo: INFINITE_STAT,
  respectPoints: INFINITE_STAT,
  executions: INFINITE_STAT,
  merciesGranted: INFINITE_STAT,
  gamesPlayed: INFINITE_STAT,
  wins: INFINITE_STAT
};

export function isAdminEmail(email?: string | null): boolean {
  return emailIn(ADMIN_EMAILS, email);
}

/** Puts the owner or Sky identity and infinite stats on a profile (in memory only). */
function applyPrivilegedAccount(profile: UserProfileData, kind: PrivilegedAccount | null): UserProfileData {
  if (kind === 'founder') {
    return {
      ...profile,
      ...ADMIN_INFINITE_STATS,
      role: 'owner',
      badgeNumber: 0,
      honorRank: 'DEVELOPER 👑',
      rankBadge: '👑',
      customBadge: profile.customBadge && profile.customBadge !== '👑 FOUNDER #0' ? profile.customBadge : '👑 DEVELOPER',
      isOwner: true,
      isAdmin: true,
      isDeveloper: true,
    };
  }
  if (kind === 'sky') {
    return {
      ...profile,
      ...ADMIN_INFINITE_STATS,
      displayName: SKY_PROFILE_DEFAULT.displayName,
      username: SKY_PROFILE_DEFAULT.username,
      flag: SKY_PROFILE_DEFAULT.flag,
      country: profile.country || SKY_PROFILE_DEFAULT.country,
      photoURL: profile.photoURL || SKY_PROFILE_DEFAULT.photoURL,
      role: SKY_PROFILE_DEFAULT.role,
      badgeNumber: SKY_PROFILE_DEFAULT.badgeNumber,
      honorRank: SKY_PROFILE_DEFAULT.honorRank,
      rankBadge: SKY_PROFILE_DEFAULT.rankBadge,
      customBadge: SKY_PROFILE_DEFAULT.customBadge,
      customStatus: profile.customStatus || SKY_PROFILE_DEFAULT.customStatus,
      isOwner: true,
      isAdmin: true,
      isDeveloper: true,
    };
  }
  return profile;
}

export const PRESET_BADGES = [
  { id: 'founder_0', label: '👑 OWNER #0', role: 'owner' as UserRole, badgeNumber: 0, desc: 'Supreme Founder & Architect' },
  { id: 'sky_celestial', label: '🦋 DESIGNER', role: 'grandmaster' as UserRole, badgeNumber: 999, desc: 'Infinite Celestial Master' },
  { id: 'admin_1', label: '🛡️ CHIEF ADMIN #1', role: 'admin' as UserRole, badgeNumber: 1, desc: 'Supreme Security Sentinel' },
  { id: 'admin_vip', label: '🛡️ VIP ADMIN #2', role: 'admin' as UserRole, badgeNumber: 2, desc: 'Executive Realm Moderator' },
  { id: 'gm_sun', label: '☀️ SUPREME GRANDMASTER', role: 'grandmaster' as UserRole, badgeNumber: 7, desc: '21-Ray Kurdish Sun Bearer' },
  { id: 'mountain_lion', label: '⚔️ MOUNTAIN LION TACTICIAN', role: 'member' as UserRole, badgeNumber: 10, desc: 'Zagros Peak Conqueror' },
  { id: 'erbil_eagle', label: '🦅 ERBIL FORTRESS EAGLE', role: 'member' as UserRole, badgeNumber: 11, desc: 'Citadel Vanguard' },
  { id: 'citadel_diamond', label: '💎 CITADEL DIAMOND CHAMPION', role: 'grandmaster' as UserRole, badgeNumber: 12, desc: 'Forged in Diamond Precision' },
  { id: 'immortal_flame', label: '🔥 IMMORTAL FLAME GUARDIAN', role: 'member' as UserRole, badgeNumber: 15, desc: 'Everlasting Peshmerga Spirit' },
  { id: 'blitz_hawk', label: '⚡ BLITZ HAWK STRIKER', role: 'member' as UserRole, badgeNumber: 21, desc: 'Lightning Speed Grandmaster' },
  { id: 'ukh_chancellor', label: '🏰 UKH CITADEL CHANCELLOR', role: 'admin' as UserRole, badgeNumber: 3, desc: 'Chancellor of Kurdistan Hewlêr' }
];

export const PRESET_STATUSES = [
  '👑 Peshmerga Chess Architect & Master of the Realm',
  '🦋 Free as the azure wind, eternal infinite mastery.',
  '☀️ Defending the mountain passes with honor and glory.',
  '🛡️ Citadel Sentinel • Grandmaster of the Kurdish Sun',
  '⚔️ No friends but the mountains, no defeat on the board.',
  '🦅 Erbil Fortress Vanguard • Undefeated tactician',
  '💎 Mountain diamond forged under supreme pressure.',
  '🔥 Undying Peshmerga spirit on every square.',
  '⚡ Swift as lightning, calculated to the final endgame.',
  '🏰 Standing guard over the Citadel of Erbil.'
];

export interface UserProfileData {
  uid: string;
  displayName: string;
  username?: string;
  email: string | null;
  photoURL: string | null;
  country: string;
  flag: string;
  elo: number | string;
  respectPoints: number | string;
  executions: number | string;
  merciesGranted: number | string;
  gamesPlayed: number;
  wins: number;
  losses?: number;
  draws?: number;
  honorRank: string;
  rankBadge: string;
  role: UserRole;
  badgeNumber: number;
  /** A founder's throne on the leaderboard (1 or 2). */
  throneSeat?: number;
  customBadge?: string;
  customStatus?: string;
  /** Preset profile banner (src/utils/profileBanners.ts). */
  bannerId?: string;
  /**
   * Practice rating: games against the computer, saved by the player's own browser. The main
   * rating (elo, wins, losses, draws, gamesPlayed) comes only from online games and is saved by
   * the game server (server/ratings).
   */
  practiceRating?: number;
  practiceGames?: number;
  practiceWins?: number;
  practiceLosses?: number;
  practiceDraws?: number;
  isPublic?: boolean;
  isOwner?: boolean;
  isAdmin?: boolean;
  isDeveloper?: boolean;
  isGuest?: boolean;
  createdAt?: any;
  updatedAt?: any;
  permissions?: UserPermissions;
  /** Set by staff only (firestore.rules); see src/system/restrictions.ts. */
  restriction?: import('../system/restrictions').AccountRestriction | null;
  /** issuedAt of the warning the player acknowledged. */
  restrictionAck?: string | null;
  /** The player's appeal against the current restriction. */
  restrictionAppeal?: { submittedAt: string; message: string } | null;
}

export function isSuperAdmin(profile: UserProfileData | null): boolean {
  if (!profile) return false;
  // Designated Developer/Owner UID or explicitly set role
  const SUPER_ADMIN_UIDS = ['developer_qayssafty_uid', 'U0X0X0X0X0X0X0X0X0X0X0X0X0X0']; 
  return (
    profile.role === 'super_admin' || 
    profile.role === 'owner' ||
    SUPER_ADMIN_UIDS.includes(profile.uid)
  );
}

interface AuthContextType {
  user: User | null;
  profile: UserProfileData | null;
  loading: boolean;
  isSkyAccount: boolean;
  isGuest: boolean;
  isDeveloper: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  devModeUnlocked: boolean;
  /** Last sign-in error that happened outside a direct call, e.g. after a Google redirect. */
  authError: string | null;
  /** True after an involuntary sign-out (the session expired or was revoked). */
  sessionExpired: boolean;
  dismissSessionExpired: () => void;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInAsGuest: (guestName?: string, country?: string) => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  sendPhoneCode: (phoneNumber: string, recaptchaContainerId: string) => Promise<void>;
  confirmPhoneCode: (code: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInAsSky: (passkey?: string) => Promise<boolean>;
  signInAsDeveloper: () => Promise<void>;
  signInWithDeveloperPasskey: (key: string) => boolean;
  toggleDevModeUnlocked: (key?: string) => boolean;
  setOwnerBadgeAndStatus: (updates: { customBadge?: string; customStatus?: string; badgeNumber?: number;
  isPublic?: boolean; role?: UserRole }) => Promise<void>;
  signOut: () => Promise<void>;
  updateRespectMetrics: (delta: {
    respectPoints?: number;
    elo?: number;
    executions?: number;
    merciesGranted?: number;
    wins?: number;
    losses?: number;
    draws?: number;
    gamesPlayed?: number;
  }) => Promise<void>;
  /** Re-reads the saved rating and record, after the game server saved an online result. */
  refreshStats: () => Promise<void>;
  /** Takes a unique username for the signed-in player (throws UsernameError with a readable message). */
  setUsername: (name: string) => Promise<string>;
  /** Signed in with a real account but no username of their own yet. */
  needsUsername: boolean;
  updateProfileDetails: (details: { displayName?: string; country?: string; flag?: string; customStatus?: string; photoURL?: string; customBadge?: string; badgeNumber?: number; bannerId?: string }) => Promise<void>;
  updateProfilePhoto: (photoURL: string) => Promise<void>;
  deleteAccount: (confirmText: string) => Promise<void>;
  linkProvider: (providerId: string) => Promise<void>;
  unlinkProvider: (providerId: string) => Promise<void>;
  updatePrivacy: (isPublic: boolean) => Promise<void>;
  syncWithCloudLeaderboard: (sortBy?: 'respect' | 'elo') => Promise<RespectLeaderboardEntry[]>;
  // Feedback Operations
  submitFeedback: (feedback: Omit<UserFeedback, 'id' | 'createdAt'>) => Promise<string>;
  getFeedbacksList: () => Promise<UserFeedback[]>;
  updateFeedbackStatus: (feedbackId: string, status: 'pending' | 'reviewed' | 'resolved', note?: string) => Promise<void>;
  deleteFeedbackItem: (feedbackId: string) => Promise<void>;
  // Dev & Admin Operations
  getAllUserProfiles: () => Promise<UserProfileData[]>;
  updateUserRoleAndBadge: (targetUid: string, updates: { role?: UserRole; badgeNumber?: number;
  isPublic?: boolean; customBadge?: string; customStatus?: string; elo?: number; respectPoints?: number }) => Promise<void>;
}

export const SKY_PROFILE_DEFAULT: UserProfileData = {
  uid: 'sky_celestial_account_uid',
  displayName: 'sky',
  username: 'sky',
  email: 'sky.celestial@chesskys.pro',
  photoURL: '/images/celestial-avatar.png',
  country: 'Kurdistan / Sky Realm',
  flag: '🦋',
  // Numeric infinity values that sort above all others on the leaderboard
  elo: 999999,
  respectPoints: 999999,
  executions: 999999,
  merciesGranted: 999999,
  gamesPlayed: 999999,
  wins: 999999,
  honorRank: 'DESIGNER 🦋',
  rankBadge: '🦋',
  role: 'grandmaster',
  badgeNumber: 999,
  customBadge: '🦋 DESIGNER',
  customStatus: '🦋 Free as the azure wind, eternal infinite mastery.',
  isDeveloper: true,
  isOwner: true
};

export const DEVELOPER_PROFILE_DEFAULT: UserProfileData = {
  uid: 'developer_qayssafty_uid',
  displayName: 'q.brz',
  username: 'q.brz',
  email: 'qayssafty@gmail.com',
  photoURL: '',
  country: 'Kurdistan',
  flag: '👑',
  elo: 3000,
  respectPoints: 5000,
  executions: 500,
  merciesGranted: 250,
  gamesPlayed: 800,
  wins: 750,
  honorRank: 'DEVELOPER 👑',
  rankBadge: '👑',
  role: 'owner',
  badgeNumber: 0,
  customBadge: '👑 DEVELOPER',
  customStatus: '👑 Peshmerga Chess Architect & Master of the Realm',
  isOwner: true,
  isAdmin: true,
  isDeveloper: true
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  // Set when the player chose to sign out, so an involuntary sign-out (expired or
  // revoked session, disabled account, signed out in another tab) can be told apart.
  const intentionalSignOutRef = React.useRef(false);
  const lastUidRef = React.useRef<string | null>(null);
  const verificationSentRef = React.useRef(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const signOutIntentionally = () => { intentionalSignOutRef.current = true; return firebaseSignOut(auth); };
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSkyAccount, setIsSkyAccount] = useState<boolean>(false);
  const [isGuest, setIsGuest] = useState<boolean>(false);
  // Owner and Sky powers come only from signing in with a verified founder or Sky email.
  // There is no password or link that unlocks them, so nothing secret ships in the app.
  const devModeUnlocked = false;

  // Owner and Sky powers come from a verified founder or Sky email (see privilegedAccountOf).
  const privilegedAccount = privilegedAccountOf(user);
  const isDeveloper = privilegedAccount !== null ||
                      profile?.role === 'owner' || 
                      profile?.role === 'developer' || 
                      devModeUnlocked;

  const isOwner = isDeveloper || profile?.role === 'owner' || profile?.badgeNumber === 0;
  const isAdmin = isOwner || profile?.role === 'admin';
  const isSuperAdminValue = privilegedAccount !== null || isSuperAdmin(profile);

  // Seed Sky and Dev profiles
  useEffect(() => {
    // Old builds stored an unlocked 'dev' or 'sky' session in the browser: forget it.
    try {
      localStorage.removeItem('chess_dev_unlocked');
      const act = localStorage.getItem('chess_active_account');
      if (act === 'dev' || act === 'sky') localStorage.removeItem('chess_active_account');
    } catch { /* private mode */ }
    const storedGuest = localStorage.getItem('chess_active_account') === 'guest';

    if (storedGuest) {
      const savedGuest = localStorage.getItem('chess_guest_profile');
      if (savedGuest) {
        try {
          const parsed = JSON.parse(savedGuest);
          setProfile(parsed);
          setIsGuest(true);
        } catch {
          activateGuestProfile();
        }
      } else {
        activateGuestProfile();
      }
      setLoading(false);
    }

    const seedDefaultDocs = async () => {
      try {
        if (!auth.currentUser || isFirestoreQuotaExhausted()) return;
        // Only the founders and Sky may need it; everyone else skips the read.
        if (!privilegedAccountOf(auth.currentUser)) return;
        const skyDocRef = doc(db, 'users', SKY_PROFILE_DEFAULT.uid);
        const skySnap = await getDoc(skyDocRef);
        if (!skySnap.exists()) {
          await safeSetDoc(skyDocRef, {
            ...SKY_PROFILE_DEFAULT,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
      } catch (err: any) {
        // Silent catch for background seeding
      }
    };
    seedDefaultDocs();
  }, []);

  // A guest plays under the id the server signed (services/guestSession.ts): fetch it, and move
  // the guest profile onto it, so the game server accepts this guest as the player it says.
  useEffect(() => {
    if (!isGuest) return;
    const adopt = (id: string | null | undefined) => {
      if (!id) return;
      setProfile(prev => {
        if (!prev?.isGuest || prev.uid === id) return prev;
        const next = { ...prev, uid: id };
        try { localStorage.setItem('chess_guest_profile', JSON.stringify(next)); } catch { /* private mode */ }
        return next;
      });
    };
    adopt(storedGuestUid());
    ensureGuestSession().then(g => adopt(g?.uid)).catch(() => {});
    const onId = (e: Event) => adopt((e as CustomEvent<string>).detail);
    window.addEventListener(GUEST_ID_EVENT, onId);
    return () => window.removeEventListener(GUEST_ID_EVENT, onId);
  }, [isGuest]);

  const activateGuestProfile = (customName?: string, customCountry?: string) => {
    setIsSkyAccount(false);
    setIsGuest(true);
    localStorage.setItem('chess_active_account', 'guest');

    const cachedGuest = localStorage.getItem('chess_guest_profile');
    let existingPhoto: string | null = null;
    if (cachedGuest) {
      try {
        const parsed = JSON.parse(cachedGuest);
        if (parsed.photoURL) existingPhoto = parsed.photoURL;
      } catch {}
    }

    const randId = Math.floor(100 + Math.random() * 900);
    const guestName = customName?.trim() || `Guest Peshmerga #${randId}`;
    const guestBadge = 10 + Math.floor(Math.random() * 50);

    const guestProf: UserProfileData = {
      // The server-signed guest id when known; the effect below adopts it once it arrives.
      uid: storedGuestUid() || `guest_${Date.now()}_${randId}`,
      displayName: guestName,
      email: null,
      photoURL: existingPhoto || '',
      country: customCountry || 'Kurdistan',
      flag: '☀️',
      elo: 800,
      respectPoints: 100,
      executions: 0,
      merciesGranted: 0,
      gamesPlayed: 0,
      wins: 0,
      honorRank: 'Peshmerga Recruit',
      rankBadge: '🛡️',
      role: 'member',
      badgeNumber: guestBadge,
      customBadge: `#${guestBadge}`,
      customStatus: 'Playing as a guest',
      isGuest: true
    };

    localStorage.setItem('chess_guest_profile', JSON.stringify(guestProf));
    setProfile(guestProf);
    setLoading(false);
  };

  // The Sky account is a real profile too: its own document carries the Sky name and role
  // (what the leaderboard pins), not only the in-memory overlay. Written once per change.
  const syncSkyAccount = async (uid: string, current: Partial<UserProfileData> | null) => {
    const wanted = skyProfileFields();
    const stale = (Object.keys(wanted) as (keyof typeof wanted)[]).some(k => (current as any)?.[k] !== wanted[k]);
    if (!stale) return;
    try {
      // The name is claimed first: the database accepts a profile username only with its claim.
      const { username, ...rest } = wanted;
      const claimed = await claimUsername(uid, username, current?.username ?? null, true).catch(err => {
        console.warn('Sky username notice:', err?.message);
        return null;
      });
      await safeUpdateDoc(doc(db, 'users', uid), {
        ...rest,
        ...(claimed ? { username: claimed } : {}),
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      console.warn('Sky profile sync notice:', err);
    }
  };

  // Auth State Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setSessionExpired(false);
      } else if (lastUidRef.current && !intentionalSignOutRef.current) {
        setSessionExpired(true);
      }
      lastUidRef.current = currentUser?.uid ?? null;
      intentionalSignOutRef.current = false;
      if (currentUser) {
        // Every sign-in path (popup, redirect, email, phone) lands here, so the
        // server session is established once, from a verified ID token.
        currentUser.getIdToken().then(establishSecureSession).catch(() => {});
        const privileged = privilegedAccountOf(currentUser);
        setIsSkyAccount(privileged === 'sky');
        // A founder or Sky email signed in with a password before it was verified: the
        // owner powers wait for the verification link (the database rules require it).
        if (!privileged && privilegedAccountForEmail(currentUser.email) && !verificationSentRef.current) {
          verificationSentRef.current = true;
          sendEmailVerification(currentUser).catch(() => {});
        }
        setIsGuest(false);
        localStorage.removeItem('chess_guest_profile');
        if (localStorage.getItem('chess_active_account') === 'sky') {
          localStorage.removeItem('chess_active_account');
        }

        const userDocRef = doc(db, 'users', currentUser.uid);
        const cachedUserAvatar = localStorage.getItem('chess_user_avatar_' + currentUser.uid);
        try {
          const docSnap = await getDoc(userDocRef);
          const isDev = privileged === 'founder';

          if (docSnap.exists()) {
            const data = docSnap.data() as UserProfileData;
            const rank = isDev 
              ? { title: 'DEVELOPER 👑', badge: '👑' }
              : getHonorRank(typeof data.respectPoints === 'number' ? data.respectPoints : 100);

            const effectiveRole = isDev ? 'owner' : (data.role || 'member');
            const effectiveBadgeNumber = isDev ? 0 : (data.badgeNumber !== undefined ? data.badgeNumber : 10);
            const effectivePhoto = data.photoURL || cachedUserAvatar || currentUser.photoURL || (isDev ? DEVELOPER_PROFILE_DEFAULT.photoURL : '');

            // The email stays on this device and in the private contact document only.
            syncPrivateContact(currentUser.uid, currentUser.email, data as unknown as Record<string, unknown>).catch(() => {});

            // The leaderboard finds the founders' thrones by role, which players cannot set
            // on themselves; founders may write it on their own profile.
            const seat = isDev ? founderSeat(currentUser.email) : 0;
            if (isDev && (data.role !== 'owner' || data.throneSeat !== seat)) {
              safeUpdateDoc(userDocRef, { role: 'owner', throneSeat: seat, updatedAt: serverTimestamp() })
                .catch(err => console.warn('Founder throne sync notice:', err));
            }

            const updatedProfile: UserProfileData = {
              ...data,
              email: currentUser.email || null,
              photoURL: effectivePhoto,
              honorRank: rank.title,
              rankBadge: rank.badge,
              role: effectiveRole,
              badgeNumber: effectiveBadgeNumber,
              isOwner: isDev || effectiveRole === 'owner',
              isAdmin: isDev || effectiveRole === 'owner' || effectiveRole === 'admin',
              isDeveloper: isDev
            };

            if (effectivePhoto) {
              localStorage.setItem('chess_user_avatar_' + currentUser.uid, effectivePhoto);
            }

            setProfile(applyPrivilegedAccount(updatedProfile, privileged));
            if (privileged === 'sky') syncSkyAccount(currentUser.uid, data as Partial<UserProfileData>);
            if (!privileged && pgGamesEnabled()) overlayPgStats(currentUser.uid);
          } else {
            // New user registration - calculate badge number
            const isDev = privileged === 'founder';
            const rank = isDev 
              ? { title: 'DEVELOPER 👑', badge: '👑' }
              : getHonorRank(100);

            // Assign badge number: 0 for developer/owner, otherwise sequential badge #10+
            let assignedBadgeNumber = 10;
            if (isDev) {
              assignedBadgeNumber = 0;
            } else {
              try {
                const usersCount = await getCountFromServer(collection(db, 'users'));
                assignedBadgeNumber = 10 + Math.max(0, usersCount.data().count - 2);
              } catch {
                assignedBadgeNumber = 10 + Math.floor(Math.random() * 20);
              }
            }

            const initialPhoto = currentUser.photoURL || cachedUserAvatar || (isDev ? DEVELOPER_PROFILE_DEFAULT.photoURL : '');

            const newProfile: UserProfileData = {
              uid: currentUser.uid,
              displayName: currentUser.displayName || (isDev ? 'q.brz' : 'Peshmerga Warrior'),
              email: currentUser.email || null,
              photoURL: initialPhoto,
              // Country, flag and status are the player's to choose; a new account starts without them.
              country: isDev ? 'Kurdistan' : '',
              flag: isDev ? '👑' : '',
              // Everyone starts from the same real baseline; the owner badge comes from role, not stats.
              elo: 800,
              respectPoints: 100,
              executions: 0,
              merciesGranted: 0,
              gamesPlayed: 0,
              wins: 0,
              losses: 0,
              draws: 0,
              honorRank: rank.title,
              rankBadge: rank.badge,
              role: isDev ? 'owner' : 'member',
              ...(isDev ? { throneSeat: founderSeat(currentUser.email) } : {}),
              badgeNumber: assignedBadgeNumber,
              customBadge: isDev ? '👑 DEVELOPER' : `#${assignedBadgeNumber}`,
              customStatus: isDev ? '👑 Peshmerga Chess Architect & Master of the Realm' : '',
              isOwner: isDev,
              isAdmin: isDev,
              isDeveloper: isDev,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            };

            // Every signed-in account can read public profiles, so the email is kept apart.
            await safeSetDoc(userDocRef, withoutEmail(newProfile));
            syncPrivateContact(currentUser.uid, currentUser.email).catch(() => {});
            setProfile(applyPrivilegedAccount(newProfile, privileged));
            if (privileged === 'sky') syncSkyAccount(currentUser.uid, newProfile);
          }
        } catch (err: any) {
          handleFirestoreError(err, OperationType.GET, 'users');
          console.warn('Firestore user profile fetch notice (operating with resilient profile):', err);
          const isDev = privileged === 'founder';
          const rank = isDev 
            ? { title: 'DEVELOPER 👑', badge: '👑' }
            : getHonorRank(100);
          
          const fallbackProfile: UserProfileData = {
            uid: currentUser.uid,
            displayName: currentUser.displayName || (isDev ? 'q.brz' : 'Peshmerga Warrior'),
            email: currentUser.email || null,
            photoURL: currentUser.photoURL || cachedUserAvatar || (isDev ? DEVELOPER_PROFILE_DEFAULT.photoURL : ''),
            country: isDev ? 'Kurdistan' : '',
            flag: isDev ? '👑' : '',
            elo: isDev ? 3000 : 800,
            respectPoints: isDev ? 5000 : 100,
            executions: isDev ? 500 : 0,
            merciesGranted: isDev ? 250 : 0,
            gamesPlayed: 0,
            wins: 0,
            honorRank: rank.title,
            rankBadge: rank.badge,
            role: isDev ? 'owner' : 'member',
            badgeNumber: isDev ? 0 : 10,
            customBadge: isDev ? '👑 DEVELOPER' : '#10',
            customStatus: isDev ? '👑 Peshmerga Chess Architect' : '',
            isOwner: isDev,
            isAdmin: isDev,
            isDeveloper: isDev
          };
          setProfile(applyPrivilegedAccount(fallbackProfile, privileged));
        }
      } else {
        const storedAct = localStorage.getItem('chess_active_account');
        if (storedAct === 'guest') {
          const savedGuest = localStorage.getItem('chess_guest_profile');
          if (savedGuest) {
            try {
              setProfile(JSON.parse(savedGuest));
              setIsGuest(true);
            } catch {
              setProfile(null);
            }
          }
        } else {
          setProfile(null);
        }
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Completes a Google sign-in that fell back to a full-page redirect.
  useEffect(() => {
    getRedirectResult(auth).catch((error) => {
      console.error('Google redirect sign-in failed:', error);
      setAuthError(describeAuthError(error));
    });
  }, []);

  const signInWithGoogle = async () => {
    setIsSkyAccount(false);
    setIsGuest(false);
    setAuthError(null);
    localStorage.removeItem('chess_active_account');
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      if (error?.code === 'auth/popup-closed-by-user') return;
      if (POPUP_FALLBACK_CODES.has(error?.code)) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      console.error('Google Sign-In failed:', error);
      throw friendlyAuthError(error);
    }
  };

  const recaptchaRef = React.useRef<RecaptchaVerifier | null>(null);
  const phoneConfirmationRef = React.useRef<ConfirmationResult | null>(null);

  const sendPhoneCode = async (phoneNumber: string, recaptchaContainerId: string) => {
    const normalized = phoneNumber.replace(/[\s()-]/g, '');
    if (!/^\+[1-9]\d{6,14}$/.test(normalized)) {
      throw friendlyAuthError({ code: 'auth/invalid-phone-number' });
    }
    setIsSkyAccount(false);
    setIsGuest(false);
    localStorage.removeItem('chess_active_account');
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, recaptchaContainerId, { size: 'invisible' });
      }
      phoneConfirmationRef.current = await signInWithPhoneNumber(auth, normalized, recaptchaRef.current);
    } catch (error: any) {
      // A failed verifier cannot be reused; the next attempt renders a fresh one.
      recaptchaRef.current?.clear();
      recaptchaRef.current = null;
      console.error('Phone sign-in failed:', error);
      throw friendlyAuthError(error);
    }
  };

  const confirmPhoneCode = async (code: string) => {
    if (!phoneConfirmationRef.current) {
      throw new Error('Request a code first.');
    }
    try {
      const credential = await phoneConfirmationRef.current.confirm(code.trim());
      phoneConfirmationRef.current = null;
      // New accounts are created with Google only: an unknown number is not turned into one.
      if (getAdditionalUserInfo(credential)?.isNewUser) {
        await credential.user.delete().catch(() => {});
        await signOutIntentionally().catch(() => {});
        throw Object.assign(new Error('No account uses this phone number. New players sign up with Google.'), { code: 'auth/new-account-google-only' });
      }
    } catch (error: any) {
      throw friendlyAuthError(error);
    }
  };

  const signInWithApple = async () => {
    try {
      setIsSkyAccount(false);
      setIsGuest(false);
      localStorage.removeItem('chess_active_account');
      const appleProvider = new OAuthProvider('apple.com');
      appleProvider.addScope('email');
      appleProvider.addScope('name');
      await signInWithPopup(auth, appleProvider);
    } catch (error: any) {
      if (error?.code === 'auth/popup-closed-by-user') {
        // Silent catch for user cancellation
        return;
      }
      console.warn('Apple Sign-In note:', error);
      // Fallback guest activation if Apple ID provider not configured in project console
      activateGuestProfile('Apple Player', 'Kurdistan');
    }
  };

  const signInAsGuest = async (guestName?: string, country?: string) => {
    try {
      if (user) {
        await signOutIntentionally();
      }
      activateGuestProfile(guestName, country);
    } catch (e) {
      console.warn('Guest login notice:', e);
      activateGuestProfile(guestName, country);
    }
  };

  const sendPasswordReset = async (email: string) => {
    if (!email || !email.includes('@')) {
      throw new Error('Please provide a valid email address.');
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (error: any) {
      console.warn('Password reset notice:', error);
      // Friendly simulation if email is not yet registered in Firebase auth
      if (error?.code === 'auth/user-not-found') {
        throw new Error('No registered account was found with this email.');
      }
      throw error;
    }
  };

  const signInWithEmail = async (email: string, pass: string) => {
    try {
      setIsSkyAccount(false);
      setIsGuest(false);
      localStorage.removeItem('chess_active_account');
      await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), pass);
    } catch (error: any) {
      console.warn('Firebase email login notice:', error);
      throw friendlyAuthError(error);
    }
  };

  // New accounts are created with Google only.
  const signUpWithEmail = async (_email: string, _pass: string, _displayName?: string) => {
    throw Object.assign(new Error('New accounts are created with Google. Use "Continue with Google".'), { code: 'auth/new-account-google-only' });
  };

  // The owner and Sky accounts sign in like everyone else, with their own email.
  const OWN_EMAIL_ONLY = 'Sign in with the account\'s own email (Google or email and password).';
  const signInAsSky = async (_passkey?: string): Promise<boolean> => { throw new Error(OWN_EMAIL_ONLY); };
  const signInAsDeveloper = async () => { throw new Error(OWN_EMAIL_ONLY); };
  const signInWithDeveloperPasskey = (_key: string): boolean => false;
  const toggleDevModeUnlocked = (_key?: string): boolean => false;

  const setOwnerBadgeAndStatus = async (updates: {
    customBadge?: string;
    customStatus?: string;
    badgeNumber?: number;
  isPublic?: boolean;
    role?: UserRole;
  }) => {
    if (!profile) return;
    const targetUid = profile.uid;
    const updated = {
      ...profile,
      ...updates
    };
    setProfile(updated);

    if (profile.isGuest) {
      localStorage.setItem('chess_guest_profile', JSON.stringify(updated));
    }

    try {
      const userDocRef = doc(db, 'users', targetUid);
      await safeUpdateDoc(userDocRef, {
        ...updates,
        updatedAt: serverTimestamp()
      });
    } catch (e: any) {
      console.warn('Owner badge/status cloud sync notice:', e?.message);
    }
  };

  const deleteAccount = async (confirmText: string) => {
    if (confirmText !== 'DELETE') throw new Error('Confirmation text did not match');
    const current = auth.currentUser;
    if (!current) throw new Error('Not logged in');
    // The server deletes everything stored about the player, then the sign-in. It needs a
    // sign-in from the last few minutes, so the player may be asked to confirm it first.
    const { signInAgeMs } = await import('../admin/reauth');
    const recentEnough = async () => { const age = await signInAgeMs(); return age !== null && age < 4 * 60 * 1000; };
    if (!(await recentEnough())) {
      const providers = current.providerData.map(p => p.providerId);
      try {
        if (providers.includes('google.com')) await reauthenticateWithPopup(current, googleProvider);
        else if (providers.includes('apple.com')) await reauthenticateWithPopup(current, new OAuthProvider('apple.com'));
        else throw new Error('no popup');
      } catch {
        throw Object.assign(new Error('For your safety, sign out and sign in again, then delete your account within 5 minutes.'), { code: 'auth/requires-recent-login' });
      }
    }
    const token = await current.getIdToken(true);
    const r = await fetch('/api/account/delete', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-fresh-id-token': token },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw Object.assign(new Error(d.error || 'Failed to delete account'), d.reauthRequired ? { code: 'auth/requires-recent-login' } : {});
    }
    intentionalSignOutRef.current = true;
    try { await firebaseSignOut(auth); } catch { /* the account no longer exists */ }
    setUser(null);
    setProfile(null);
  };

  const linkProvider = async (providerId: string) => {
    if (!auth.currentUser) return;
    try {
      const provider = providerId === 'google.com' ? googleProvider : new OAuthProvider(providerId);
      await linkWithPopup(auth.currentUser, provider);
    } catch (err) {
      throw err;
    }
  };

  const unlinkProvider = async (providerId: string) => {
    if (!auth.currentUser) return;
    try {
      await unlink(auth.currentUser, providerId);
    } catch (err) {
      throw err;
    }
  };

  const updatePrivacy = async (isPublic: boolean) => {
    if (!auth.currentUser) return;
    try {
      await safeUpdateDoc(doc(db, 'users', auth.currentUser.uid), { isPublic });
      if (profile) setProfile({ ...profile, isPublic });
    } catch (err) {
      throw err;
    }
  };

  const signOut = async () => {
    try {
      await fetch('/api/auth/session-logout', { method: 'POST' });
    } catch (err) {
      console.warn('Session logout failed', err);
    }
    // Guest, dev and Sky sessions live in localStorage; clear them first so the
    // auth listener does not restore them once Firebase reports no user.
    localStorage.removeItem('chess_active_account');
    localStorage.removeItem('chess_guest_profile');
    setIsGuest(false);
    setIsSkyAccount(false);
    await signOutIntentionally();
    // A guest has no Firebase user, so the listener may not fire; reset directly.
    setUser(null);
    setProfile(null);
  };

  // With games on Postgres, the stats there are the real ones; show them over the Firestore copy.
  const overlayPgStats = (uid: string) => {
    ensureMe()
      .then(() => apiV2<Partial<UserProfileData>>('GET', '/me/stats'))
      .then((saved) => setProfile(p => (p && p.uid === uid ? { ...p, ...saved } : p)))
      .catch((e) => console.warn('Stats load notice:', e?.message));
  };

  /**
   * A finished practice game (against the computer) or a reward (puzzles, Execute/Spare in a
   * game on one device). `elo`, `wins`, `losses`, `draws` and `gamesPlayed` here are the practice
   * game's and go to the practice rating; the main rating only changes through the game server.
   */
  const updateRespectMetrics = async (delta: {
    respectPoints?: number;
    elo?: number;
    executions?: number;
    merciesGranted?: number;
    wins?: number;
    losses?: number;
    draws?: number;
    gamesPlayed?: number;
  }) => {
    if (!profile) return;
    // The owner and Sky accounts keep infinite stats (shown in memory, never written).
    if (isSkyAccount || privilegedAccountOf(user)) return;

    const targetUid = profile.uid;
    const currentRespect = typeof profile.respectPoints === 'number' ? profile.respectPoints : 100;
    const currentExecutions = typeof profile.executions === 'number' ? profile.executions : 0;
    const currentMercies = typeof profile.merciesGranted === 'number' ? profile.merciesGranted : 0;
    // The practice rating starts where the main rating stands.
    const currentPractice = typeof profile.practiceRating === 'number' ? profile.practiceRating
      : typeof profile.elo === 'number' ? profile.elo : 800;

    const newRespect = Math.max(0, currentRespect + (delta.respectPoints || 0));
    const newExecutions = currentExecutions + (delta.executions || 0);
    const newMercies = currentMercies + (delta.merciesGranted || 0);
    const playedPractice = !!(delta.gamesPlayed || delta.wins || delta.losses || delta.draws || delta.elo);
    const practice = playedPractice ? {
      practiceRating: Math.max(100, Math.round(currentPractice + (delta.elo || 0))),
      practiceGames: (profile.practiceGames || 0) + (delta.gamesPlayed || 0),
      practiceWins: (profile.practiceWins || 0) + (delta.wins || 0),
      practiceLosses: (profile.practiceLosses || 0) + (delta.losses || 0),
      practiceDraws: (profile.practiceDraws || 0) + (delta.draws || 0),
    } : {};

    const rank = profile.isOwner
      ? { title: 'DEVELOPER 👑', badge: '👑' }
      : getHonorRank(newRespect);

    const updatedProfile: UserProfileData = {
      ...profile,
      ...practice,
      respectPoints: newRespect,
      executions: newExecutions,
      merciesGranted: newMercies,
      honorRank: rank.title,
      rankBadge: rank.badge
    };

    setProfile(updatedProfile);

    if (profile.isGuest) {
      localStorage.setItem('chess_guest_profile', JSON.stringify(updatedProfile));
      return;
    }

    if (pgGamesEnabled()) {
      // Respect and the Execute/Spare counts live in Postgres in this mode; the server applies
      // the step and returns the stored values. The practice rating stays on the profile below.
      const step = {
        respectPoints: Math.round(delta.respectPoints || 0), elo: 0,
        executions: delta.executions || 0, merciesGranted: delta.merciesGranted || 0,
        wins: 0, losses: 0, draws: 0, gamesPlayed: 0,
      };
      const send = () => apiV2<Partial<UserProfileData>>('POST', '/me/stats', step);
      try {
        await ensureMe();
        let saved: Partial<UserProfileData>;
        try {
          saved = await send();
        } catch (e) {
          // At most one step every 5 seconds: wait once and try again.
          if (!(e instanceof ApiError && e.status === 429)) throw e;
          await new Promise((r) => setTimeout(r, 5500));
          saved = await send();
        }
        setProfile(p => (p && p.uid === targetUid ? { ...p, ...saved } : p));
      } catch (e: any) {
        console.warn('Profile metric sync notice:', e?.message);
      }
      // Firestore keeps the same numbers while it is still the source of online results: the server
      // copies each online result to Postgres from Firestore, which must not undo this step.
    }

    try {
      const userDocRef = doc(db, 'users', targetUid);
      await safeUpdateDoc(userDocRef, {
        ...practice,
        respectPoints: newRespect,
        executions: newExecutions,
        merciesGranted: newMercies,
        honorRank: rank.title,
        rankBadge: rank.badge,
        updatedAt: serverTimestamp()
      });
    } catch (e: any) {
      console.warn('Profile metric sync notice:', e?.message);
    }
  };

  const STAT_FIELDS = ['elo', 'wins', 'losses', 'draws', 'gamesPlayed', 'respectPoints', 'executions', 'merciesGranted', 'honorRank', 'rankBadge'] as const;
  const refreshStats = async () => {
    if (!profile || profile.isGuest || isSkyAccount || privilegedAccountOf(user)) return;
    const uid = profile.uid;
    try {
      if (pgGamesEnabled()) { overlayPgStats(uid); return; }
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      const fresh: Partial<UserProfileData> = {};
      for (const k of STAT_FIELDS) if (data[k] !== undefined) (fresh as any)[k] = data[k];
      setProfile(p => (p && p.uid === uid ? { ...p, ...fresh } : p));
    } catch (e: any) {
      console.warn('Stats refresh notice:', e?.message);
    }
  };

  const updateProfileDetails = async (details: {
    displayName?: string;
    country?: string;
    flag?: string;
    customStatus?: string;
    photoURL?: string;
    customBadge?: string;
    badgeNumber?: number;
  isPublic?: boolean;
    /** A preset id from src/utils/profileBanners.ts; the rules refuse anything else. */
    bannerId?: string;
  }) => {
    if (!profile) return;
    const targetUid = profile.uid;

    const updated = {
      ...profile,
      ...details
    };
    setProfile(updated);

    // Save avatar to persistent caches
    if (details.photoURL) {
      localStorage.setItem('chess_user_avatar_' + targetUid, details.photoURL);
      localStorage.setItem('chess_current_avatar', details.photoURL);
      if (isSkyAccount || targetUid === SKY_PROFILE_DEFAULT.uid) {
        localStorage.setItem('chess_sky_avatar', details.photoURL);
      }
      if (isDeveloper || targetUid === DEVELOPER_PROFILE_DEFAULT.uid) {
        localStorage.setItem('chess_dev_avatar', details.photoURL);
      }
      if (auth.currentUser) {
        try {
          await firebaseUpdateProfile(auth.currentUser, {
            photoURL: details.photoURL,
            ...(details.displayName ? { displayName: details.displayName } : {})
          });
        } catch (authErr) {
          console.warn('Firebase Auth photoURL update notice:', authErr);
        }
      }
    }

    if (profile.isGuest) {
      localStorage.setItem('chess_guest_profile', JSON.stringify(updated));
    }

    try {
      const userDocRef = doc(db, 'users', targetUid);
      await safeSetDoc(userDocRef, {
        ...details,
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (e: any) {
      console.warn('Profile detail update notice:', e?.message);
    }
  };

  const setUsername = async (name: string): Promise<string> => {
    if (!profile || profile.isGuest || !auth.currentUser) throw new Error('Sign in to choose a username.');
    const privileged = !!privilegedAccountOf(auth.currentUser);
    const taken = await claimUsername(profile.uid, name, profile.username, privileged);
    setProfile(p => (p && p.uid === profile.uid ? { ...p, username: taken } : p));
    setUsernameVerified(true);
    return taken;
  };

  // Usernames set before names were claimed: claim them now if still free, otherwise
  // ask the player to choose another (needsUsername).
  const [usernameVerified, setUsernameVerified] = useState(true);
  useEffect(() => {
    const current = auth.currentUser;
    if (!profile || profile.isGuest || !current || current.uid !== profile.uid) return;
    let cancelled = false;
    if (!profile.username) {
      // Only ask for a name if the server can actually save one.
      setUsernameVerified(true);
      usernamesAvailable().then(on => { if (!cancelled && on) setUsernameVerified(false); });
      return () => { cancelled = true; };
    }
    const privileged = !!privilegedAccountOf(current);
    adoptLegacyUsername(profile.uid, profile.username, privileged).then(owned => {
      if (!cancelled) setUsernameVerified(!!owned || privileged);
    });
    return () => { cancelled = true; };
    // Only when the account changes; setUsername updates the flag itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid]);
  const needsUsername = !!profile && !profile.isGuest && !!user && !usernameVerified;

  const updateProfilePhoto = async (photoURL: string) => {
    if (!photoURL) return;
    await updateProfileDetails({ photoURL });
  };

  const syncWithCloudLeaderboard = async (sortBy: 'respect' | 'elo' = 'respect'): Promise<RespectLeaderboardEntry[]> => {
    try {
      const rows = await fetchRankedPlayers(sortBy, 50, profile?.uid);
      return rows.map(row => ({
        id: row.uid,
        rank: row.rank,
        username: row.displayName,
        title: row.honorRank,
        country: row.country,
        flag: row.flag,
        respectPoints: row.respectPoints,
        elo: row.elo,
        executions: row.executions,
        mercies: row.mercies,
        avatar: row.avatar,
        isCurrentUser: row.isCurrentUser,
        role: row.role as UserRole | undefined,
        isImmortal: !!row.pinned,
        pinned: row.pinned,
      }));
    } catch (e) {
      console.warn('Cloud leaderboard unavailable:', e);
      return [];
    }
  };

  // Feedback Operations
  const submitFeedback = async (fbData: Omit<UserFeedback, 'id' | 'createdAt'>): Promise<string> => {
    // The server validates, size-caps and rate-limits the form, then files it to the staff inbox.
    const feedbackDoc = {
      ...fbData,
      userId: profile?.uid || 'guest',
      userEmail: profile?.email || fbData.userEmail || null,
      userName: profile?.displayName || fbData.userName || 'Anonymous Player',
      userBadge: profile?.badgeNumber !== undefined ? `#${profile.badgeNumber}` : 'Guest',
    };
    const keepLocally = (id: string) => {
      const localFeedbacks = JSON.parse(localStorage.getItem('chess_user_feedbacks') || '[]');
      localFeedbacks.unshift({ ...feedbackDoc, id, status: 'pending', createdAt: new Date().toISOString() });
      localStorage.setItem('chess_user_feedbacks', JSON.stringify(localFeedbacks));
    };

    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(feedbackDoc),
      });
      if (!res.ok) throw new Error(`feedback request failed: ${res.status}`);
      const { id } = (await res.json()) as { id: string };
      // Save local backup copy for offline reliability
      keepLocally(id);
      return id;
    } catch (err) {
      console.warn('Feedback submission fallback to local:', err);
      const fallbackId = `fb-${Date.now()}`;
      keepLocally(fallbackId);
      return fallbackId;
    }
  };

  const getFeedbacksList = async (): Promise<UserFeedback[]> => {
    try {
      const q = query(collection(db, 'feedbacks'), orderBy('createdAt', 'desc'), limit(100));
      const querySnap = await getDocs(q);
      const list: UserFeedback[] = [];
      querySnap.forEach(docSnap => {
        list.push({
          id: docSnap.id,
          ...(docSnap.data() as Omit<UserFeedback, 'id'>)
        });
      });
      if (list.length > 0) return list;
    } catch (e) {
      console.warn('Cloud feedback retrieval notice:', e);
    }
    // Fallback to local storage
    return JSON.parse(localStorage.getItem('chess_user_feedbacks') || '[]');
  };

  const updateFeedbackStatus = async (feedbackId: string, status: 'pending' | 'reviewed' | 'resolved', note?: string) => {
    try {
      const fbRef = doc(db, 'feedbacks', feedbackId);
      await safeUpdateDoc(fbRef, {
        status,
        ...(note ? { developerNote: note } : {}),
        updatedAt: serverTimestamp()
      });
    } catch (e) {
      console.warn('Cloud feedback status update:', e);
    }
    // Also update local list
    const localFeedbacks: UserFeedback[] = JSON.parse(localStorage.getItem('chess_user_feedbacks') || '[]');
    const updated = localFeedbacks.map(f => f.id === feedbackId ? { ...f, status, developerNote: note || f.developerNote } : f);
    localStorage.setItem('chess_user_feedbacks', JSON.stringify(updated));
  };

  const deleteFeedbackItem = async (feedbackId: string) => {
    try {
      const fbRef = doc(db, 'feedbacks', feedbackId);
      await safeDeleteDoc(fbRef);
    } catch (e) {
      console.warn('Cloud feedback delete:', e);
    }
    const localFeedbacks: UserFeedback[] = JSON.parse(localStorage.getItem('chess_user_feedbacks') || '[]');
    const filtered = localFeedbacks.filter(f => f.id !== feedbackId);
    localStorage.setItem('chess_user_feedbacks', JSON.stringify(filtered));
  };

  // Developer & Admin Operations
  const getAllUserProfiles = async (): Promise<UserProfileData[]> => {
    try {
      const q = query(collection(db, 'users'), limit(100));
      const querySnap = await getDocs(q);
      // Staff can read the private contact documents; for anyone else the map stays empty.
      const emails = await loadContactEmails().catch(() => new Map<string, string>());
      const list: UserProfileData[] = [];
      querySnap.forEach(docSnap => {
        const data = docSnap.data() as UserProfileData;
        list.push({ ...data, email: emails.get(docSnap.id) ?? data.email ?? null });
      });
      return list;
    } catch (e) {
      console.warn('Get all users cloud fallback:', e);
      return [
        DEVELOPER_PROFILE_DEFAULT,
        SKY_PROFILE_DEFAULT,
        ...(profile ? [profile] : [])
      ];
    }
  };

  const updateUserRoleAndBadge = async (
    targetUid: string, 
    updates: { 
      role?: UserRole; 
      badgeNumber?: number;
  isPublic?: boolean; 
      customBadge?: string; 
      customStatus?: string; 
      elo?: number; 
      respectPoints?: number;
    }
  ) => {
    const userRef = doc(db, 'users', targetUid);
    if (user && targetUid !== user.uid) {
      // Changing another player's profile is a privileged action: the rules require an
      // audit entry in the same batch (see firestore.rules, auditLinked).
      const [{ auditedBatch }, { currentActor }] = await Promise.all([import('../admin/audit'), import('../admin/useStaffActor')]);
      const actor = await currentActor(user);
      if (!actor) throw Object.assign(new Error('Only staff can change other players.'), { code: 'permission-denied' });
      await auditedBatch(actor, {
        action: 'user.edit_profile', category: 'staff', target: `users/${targetUid}`,
        reason: 'Edited in the developer console', after: updates,
      }, (batch, auditId) => batch.update(userRef, { ...updates, updatedAt: serverTimestamp(), auditId }));
    } else {
      try {
        await safeUpdateDoc(userRef, {
          ...updates,
          updatedAt: serverTimestamp()
        });
      } catch (e) {
        console.warn('Update user role/badge cloud fallback:', e);
      }
    }

    if (profile && profile.uid === targetUid) {
      setProfile(prev => prev ? { ...prev, ...updates } : null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isSkyAccount,
        isGuest,
        isDeveloper,
        isOwner,
        isAdmin,
        isSuperAdmin: isSuperAdminValue,
        devModeUnlocked,
        authError,
        sessionExpired,
        dismissSessionExpired: () => setSessionExpired(false),
        clearAuthError: () => setAuthError(null),
        signInWithGoogle,
        signInWithApple,
        signInAsGuest,
        signInWithEmail,
        sendPhoneCode,
        confirmPhoneCode,
        signUpWithEmail,
        sendPasswordReset,
        signInAsSky,
        signInAsDeveloper,
        signInWithDeveloperPasskey,
        toggleDevModeUnlocked,
        setOwnerBadgeAndStatus,
        signOut,
        updateRespectMetrics,
        refreshStats,
        updateProfileDetails,
        setUsername,
        needsUsername,
        updateProfilePhoto,
        deleteAccount,
        linkProvider,
        unlinkProvider,
        updatePrivacy,
        syncWithCloudLeaderboard,
        submitFeedback,
        getFeedbacksList,
        updateFeedbackStatus,
        deleteFeedbackItem,
        getAllUserProfiles,
        updateUserRoleAndBadge
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

