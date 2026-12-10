import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useDialogRef } from '../../system/useDialogRef';
import '../../styles/home.css';

interface ResumeGamePromptProps {
  opponent: string;
  moves: number;
  onResume: () => void;
  onNewGame: () => void;
}

/** Asks whether to continue the game that was in progress before the page reloaded. */
export const ResumeGamePrompt: React.FC<ResumeGamePromptProps> = ({ opponent, moves, onResume, onNewGame }) => {
  const { t } = useTranslation();
  const resumeRef = useRef<HTMLButtonElement>(null);
  // Starting a new game discards the saved one, so Escape does not choose it: the player picks.
  const dialogRef = useDialogRef(null);
  useEffect(() => { resumeRef.current?.focus(); }, []);
  return (
    <div className="home-resume" data-testid="resume-game-prompt">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="resume-title" aria-describedby="resume-desc"
        className="home-resume__box">
        <h2 id="resume-title" className="home-resume__title">{t('resume.title', 'Continue your game?')}</h2>
        <p id="resume-desc" className="home-resume__body">
          {t('resume.body', 'Your game against {{opponent}} was saved after {{count}} moves. Your clocks start again when you continue.', { opponent, count: Math.ceil(moves / 2) })}
        </p>
        <div className="home-resume__actions">
          <button type="button" onClick={onNewGame} className="home-resume__btn">
            {t('resume.newGame', 'New game')}
          </button>
          <button ref={resumeRef} type="button" onClick={onResume} className="home-resume__btn home-resume__btn--primary">
            {t('resume.continue', 'Continue')}
          </button>
        </div>
      </div>
    </div>
  );
};
