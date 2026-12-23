import React, { useState, useEffect, useRef } from 'react';
import { EmojiText } from './EmojiText';
import { Crown, Shield, Award } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getHonorRank } from '../utils/respectSystem';

interface RespectHonorBadgeProps {
  respectPoints: number | string;
  honorRank?: string;
  rankBadge?: string;
  variant?: 'header-rank' | 'points-pill' | 'compact-pill' | 'drawer-row';
  showIcon?: boolean;
  interactive?: boolean;
  onClick?: () => void;
  className?: string;
}

export const RespectHonorBadge: React.FC<RespectHonorBadgeProps> = ({
  respectPoints,
  honorRank,
  rankBadge,
  variant = 'points-pill',
  showIcon = true,
  interactive = false,
  onClick,
  className = ''
}) => {
  const { t } = useTranslation();
  const [isUpdating, setIsUpdating] = useState(false);
  const [pointDelta, setPointDelta] = useState<number | null>(null);
  const [displayPoints, setDisplayPoints] = useState<number | string>(respectPoints);
  const prevPointsRef = useRef<number | string>(respectPoints);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const numPoints = typeof respectPoints === 'number' 
    ? respectPoints 
    : parseInt(String(respectPoints)) || 0;

  const derivedRank = getHonorRank(respectPoints);
  const activeHonorTitle = honorRank || derivedRank.title;
  const activeBadgeIcon = rankBadge || derivedRank.badge;

  // Reactively track point updates and trigger rewarding animation
  useEffect(() => {
    const prev = prevPointsRef.current;
    if (prev !== respectPoints) {
      const prevNum = typeof prev === 'number' ? prev : parseInt(String(prev)) || 0;
      const currentNum = typeof respectPoints === 'number' ? respectPoints : parseInt(String(respectPoints)) || 0;

      if (currentNum > prevNum && prevNum > 0) {
        setPointDelta(currentNum - prevNum);
      }

      setIsUpdating(true);
      setDisplayPoints(respectPoints);
      prevPointsRef.current = respectPoints;

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setIsUpdating(false);
        setPointDelta(null);
      }, 1300);
    }
  }, [respectPoints]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // 1. Variant: Header Rank (Used next to username in Profile Header)
  if (variant === 'header-rank') {
    return (
      <span
        className={`respect-badge-entry inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-xs font-medium max-w-full ${className}`}
        style={{ borderColor: 'var(--ds-border, rgba(255,255,255,0.12))', color: 'var(--ds-text-2, #c0c0c8)', background: 'transparent' }}
        title={`Honor Title: ${activeHonorTitle}`}
        data-testid="profile-rank-tag"
      >
        <span className="text-sm leading-none select-none" aria-hidden><EmojiText text={activeBadgeIcon} /></span>
        <span className="truncate">{activeHonorTitle}</span>
      </span>
    );
  }

  // 2. Variant: Drawer Row (Used in Mobile Profile Drawer)
  if (variant === 'drawer-row') {
    return (
      <div 
        className={`respect-badge-entry flex items-center justify-between p-3 rounded-2xl bg-ui-well border border-ui-accent-line relative overflow-hidden transition-all duration-300 shadow-md ${
          isUpdating ? 'respect-bloom-active border-ui-accent-line-2' : ''
        } ${className}`}
      >
        <div className="absolute inset-0 respect-shimmer-sheen pointer-events-none opacity-30" />
        
        <div className="flex items-center gap-2 relative z-10">
          <div className="w-8 h-8 rounded-xl bg-ui-accent-soft border border-ui-accent-line flex items-center justify-center text-sm shadow-inner">
            <EmojiText text={activeBadgeIcon} />
          </div>
          <div>
            <div className="text-xs font-bold text-ui-text flex items-center gap-1">
              <span>Honor & Respect Score</span>
            </div>
            <div className="text-[11px] text-ui-accent-text font-medium font-mono">
              {activeHonorTitle}
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-1.5">
          {pointDelta && (
            <span className="respect-delta-pill absolute -top-5 right-0 text-[11px] font-black font-mono text-ui-success-text bg-ui-panel border border-ui-success-line px-1.5 py-0.5 rounded-full shadow-lg">
              +{pointDelta}
            </span>
          )}
          <span 
            className={`text-sm sm:text-base font-mono font-black tracking-tight text-ui-accent-text ${
              isUpdating ? 'respect-points-bump' : ''
            }`}
          >
            {displayPoints} pts
          </span>
        </div>
      </div>
    );
  }

  // 3. Variant: Compact Pill (Used in Global Header bar)
  if (variant === 'compact-pill') {
    return (
      <div
        onClick={onClick}
        className={`respect-badge-entry inline-flex items-center gap-1.5 py-1.5 px-2.5 sm:px-3 rounded-xl bg-ui-accent-soft hover:bg-ui-accent-soft-2 border border-ui-accent-line text-ui-text text-xs font-black transition-all hover:scale-[1.02] relative overflow-hidden select-none ${
          interactive ? 'cursor-pointer' : ''
        } ${isUpdating ? 'respect-bloom-active ring-1 ring-ui-accent-line-2' : ''} ${className}`}
      >
        <div className="absolute inset-0 respect-shimmer-sheen pointer-events-none opacity-30" />
        
        {pointDelta && (
          <span className="respect-delta-pill absolute -top-4 right-2 text-[10px] font-black font-mono text-ui-success-text bg-ui-panel border border-ui-success-line px-1.5 py-0.2 rounded-full shadow-md z-20">
            +{pointDelta}
          </span>
        )}

        <span className="text-sm select-none relative z-10"><EmojiText text={activeBadgeIcon} /></span>
        <span 
          className={`font-mono relative z-10 transition-all ${
            isUpdating ? 'respect-points-bump text-ui-text font-extrabold' : 'text-ui-accent-text'
          }`}
        >
          {displayPoints}
        </span>
        <span className="hidden lg:inline text-[10px] text-ui-text-2 uppercase font-semibold relative z-10">
          Respect
        </span>
      </div>
    );
  }

  // 4. Default: Points Pill (Used in Tab Row / Desktop Profile Section)
  return (
    <div
      onClick={onClick}
      className={`respect-badge-entry relative inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-ui-panel border border-ui-accent-line hover:border-ui-accent-line-2 text-sm font-mono shadow-md backdrop-blur-md transition-all duration-300 overflow-hidden group select-none ${
        interactive ? 'cursor-pointer hover:scale-[1.02]' : ''
      } ${isUpdating ? 'respect-bloom-active ring-2 ring-ui-accent-line' : ''} ${className}`}
      title={`${activeHonorTitle} • ${numPoints} Total Respect Points`}
    >
      {/* Background ambient shimmer */}
      <div className="absolute inset-0 respect-shimmer-sheen pointer-events-none opacity-40 group-hover:opacity-75 transition-opacity" />

      {/* Floating delta pill */}
      {pointDelta && (
        <div className="respect-delta-pill absolute -top-3.5 right-4 z-20 text-[11px] font-black font-mono text-ui-success-text bg-ui-panel border border-ui-success-line px-2 py-0.5 rounded-full shadow-xl">
          +{pointDelta} pts
        </div>
      )}

      {/* Badge Icon & Label */}
      <div className="flex items-center gap-1.5 relative z-10">
        <span className="text-base select-none group-hover:scale-110 transition-transform duration-200">
          {activeBadgeIcon}
        </span>
        <span className="text-ui-accent-text font-bold text-xs sm:text-sm tracking-wide">
          {t('lobby.respect', 'Respect')}:
        </span>
      </div>

      {/* Animated Numerical Points Display */}
      <div className="relative z-10 flex items-center gap-1">
        <span
          className={`font-black tracking-tight text-ui-text transition-all text-xs sm:text-sm ${
            isUpdating ? 'respect-points-bump text-ui-warning-text' : ''
          }`}
        >
          {displayPoints}
        </span>
        <span className="text-[11px] font-semibold text-ui-text-2">{t('lobby.pts', 'pts')}</span>
      </div>

      {/* Subtle rank trophy hint */}
      <div className="relative z-10 ps-1 border-s border-ui-line hidden sm:flex items-center text-[10px] font-sans font-bold text-ui-accent-text truncate max-w-[110px]">
        {activeHonorTitle}
      </div>
    </div>
  );
};
