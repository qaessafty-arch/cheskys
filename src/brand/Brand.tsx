import React from 'react';

/** URL of a brand asset in public/brand, correct at the site root and under a sub-path. */
export const brandUrl = (file: string) => `${import.meta.env.BASE_URL || '/'}brand/${file}`;

/** The official logo tile (crowned knight with the flag of Kurdistan). */
export const BrandLogo: React.FC<{ size?: number; className?: string; decorative?: boolean }> = ({ size = 40, className = '', decorative }) => (
  // Below 56 px the simplified mark keeps the flag large enough to recognise.
  <img src={brandUrl(size < 56 ? 'favicon.svg' : 'logo.svg')} width={size} height={size} alt={decorative ? '' : 'Cheskys'}
    className={`select-none shrink-0 ${className}`} draggable={false} data-ds-keep />
);

/** The official banner (knight, crown and the flag of Kurdistan). */
export const BrandBanner: React.FC<{ className?: string }> = ({ className = '' }) => (
  <img src={brandUrl('banner.svg')} alt="Cheskys: crowned knight before the flag of Kurdistan. Play, challenge, improve."
    className={`block w-full h-auto select-none ${className}`} draggable={false} data-ds-keep />
);

/** "Cheskys" with the violet "ys", matching the logo wordmark. */
export const Wordmark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`brand-wordmark ${className}`} data-ds-keep>Chesk<span className="brand-wordmark-accent">ys</span></span>
);
