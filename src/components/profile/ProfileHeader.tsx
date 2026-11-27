import React from 'react';
import { Camera, Check, LogIn, LogOut, Share2, Settings, Swords, Users } from 'lucide-react';

interface ProfileHeaderProps {
  displayName: string;
  username: string;
  avatar: React.ReactNode;
  onEditAvatar: () => void;
  flag?: string;
  country?: string;
  /** Formatted join date, when known. */
  memberSince?: string;
  online: boolean;
  badges?: React.ReactNode;
  respect?: React.ReactNode;
  bio?: string;
  rating: number;
  peak: number;
  games: number;
  copied: boolean;
  onNewGame?: () => void;
  onFriends?: () => void;
  onShare: () => void;
  onSettings?: () => void;
  /** Signed-in, non-guest accounts see Sign out. */
  signedIn?: boolean;
  onSignOut?: () => void;
  /** Guests see Sign in instead. */
  onSignIn?: () => void;
}

/**
 * The player's identity and headline numbers. One layout for every width:
 * identity first, then three headline numbers, then the actions (two columns
 * on a phone, a row from tablet up).
 */
export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  displayName, username, avatar, onEditAvatar, flag, country, memberSince, online, badges, respect, bio,
  rating, peak, games, copied, onNewGame, onFriends, onShare, onSettings, signedIn, onSignOut, onSignIn,
}) => (
  <header className="pf-card" aria-label="Player profile">
    <div className="flex items-start gap-4">
      <div className="relative shrink-0">
        {avatar}
        <button
          type="button"
          onClick={onEditAvatar}
          aria-label="Change avatar"
          className="absolute -bottom-1.5 -right-1.5 w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
          style={{ background: 'var(--ds-elevated, #22262c)', border: '1px solid var(--ds-control-border, rgba(255,255,255,.3))', color: 'var(--ds-text, #fff)' }}
        >
          <Camera className="w-4 h-4" aria-hidden />
        </button>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="m-0 text-xl sm:text-2xl font-semibold leading-tight break-words" style={{ color: 'var(--ds-text, #fff)' }}>{displayName}</h1>
          {badges}
        </div>
        <div className="pf-sub mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span>@{username}</span>
          {(flag || country) && (
            <span className="inline-flex items-center gap-1">
              <span aria-hidden>·</span>
              {flag && <span aria-hidden>{flag}</span>}
              {country && <span>{country}</span>}
            </span>
          )}
          {memberSince && (
            <span className="inline-flex items-center gap-1"><span aria-hidden>·</span><span>Member since {memberSince}</span></span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="pf-status">
            <span className="pf-dot" style={{ background: online ? 'var(--ds-c-green, #30d158)' : 'var(--ds-text-3, #8a8a93)' }} aria-hidden />
            {online ? 'Online' : 'Offline'}
          </span>
          {respect}
        </div>
        {bio && <p className="pf-sub mt-2 mb-0 max-w-prose italic">“{bio}”</p>}
      </div>
    </div>

    <dl className="grid grid-cols-3 gap-2 mt-4 mb-0">
      {[
        ['Rating', String(rating)],
        ['Peak', String(peak)],
        ['Games', String(games)],
      ].map(([label, value]) => (
        <div key={label} className="pf-tile">
          <dt className="pf-tile-label">{label}</dt>
          <dd className="pf-tile-value pf-num m-0">{value}</dd>
        </div>
      ))}
    </dl>

    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 mt-3">
      {onNewGame && (
        <button type="button" className="pf-btn pf-btn--primary col-span-2 sm:col-span-1" onClick={onNewGame}>
          <Swords className="w-4 h-4" aria-hidden /> New game
        </button>
      )}
      {onFriends && (
        <button type="button" className="pf-btn" onClick={onFriends}>
          <Users className="w-4 h-4" aria-hidden /> Friends
        </button>
      )}
      <button type="button" className="pf-btn" onClick={onShare} aria-live="polite">
        {copied ? <Check className="w-4 h-4" aria-hidden /> : <Share2 className="w-4 h-4" aria-hidden />}
        {copied ? 'Link copied' : 'Share'}
      </button>
      {onSettings && (
        <button type="button" className="pf-btn" onClick={onSettings}>
          <Settings className="w-4 h-4" aria-hidden /> Settings
        </button>
      )}
      {signedIn && onSignOut && (
        <button type="button" className="pf-btn" onClick={onSignOut}>
          <LogOut className="w-4 h-4" aria-hidden /> Sign out
        </button>
      )}
      {!signedIn && onSignIn && (
        <button type="button" className="pf-btn pf-btn--primary" onClick={onSignIn}>
          <LogIn className="w-4 h-4" aria-hidden /> Sign in
        </button>
      )}
    </div>
  </header>
);
