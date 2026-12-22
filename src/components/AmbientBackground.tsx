import React, { useState, useEffect } from 'react';
import { useSettings } from '../context/SettingsContext';

export const AmbientBackground: React.FC = () => {
  const { customBackground } = useSettings();
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [customBackground.imageUrl]);

  const isHighContrast = customBackground.mode === 'high_contrast';
  const isCustomImage = customBackground.mode === 'image' && customBackground.imageUrl && !imageFailed;
  const isCustomGradient = customBackground.mode === 'gradient';
  const isCustomColor = customBackground.mode === 'color';

  return (
    <>
      {/* Custom Wallpaper Layer if user selected an image */}
      {isCustomImage && (
        <>
          <div
            className="custom-bg-layer"
            style={{
              backgroundImage: `url("${customBackground.imageUrl}")`,
              opacity: customBackground.imageOpacity ?? 0.65,
              filter: customBackground.blur ? `blur(${customBackground.blur}px)` : undefined,
            }}
          >
            {/* Hidden image element to detect load error and fail gracefully */}
            <img
              src={customBackground.imageUrl}
              alt=""
              className="hidden"
              onError={() => setImageFailed(true)}
              referrerPolicy="no-referrer"
            />
          </div>
          {/* Readability Shield: protects glassmorphism panels against bright/cluttered photos */}
          <div className="custom-bg-shield" />
        </>
      )}

      {/* Custom Gradient Layer */}
      {isCustomGradient && (
        <div
          className="custom-bg-layer"
          style={{
            background: `linear-gradient(${customBackground.gradientAngle ?? 135}deg, ${
              customBackground.gradientStart || '#0f172a'
            }, ${customBackground.gradientEnd || '#1e1b4b'})`,
            opacity: 1,
          }}
        />
      )}

      {/* Custom Solid Color Layer */}
      {isCustomColor && (
        <div
          className="custom-bg-layer"
          style={{
            backgroundColor: customBackground.color || '#05070a',
            opacity: 1,
          }}
        />
      )}

      {/* High Contrast Background Layer */}
      {isHighContrast && (
        <div
          className="custom-bg-layer"
          style={{
            backgroundColor: '#080C14',
            opacity: 1,
          }}
        />
      )}
    </>
  );
};

