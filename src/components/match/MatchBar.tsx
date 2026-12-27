import React, { useId, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import '../../styles/match.css';

export interface MatchAction {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  onClick?: () => void;
  disabled?: boolean;
  /** Bad for the player (resign) or a chance that will pass (claim a draw). */
  tone?: 'danger' | 'success';
  /** For switches: on or off. */
  pressed?: boolean;
  title?: string;
  /** Only when the visible word is not enough on its own. */
  ariaLabel?: string;
  /** No use without a keyboard, so touch screens leave it out. */
  keyboardOnly?: boolean;
}

const Action: React.FC<{ action: MatchAction }> = ({ action: { icon: Icon, ...a } }) => (
  <button
    type="button"
    id={a.id}
    onClick={a.onClick}
    disabled={a.disabled}
    title={a.title}
    aria-label={a.ariaLabel}
    aria-pressed={a.pressed}
    data-tone={a.tone}
    data-keyboard-only={a.keyboardOnly || undefined}
    className="match-action"
  >
    <Icon aria-hidden />
    <span>{a.label}</span>
  </button>
);

/** What a player can do during a game: the few that matter in a row, the rest behind More. */
export const MatchBar: React.FC<{ main: MatchAction[]; more: MatchAction[] }> = ({ main, more }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="match-bar" role="group" aria-label={t('controls.game', 'Game controls')}>
      <div className="match-bar__row">
        {main.map(a => <Action key={a.id} action={a} />)}
        <button type="button" id="btn-match-more" className="match-action" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(o => !o)}>
          <MoreHorizontal aria-hidden />
          <span>{t('nav.more', 'More')}</span>
        </button>
      </div>
      <div id={panelId} className="match-bar__row match-bar__more" hidden={!open}>
        {more.map(a => <Action key={a.id} action={a} />)}
      </div>
    </div>
  );
};
