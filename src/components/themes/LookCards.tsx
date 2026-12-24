import React, { useMemo } from 'react';
import { Check, Lock } from 'lucide-react';
import type { BoardThemeId, PieceThemeId } from '../../types/chess';
import type { UITheme } from '../../types/theme';
import { boardLook } from '../../utils/boardPalette';
import { deriveTokens, tokensToStyle } from '../../utils/themeTokens';
import { ChessPiece } from '../ChessPiece';

/** A name as it reads best on a card: no leading symbol, no note in brackets. */
export const cleanName = (name: string) => name.replace(/^[^\p{L}\d]+/u, '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();

export const LookCard: React.FC<{
  id: string;
  name: string;
  on: boolean;
  onPick: () => void;
  /** Said in place of nothing: a price, for a theme that is not owned. */
  price?: string;
  onNear?: () => void;
  children: React.ReactNode;
}> = ({ id, name, on, onPick, price, onNear, children }) => (
  <button type="button" className="look-card" aria-pressed={on} data-look={id} onClick={onPick} onPointerEnter={onNear} onFocus={onNear}>
    <span className="look-card__art" aria-hidden>{children}</span>
    <span className="look-card__name">
      <span className="look-card__text">{name}</span>
      {on && <Check className="look-card__check" aria-hidden />}
      {price && <span className="look-card__price"><Lock aria-hidden />{price}</span>}
    </span>
  </button>
);

/** A theme drawn with its own colours: its page, its type, its button, and a strip of its board. */
export const ThemeArt: React.FC<{ theme: UITheme }> = React.memo(({ theme }) => {
  const style = useMemo(() => tokensToStyle(deriveTokens(theme)), [theme]);
  const { boardLight = '#eeeed2', boardDark = '#769656' } = theme.colors;
  return (
    <span className="look-theme" style={style as React.CSSProperties}>
      <span className="look-theme__panel"><b>Aa</b><i /><i /><u /></span>
      <span className="look-theme__board">{Array.from({ length: 18 }, (_, i) => <span key={i} style={{ background: (Math.floor(i / 3) + (i % 3)) % 2 ? boardDark : boardLight }} />)}</span>
    </span>
  );
});

const squares = (id: BoardThemeId) => {
  const look = boardLook(id);
  // The inlaid board is one picture of all 64 squares: show the same squares of it.
  return (i: number, across: number): React.CSSProperties => (look.squaresImage
    ? { backgroundImage: `url(${import.meta.env.BASE_URL}${look.squaresImage})`, backgroundSize: '800%', backgroundPosition: `${((i % across) / 7) * 100}% ${(Math.floor(i / across) / 7) * 100}%` }
    : { background: (Math.floor(i / across) + (i % across)) % 2 ? look.dark : look.light });
};

export const BoardArt: React.FC<{ board: BoardThemeId; pieces: PieceThemeId }> = React.memo(({ board, pieces }) => {
  const of = squares(board);
  return (
    <span className="look-squares" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} style={of(i, 4)}>
          {i === 2 && <ChessPiece type="k" color="b" theme={pieces} />}
          {i === 9 && <ChessPiece type="n" color="w" theme={pieces} />}
        </span>
      ))}
    </span>
  );
});

export const PiecesArt: React.FC<{ board: BoardThemeId; pieces: PieceThemeId }> = React.memo(({ board, pieces }) => {
  const of = squares(board);
  return (
    <span className="look-squares" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
      {(['k', 'q', 'n', 'n', 'q', 'p'] as const).map((type, i) => <span key={i} style={of(i, 3)}><ChessPiece type={type} color={i < 3 ? 'b' : 'w'} theme={pieces} /></span>)}
    </span>
  );
});

/** A row of choices where one is on. */
export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void;
}) {
  return (
    <div className="look-row">
      <span className="look-row__label">{label}</span>
      <div role="group" aria-label={label} className="look-choice">
        {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
      </div>
    </div>
  );
}
