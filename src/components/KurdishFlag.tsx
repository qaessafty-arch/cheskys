import React from 'react';
import { flagGeometry, KURDISTAN_COLORS } from '../brand/kurdistanFlag';

interface KurdishFlagProps {
  className?: string;
  /** Accessible name; decorative (hidden from screen readers) when omitted. */
  title?: string;
}

const G = flagGeometry(300);

/**
 * The flag of Kurdistan from the brand definition (src/brand/kurdistanFlag.ts):
 * official 2:3 proportions, red, white and green stripes and the golden sun
 * with 21 rays. Colours are fixed: themes never recolour it.
 */
export const KurdishFlag: React.FC<KurdishFlagProps> = ({ className = 'w-full h-full', title }) => (
  <div className={`relative overflow-hidden ${className}`} data-ds-keep>
    <svg viewBox={`0 0 ${G.width} ${G.height}`} xmlns="http://www.w3.org/2000/svg" className="w-full h-full block"
      preserveAspectRatio="xMidYMid slice" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} data-flag="kurdistan">
      <rect width={G.width} height={G.stripe} fill={KURDISTAN_COLORS.red} />
      <rect y={G.stripe} width={G.width} height={G.stripe} fill={KURDISTAN_COLORS.white} />
      <rect y={G.stripe * 2} width={G.width} height={G.height - G.stripe * 2} fill={KURDISTAN_COLORS.green} />
      <g fill={KURDISTAN_COLORS.sun}>
        <circle cx={G.sun.cx} cy={G.sun.cy} r={G.sun.disc} />
        <path d={G.sun.rays.join('')} />
      </g>
    </svg>
  </div>
);
