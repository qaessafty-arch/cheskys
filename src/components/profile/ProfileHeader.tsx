import { KurdishFlag } from '../KurdishFlag';
import React from 'react';
import { Camera, Check, LogOut, Share2, Settings, Swords, Users } from 'lucide-react';

interface ProfileHeaderProps {
  displayName: string;
  /** Empty when the player has none yet. */
  username: string;
  /** Shown in place of a missing username, for signed-in players. */
  onChooseUsername?: () => void;
  avatar: React.ReactNode;
  onEditAvatar: () => void;
  flag?: string;
  country?: string;
  /** Formatted join date, when known. */
  memberSince?: string;
  /** Presence to show. Leave it out when there is none to report (your own profile while connected). */
  online?: boolean;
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
  onSignOut?: () => void;
}

/**
 * The player's identity and headline numbers. One layout for every width:
 * identity first, then three headline numbers, then the actions (two columns
 * on a phone, a row from tablet up).
 */
export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  displayName, username, onChooseUsername, avatar, onEditAvatar, flag, country, memberSince, online, badges, respect, bio,
  rating, peak, games, copied, onNewGame, onFriends, onShare, onSettings, onSignOut,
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
          {username ? <span>@{username}</span>
            : onChooseUsername ? (
              <button type="button" onClick={onChooseUsername} className="underline underline-offset-2 cursor-pointer" style={{ color: 'var(--ds-accent, #38bdf8)' }}>
                Choose your @username
              </button>
            ) : <span>Guest account</span>}
          {(flag || country) && (
            <span className="inline-flex items-center gap-1">
              <span aria-hidden className="max-sm:hidden">·</span>
              {/kurd/i.test(country || '') || flag === '☀️'
                ? <KurdishFlag className="inline-block w-[21px] h-[14px] rounded-[2px] shadow-sm align-[-2px]" title="Flag of Kurdistan" />
                : flag && <span aria-hidden>{flag}</span>}
              {country && <span>{country}</span>}
            </span>
          )}
          {memberSince && (
            <span className="inline-flex items-center gap-1"><span aria-hidden className="max-sm:hidden">·</span><span>Member since {memberSince}</span></span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {online !== undefined && (
            <span className="pf-status" data-testid="profile-presence">
              <span className="pf-dot" style={{ background: online ? 'var(--ds-c-green, #30d158)' : 'var(--ds-text-3, #8a8a93)' }} aria-hidden />
              {online ? 'Online' : 'Offline'}
            </span>
          )}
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
      {onSignOut && (
        <button type="button" className="pf-btn" onClick={onSignOut}>
          <LogOut className="w-4 h-4" aria-hidden /> Sign out
        </button>
      )}
    </div>
  </header>
);
