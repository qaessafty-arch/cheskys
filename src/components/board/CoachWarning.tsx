import React, { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ReviewedMistake } from '../../coach/review';

const WORDS = { blunder: ['coachWarn.blunder', 'is a blunder'], mistake: ['coachWarn.mistake', 'is a mistake'], inaccuracy: ['coachWarn.inaccuracy', 'is not exact'] } as const;
const BTN = 'min-h-11 flex-1 rounded-[10px] px-4 text-sm font-semibold cursor-pointer outline-offset-2';

/** The coach stops a bot game after a costly move: take it back, or play on. */
export const CoachWarning: React.FC<{ mistake: ReviewedMistake; onTakeBack: () => void; onPlayOn: () => void }> = ({ mistake, onTakeBack, onPlayOn }) => {
  const { t } = useTranslation();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus({ preventScroll: true }); }, []);
  const [key, word] = WORDS[mistake.severity];
  return (
    <section
      role="alertdialog" aria-labelledby="coach-warning-title" aria-describedby="coach-warning-text"
      className="w-full rounded-[14px] border border-[var(--ds-border-strong,rgba(255,255,255,0.18))] bg-[var(--ds-surface,#1f2a35)] p-3.5 text-[var(--ds-text,#fff)]"
    >
      <h2 id="coach-warning-title" className="m-0 flex items-center gap-2 text-base font-semibold"><AlertTriangle className="h-5 w-5 shrink-0 text-[var(--ds-c-orange-text,#FFB340)]" aria-hidden="true" /><span><bdi>{mistake.playedSan}</bdi> {t(key, word)}</span></h2>
      <div id="coach-warning-text">
        <p dir="auto" className="m-0 mt-1.5 text-sm text-[var(--ds-text-2,rgba(255,255,255,0.75))]">{mistake.explanation}</p>
        {mistake.bestSan && <p className="m-0 mt-1 text-sm">{t('coachWarn.better', 'The arrow shows a better move:')} <bdi className="font-semibold">{mistake.bestSan}</bdi></p>}
      </div>
      <div className="mt-3 flex gap-2">
        <button ref={first} type="button" onClick={onTakeBack} className={`${BTN} bg-[var(--ds-accent,#0A84FF)] text-[var(--ds-on-accent,#0b1620)]`}>{t('coachWarn.takeBack', 'Take it back')}</button>
        <button type="button" onClick={onPlayOn} className={`${BTN} bg-[var(--ds-fill-2,rgba(255,255,255,0.1))]`}>{t('coachWarn.playOn', 'Play on')}</button>
      </div>
    </section>
  );
};
