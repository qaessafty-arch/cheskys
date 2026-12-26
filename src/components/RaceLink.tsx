import React from 'react';
import { useTranslation } from 'react-i18next';
import { Timer } from 'lucide-react';
import '../styles/puzzle-race.css';

/** The way in from the other puzzle screens. */
export const RaceLink: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const { t } = useTranslation();
  return (
    <button type="button" className="race-link" onClick={onOpen} data-testid="open-race">
      <Timer aria-hidden />
      <span><b>{t('race.title', 'Puzzle race')}</b><span>{t('race.linkText', 'As many as you can in 3 or 5 minutes')}</span></span>
    </button>
  );
};
