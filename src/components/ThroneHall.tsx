import React, { useId } from 'react';
import { EmojiText } from './EmojiText';
import { Crown } from 'lucide-react';
import { showStat } from '../config/privilegedAccounts';

/** A founder seated on the leaderboard's throne hall. */
export interface ThronePlayer {
  uid: string;
  displayName: string;
  username: string;
  photoURL: string;
  avatar: string;
  flag: string;
  elo: number;
  throneSeat?: number;
  isCurrentUser?: boolean;
}

const SEAT_NAMES = ['I', 'II'];

/** A gold throne with a crimson back; the avatar sits in the arch. */
function ThroneArt({ gradientId }: { gradientId: string }) {
  const gold = `${gradientId}-gold`;
  const velvet = `${gradientId}-velvet`;
  return (
    <svg viewBox="0 0 120 150" className="absolute inset-0 w-full h-full" aria-hidden="true">
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FCE7A8" />
          <stop offset="0.45" stopColor="#F5C453" />
          <stop offset="1" stopColor="#8A6418" />
        </linearGradient>
        <linearGradient id={velvet} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B33A3B" />
          <stop offset="1" stopColor="#5A1415" />
        </linearGradient>
      </defs>
      {/* Crown finial */}
      <path d="M48 12 L52 2 L56 9 L60 0 L64 9 L68 2 L72 12 Z" fill={`url(#${gold})`} />
      {/* Back */}
      <path d="M18 116 L18 50 Q18 12 60 10 Q102 12 102 50 L102 116 Z" fill={`url(#${gold})`} />
      <path d="M28 112 L28 54 Q28 22 60 20 Q92 22 92 54 L92 112 Z" fill={`url(#${velvet})`} />
      {/* Post finials */}
      <circle cx="18" cy="48" r="5" fill={`url(#${gold})`} />
      <circle cx="102" cy="48" r="5" fill={`url(#${gold})`} />
      {/* Armrests */}
      <rect x="4" y="92" width="24" height="9" rx="4.5" fill={`url(#${gold})`} />
      <rect x="92" y="92" width="24" height="9" rx="4.5" fill={`url(#${gold})`} />
      {/* Seat */}
      <rect x="10" y="110" width="100" height="15" rx="4" fill={`url(#${gold})`} />
      <rect x="16" y="104" width="88" height="8" rx="3" fill={`url(#${velvet})`} />
      {/* Legs */}
      <rect x="16" y="125" width="9" height="23" rx="2" fill={`url(#${gold})`} />
      <rect x="95" y="125" width="9" height="23" rx="2" fill={`url(#${gold})`} />
    </svg>
  );
}

function Throne({ player }: { player: ThronePlayer }) {
  const gradientId = `throne${useId().replace(/:/g, '')}`;
  const seat = SEAT_NAMES[(player.throneSeat ?? 1) - 1] ?? String(player.throneSeat);
  const photo = player.photoURL || player.avatar;
  return (
    <figure className="flex flex-col items-center gap-2 min-w-0" aria-label={`Throne ${seat}: ${player.displayName}, founder`}>
      <div className="relative w-28 h-36 sm:w-32 sm:h-40">
        {/* Halo behind the throne; still when the player asks for reduced motion. */}
        <div className="absolute inset-x-2 top-2 h-24 rounded-full bg-[#F5C453]/25 blur-2xl motion-safe:animate-pulse" aria-hidden="true" />
        <ThroneArt gradientId={gradientId} />
        <div className="absolute left-1/2 top-[22%] -translate-x-1/2">
          <div className="relative rounded-full p-[3px] bg-gradient-to-b from-[#FCE7A8] to-[#8A6418] shadow-[0_0_18px_rgba(245,196,83,0.55)]">
            {photo ? (
              <img src={photo} alt="" referrerPolicy="no-referrer" className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover bg-black/60" />
            ) : (
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#14100A] flex items-center justify-center font-black text-lg text-[#F5C453]" data-ds-keep data-nb-keep>
                {player.displayName.charAt(0).toUpperCase()}
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 text-xs bg-black rounded-full leading-none p-0.5" aria-hidden="true"><EmojiText text={player.flag} /></span>
          </div>
        </div>
      </div>
      <figcaption className="flex flex-col items-center text-center min-w-0 max-w-[9rem]">
        <span className={`text-sm font-black truncate max-w-full ${player.isCurrentUser ? 'text-[#F5C453]' : 'text-white'}`}>{player.displayName}</span>
        {player.username && <span className="text-[10px] font-mono text-white/40 truncate max-w-full">@{player.username}</span>}
        <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#F5C453]">
          <Crown className="w-3 h-3" aria-hidden="true" /> Throne {seat}
        </span>
        <span className="mt-1 text-[10px] font-black px-1.5 py-0.5 rounded-sm border border-[#F5C453]/50 bg-[#F5C453]/15 text-[#FCE7A8]"><EmojiText text="👑 DEVELOPER" /></span>
        <span className="text-xs font-mono font-bold text-white/70">{showStat(player.elo)}</span>
      </figcaption>
    </figure>
  );
}

/** The founders' thrones, above every ranked player. */
export function ThroneHall({ thrones }: { thrones: ThronePlayer[] }) {
  if (thrones.length === 0) return null;
  return (
    <section
      aria-labelledby="throne-hall-title"
      className="glass-panel relative overflow-hidden p-5 sm:p-6 rounded-3xl border border-[#F5C453]/40 bg-gradient-to-b from-[#F5C453]/10 via-transparent to-[#8C2425]/10"
    >
      <h2 id="throne-hall-title" className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-[0.3em] text-[#F5C453]">
        <Crown className="w-4 h-4" aria-hidden="true" /> The Founders
      </h2>
      <div className="mt-4 flex items-end justify-center gap-6 sm:gap-16">
        {thrones.map(p => <Throne key={p.uid} player={p} />)}
      </div>
    </section>
  );
}
