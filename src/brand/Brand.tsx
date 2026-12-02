import React from 'react';

/** URL of a brand asset in public/brand, correct at the site root and under a sub-path. */
export const brandUrl = (file: string) => `${import.meta.env.BASE_URL || '/'}brand/${file}`;

const LOGO_SRCSET = ['logo-128.webp 128w', 'logo-256.webp 256w', 'logo-512.webp 512w']
  .map(s => `${brandUrl(s.split(' ')[0])} ${s.split(' ')[1]}`).join(', ');

/** The official logo: the crowned knight before the flag of Kurdistan. */
export const BrandLogo: React.FC<{ size?: number; className?: string; decorative?: boolean }> = ({ size = 40, className = '', decorative }) => (
  <img src={brandUrl(size <= 64 ? 'logo-128.webp' : 'logo-256.webp')} srcSet={LOGO_SRCSET} sizes={`${size}px`}
    width={size} height={size} alt={decorative ? '' : 'Cheskys'} decoding="async"
    className={`select-none shrink-0 object-contain ${className}`} draggable={false} data-ds-keep />
);

/** The official banner (knight, crown and the flag of Kurdistan; 1256 x 590 proportions). */
export const BrandBanner: React.FC<{ className?: string }> = ({ className = '' }) => (
  <img src={brandUrl('banner-1200.webp')} srcSet={`${brandUrl('banner-1200.webp')} 1200w, ${brandUrl('banner-2400.webp')} 2400w`}
    sizes="(max-width: 640px) 100vw, 640px" width={1200} height={564} decoding="async"
    alt="Cheskys: a crowned chess knight before the flag of Kurdistan. Play, challenge, improve."
    className={`block w-full h-auto select-none ${className}`} draggable={false} data-ds-keep />
);

/** "Cheskys" with the violet "ys", matching the logo wordmark. */
export const Wordmark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`brand-wordmark ${className}`} data-ds-keep>Chesk<span className="brand-wordmark-accent">ys</span></span>
);
