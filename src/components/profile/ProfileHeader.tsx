import { KurdishFlag } from '../KurdishFlag';
import React from 'react';
import { CalendarDays, Camera, Check, Crown, Flame, Image as ImageIcon, LogOut, MapPin, Medal, PenLine, PieChart, Share2, Swords, Trophy, Users } from 'lucide-react';
import { PROFILE_BANNERS, ProfileBannerId, bannerOf } from '../../utils/profileBanners';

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
  /** Rating change from the latest game, when known. */
  ratingDelta?: number | null;
  peak: number;
  games: number;
  wins?: number;
  losses?: number;
  /** Whole percent, null with no games. */
  winRate?: number | null;
  /** Current activity streak in days, and the longest run of days. */
  streak?: number;
  bestStreak?: number;
  copied: boolean;
  onNewGame?: () => void;
  onFriends?: () => void;
  onShare: () => void;
  /** Opens the profile editor (name, country, status, privacy). */
  onSettings?: () => void;
  onSignOut?: () => void;
  /** Preset banner behind the hero (src/utils/profileBanners.ts). */
  bannerId?: string;
  /** Lets the player pick a banner; leave out where they cannot. */
  onChangeBanner?: (id: ProfileBannerId) => void;
}

/** A row of the preset banners, as a radio group: arrows move, the choice applies at once. */
const BannerPicker: React.FC<{ value: ProfileBannerId; onChange: (id: ProfileBannerId) => void }> = ({ value, onChange }) => {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const rtl = document.documentElement.dir === 'rtl' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft');
    const next = (i + (rtl ? -step : step) + PROFILE_BANNERS.length) % PROFILE_BANNERS.length;
    onChange(PROFILE_BANNERS[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div className="pf-banner-picker" role="radiogroup" aria-label="Profile banner" data-testid="banner-picker">
      {PROFILE_BANNERS.map((b, i) => (
        <button
          key={b.id}
          ref={el => { refs.current[i] = el; }}
          type="button"
          role="radio"
          aria-checked={value === b.id}
          aria-label={b.label}
          title={b.label}
          tabIndex={value === b.id ? 0 : -1}
          className="pf-banner-swatch"
          data-banner-option={b.id}
          onClick={() => onChange(b.id)}
          onKeyDown={e => onKey(e, i)}
        >
          <span className="pf-hero__art" data-banner={b.id} aria-hidden />
        </button>
      ))}
    </div>
  );
};

const BannerControl: React.FC<{ value: ProfileBannerId; onChange: (id: ProfileBannerId) => void }> = ({ value, onChange }) => {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" className="pf-btn pf-btn--quiet" onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="banner-toggle">
        <ImageIcon className="w-4 h-4" aria-hidden /> Banner
      </button>
      {open && <BannerPicker value={value} onChange={onChange} />}
    </>
  );
};

/**
 * The player's identity and headline numbers: one component, two compositions.
 * Phones: compact hero, then a 2×2 grid of the four key numbers.
 * Tablet and up: full-width hero with the actions at its end, then all five numbers in a row.
 */
