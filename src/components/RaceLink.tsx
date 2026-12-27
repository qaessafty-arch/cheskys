import React from 'react';
import { useTranslation } from 'react-i18next';
import { Timer } from 'lucide-react';

/** The way in from the other puzzle screens: the last of their tabs. */
export const RaceLink: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const { t } = useTranslation();
  return (
    <button type="button" className="lobby-tab" onClick={onOpen} data-testid="open-race" title={t('race.linkText', 'As many as you can in 3 or 5 minutes')}>
      <Timer className="w-4 h-4" aria-hidden />
      <span>{t('race.title', 'Puzzle race')}</span>
    </button>
  );
};
