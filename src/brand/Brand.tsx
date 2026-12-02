import React from 'react';

/** URL of a brand asset in public/brand, correct at the site root and under a sub-path. */
export const brandUrl = (file: string) => `${import.meta.env.BASE_URL || '/'}brand/${file}`;

const LOGO_SRCSET = ['logo-128.webp 128w', 'logo-256.webp 256w', 'logo-512.webp 512w']
  .map(s => `${brandUrl(s.split(' ')[0])} ${s.split(' ')[1]}`).join(', ');

/** The official logo: the crowned knight before the flag of Kurdistan, in Obsidian Blue. */
export const BrandLogo: React.FC<{ size?: number; className?: string; decorative?: boolean }> = ({ size = 40, className = '', decorative }) => (
  <img src={brandUrl(size <= 64 ? 'logo-128.webp' : 'logo-256.webp')} srcSet={LOGO_SRCSET} sizes={`${size}px`}
    width={size} height={size} alt={decorative ? '' : 'Cheskys'} decoding="async"
    className={`select-none shrink-0 object-contain ${className}`} draggable={false} data-ds-keep />
);

/** The compact emblem: the crowned C with the knight. For tight spaces (sidebars, badges). */
export const BrandEmblem: React.FC<{ size?: number; className?: string; decorative?: boolean }> = ({ size = 32, className = '', decorative }) => (
  <img src={brandUrl('emblem-128.webp')} srcSet={`${brandUrl('emblem-128.webp')} 128w, ${brandUrl('emblem-256.webp')} 256w`} sizes={`${size}px`}
    width={size} height={size} alt={decorative ? '' : 'Cheskys'} decoding="async"
    className={`select-none shrink-0 object-contain ${className}`} draggable={false} data-ds-keep />
);

/** The official banner: the crowned knight in the obsidian arena before the flag of Kurdistan. */
export const BrandBanner: React.FC<{ className?: string; eager?: boolean }> = ({ className = '', eager }) => (
  <img src={brandUrl('banner-1200.webp')} srcSet={`${brandUrl('banner-1200.webp')} 1200w, ${brandUrl('banner-2400.webp')} 2400w`}
    sizes="(max-width: 640px) 100vw, 640px" width={1200} height={675} decoding="async" loading={eager ? 'eager' : 'lazy'}
    alt="Cheskys: a crowned chess knight in an obsidian arena before the flag of Kurdistan. More than a game."
    className={`block w-full h-auto select-none ${className}`} draggable={false} data-ds-keep />
);

/** The CHESKYS wordmark in chrome lettering, matching the logo. */
export const Wordmark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`brand-wordmark ${className}`} data-ds-keep>Cheskys</span>
);