export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  displayName, username, onChooseUsername, avatar, onEditAvatar, flag, country, memberSince, online, badges, respect, bio,
  rating, ratingDelta, peak, games, wins, losses, winRate, streak, bestStreak, copied, onNewGame, onFriends, onShare, onSettings, onSignOut,
  bannerId, onChangeBanner,
}) => (
  <div className="pf-head">
    <header className="pf-card pf-hero" aria-label="Player profile">
      <div className="pf-hero__art" data-banner={bannerOf(bannerId)} data-testid="profile-banner" aria-hidden />
      <div className="pf-hero__body">
        <div className="relative shrink-0">
          {avatar}
          <button
            type="button"
            onClick={onEditAvatar}
            aria-label="Change avatar"
            className="pf-hero__cam absolute -bottom-1.5 -right-1.5 w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
          >
            <Camera className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="pf-hero__name m-0 break-words">{displayName}</h1>
            {badges}
          </div>
          <div className="pf-sub mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {username ? <span>@{username}</span>
              : onChooseUsername ? (
                <button type="button" onClick={onChooseUsername} className="underline underline-offset-2 cursor-pointer" style={{ color: 'var(--ds-accent-text, var(--ds-accent))' }}>
                  Choose your @username
                </button>
              ) : <span>Guest account</span>}
            {(flag || country) && (
              <span className="inline-flex items-center gap-1">
                <span aria-hidden className="max-sm:hidden">·</span>
                {/kurd/i.test(country || '') || flag === '☀️'
                  ? <KurdishFlag className="inline-block w-[21px] h-[14px] rounded-[2px] shadow-sm align-[-2px]" title="Flag of Kurdistan" />
                  : flag ? <span aria-hidden>{flag}</span> : <MapPin className="w-3.5 h-3.5" aria-hidden />}
                {country && <span>{country}</span>}
              </span>
            )}
            {memberSince && (
              <span className="inline-flex items-center gap-1"><span aria-hidden className="max-sm:hidden">·</span><CalendarDays className="w-3.5 h-3.5" aria-hidden /><span>Joined {memberSince}</span></span>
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

        <div className="pf-hero__actions">
          {onSettings && (
            <button type="button" className="pf-btn pf-btn--primary" onClick={onSettings} data-testid="profile-edit">
              <PenLine className="w-4 h-4" aria-hidden /> Edit profile
            </button>
          )}
          <button type="button" className="pf-btn" onClick={onShare} aria-live="polite">
            {copied ? <Check className="w-4 h-4" aria-hidden /> : <Share2 className="w-4 h-4" aria-hidden />}
            {copied ? 'Link copied' : 'Share'}
          </button>
        </div>
      </div>

      <div className="pf-hero__more">
        {onNewGame && (
          <button type="button" className="pf-btn pf-btn--quiet" onClick={onNewGame}>
            <Swords className="w-4 h-4" aria-hidden /> New game
          </button>
        )}
        {onFriends && (
          <button type="button" className="pf-btn pf-btn--quiet" onClick={onFriends}>
            <Users className="w-4 h-4" aria-hidden /> Friends
          </button>
        )}
        {onChangeBanner && <BannerControl value={bannerOf(bannerId)} onChange={onChangeBanner} />}
        {onSignOut && (
          <button type="button" className="pf-btn pf-btn--quiet" onClick={onSignOut}>
            <LogOut className="w-4 h-4" aria-hidden /> Sign out
          </button>
        )}
      </div>
    </header>

    <dl className="pf-card pf-statbar m-0" aria-label="Performance" data-testid="profile-stats">
      <div className="pf-stat">
        <Crown className="pf-stat__icon" aria-hidden />
        <dt className="pf-tile-label">Rating</dt>
        <dd className="pf-stat__value pf-num m-0">
          {rating}
          {typeof ratingDelta === 'number' && ratingDelta !== 0 && (
            <span className="pf-stat__delta" style={{ color: ratingDelta > 0 ? 'var(--ds-c-green-text)' : 'var(--ds-c-red-text)' }}>
              {ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta}<span className="sr-only"> since the last game</span>
            </span>
          )}
        </dd>
      </div>
      <div className="pf-stat">
        <Trophy className="pf-stat__icon" aria-hidden />
        <dt className="pf-tile-label">Games played</dt>
        <dd className="pf-stat__value pf-num m-0">{games}</dd>
      </div>
      <div className="pf-stat">
        <PieChart className="pf-stat__icon" aria-hidden />
        <dt className="pf-tile-label">Win rate</dt>
        <dd className="pf-stat__value pf-num m-0">
          {winRate === null || winRate === undefined ? '—' : `${winRate}%`}
          {games > 0 && wins !== undefined && losses !== undefined && <span className="pf-stat__delta pf-muted">{wins}W / {losses}L</span>}
        </dd>
      </div>
      <div className="pf-stat">
        <Flame className="pf-stat__icon" aria-hidden />
        <dt className="pf-tile-label">Current streak</dt>
        <dd className="pf-stat__value pf-num m-0">
          {streak ?? 0}<span className="pf-stat__unit">{streak === 1 ? ' day' : ' days'}</span>
          {!!bestStreak && <span className="pf-stat__delta pf-muted">Best {bestStreak}</span>}
        </dd>
      </div>
      <div className="pf-stat pf-stat--extra">
        <Medal className="pf-stat__icon" aria-hidden />
        <dt className="pf-tile-label">Best rating</dt>
        <dd className="pf-stat__value pf-num m-0">{peak}</dd>
      </div>
    </dl>
  </div>
);
