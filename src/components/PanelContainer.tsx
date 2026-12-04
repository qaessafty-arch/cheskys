import React from 'react';

interface PanelContainerProps {
  children: React.ReactNode;
  className?: string;
}

export const PanelContainer: React.FC<PanelContainerProps> = ({ children, className = '' }) => {
  return (
    <div 
      className={`cks-view w-full max-w-7xl mx-auto p-4 sm:p-6 md:p-8 bg-black/40 backdrop-blur-md border border-white/10 shadow-2xl rounded-3xl flex flex-col gap-6 animate-in fade-in zoom-in-95 ${className}`}
      style={{
        // The theme's wallpaper (when it has one) sits behind a scrim of the page colour; the effects
        // setting decides how much of it shows (none at Subtle), and text is on solid surfaces anyway
        backgroundImage: 'linear-gradient(color-mix(in srgb, var(--ds-bg, #000) calc((1 - var(--fx-image, 0)) * 100%), transparent), color-mix(in srgb, var(--ds-bg, #000) calc((1 - var(--fx-image, 0)) * 100%), transparent)), var(--app-bg-image, none)',
        backgroundSize: 'cover',
        backgroundPosition: 'center'
      }}
    >
      {children}
    </div>
  );
};
