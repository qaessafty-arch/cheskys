import React from 'react';

interface WatermarkProps {
  className?: string;
  onClick?: () => void;
}

/**
 * The studio signature. A small chip in the corner that opens "About us";
 * the full line shows on hover or focus, so it never covers the content
 * underneath for long.
 */
export const Watermark: React.FC<WatermarkProps> = ({ className = '', onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      dir="ltr"
      aria-label="Developed with respect and passion by null-tech. About us"
      className={`watermark-chip max-sm:hidden fixed bottom-4 right-4 max-lg:!bottom-[calc(68px+env(safe-area-inset-bottom))] z-40 watermark-glass-panel px-3 py-1.5 rounded-full flex items-center gap-1.5 select-none cursor-pointer group opacity-70 hover:opacity-100 focus-visible:opacity-100 transition-opacity ${className}`}
    >
      <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-amber-400" />
      <span className="text-[11px] font-medium text-white/60 whitespace-nowrap flex items-center">
        <span className="max-w-0 overflow-hidden group-hover:max-w-[16rem] group-focus-visible:max-w-[16rem] transition-[max-width] duration-300">
          developed with <span className="text-amber-400 font-semibold">respect</span> and{' '}
          <span className="text-red-400 font-semibold">passion</span> by&nbsp;
        </span>
        <span className="font-semibold text-white/80">null-tech</span>
      </span>
    </button>
  );
};
