import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chess, Square } from 'chess.js';
import { Check, Flag, RotateCcw, X } from 'lucide-react';
import { ChessBoard } from './ChessBoard';
import { MiniBoard } from './MiniBoard';
import type { AppSettings } from '../types/chess';
import { RACE_PUZZLES } from '../data/racePuzzles';
import { soundManager } from '../utils/audio';
import { boardLook } from '../utils/boardPalette';
import {
  MISSES_ALLOWED, RACE_KINDS, clockText, endRace, hardestSolved, loadBests, loadSeen, missedCount, mover, nextPuzzle, playMove, rememberSeen, reply, saveScore, solvedCount, startRace,
  type Race, type RaceKind, type Tried,
} from '../puzzles/race';
import '../styles/puzzle-race.css';

type Showing = null | 'solved' | 'wrong';

/** The race as a chess board that fills up, one square for every puzzle. */
const Track: React.FC<{ tried: Tried[]; theme: AppSettings['boardTheme'] }> = ({ tried, theme }) => {
  const { t } = useTranslation();
  const look = boardLook(theme), from = Math.max(0, (Math.ceil(tried.length / 8) - 8) * 8), shown = tried.slice(from);
  const text = t('race.trackLabel', '{{solved}} solved, {{missed}} missed', { solved: tried.filter(x => x.solved).length, missed: tried.filter(x => !x.solved).length });
  return (
    <div className="race-track" role="img" aria-label={text} style={{ '--sq-light': look.light, '--sq-dark': look.dark } as React.CSSProperties}>
      {Array.from({ length: 64 }, (_, i) => {
        const x = shown[i], rank = Math.floor(i / 8), file = i % 8;
        return (
          <span key={i} data-row={rank} className={x ? (x.solved ? 'is-solved' : 'is-missed') : ''} data-dark={(rank + file) % 2 === 0 || undefined}
            data-now={i === shown.length || undefined} style={{ gridRow: 8 - rank, gridColumn: file + 1 }}>
            {x && (x.solved ? <Check aria-hidden /> : <X aria-hidden />)}
          </span>
        );
      })}
    </div>
  );
};

export const PuzzleRace: React.FC<{ settings: AppSettings }> = ({ settings }) => {
  const { t } = useTranslation();
  const [race, setRace] = useState<Race | null>(null);
  const [picked, setPicked] = useState<RaceKind>('three');
  const [bests, setBests] = useState(loadBests);
  const [isBest, setIsBest] = useState(false);
  const [showing, setShowing] = useState<Showing>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [review, setReview] = useState<Tried | null>(null);
  const timers = useRef<number[]>([]);
  const live = useRef<Race | null>(null);
  live.current = race;
  const heading = useRef<HTMLHeadingElement>(null);

  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)); };
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);

  /** The race is over: keep the score, once. */
  const finish = useCallback((r: Race) => {
    clearTimers();
    rememberSeen(r.tried);
    setIsBest(saveScore(r.kind, solvedCount(r)));
    setBests(loadBests());
    setShowing(null);
    setRace(r);
    if (solvedCount(r)) soundManager.playVictory(); else soundManager.playDefeat();
  }, []);

  const over = !!race?.over;
  useEffect(() => { if (over) heading.current?.focus(); }, [over]);

  const running = !!race && !race.over;
  useEffect(() => {
    if (!running) return;
    let warned = false;
    const id = window.setInterval(() => {
      const r = live.current, t0 = Date.now();
      setNow(t0);
      if (!r || r.over || r.endsAt === null) return;
      if (!warned && r.endsAt - t0 < 10_000) { warned = true; soundManager.playLowTime(); }
      if (t0 >= r.endsAt) finish(endRace(r, 'time'));
    }, 100);
    return () => clearInterval(id);
  }, [running, finish]);

  const start = (kind: RaceKind) => {
    clearTimers();
    setNow(Date.now()); setShowing(null); setLastMove(null); setReview(null);
    setRace(startRace(kind, RACE_PUZZLES, Date.now(), loadSeen()));
  };

  const goOn = (wait: number) => later(wait, () => {
    const r = live.current;
    if (!r || r.over) return;
    const next = nextPuzzle(r, RACE_PUZZLES, Date.now());
    setShowing(null); setLastMove(null);
    if (next.over) finish(next); else setRace(next);
  });

  const onMove = (from: Square, to: Square): boolean => {
    if (!race || race.over || showing) return false;
    const x = playMove(race, from, to);
    if (x.result === 'none') return false;
    if (x.result === 'wrong') {
      setRace(x.race); setShowing('wrong'); soundManager.playWrong(); goOn(1300);
      return false;
    }
    setRace(x.race); setLastMove({ from: x.move.from, to: x.move.to }); soundManager.playMove(x.move.piece, x.move.color);
    if (x.result === 'solved') { setShowing('solved'); soundManager.playCorrect(); goOn(420); return true; }
    later(280, () => {
      const r = live.current;
      if (!r || r.over || r.step % 2 === 0) return;
      const y = reply(r);
      setRace(y.race); setLastMove({ from: y.move.from, to: y.move.to }); soundManager.playMove(y.move.piece, y.move.color);
    });
    return true;
  };

  const game = useMemo(() => (race ? new Chess(race.fen) : null), [race?.fen]);
  /** The move that was wanted, drawn on the board after a miss. */
  const answer = useMemo(() => {
    if (!race || showing !== 'wrong') return undefined;
    const m = new Chess(race.fen).move(race.puzzle.moves[race.step]);
    return [{ from: m.from, to: m.to }];
  }, [race, showing]);

  const kindName = (k: RaceKind) => ({ three: t('race.three', '3 minutes'), five: t('race.five', '5 minutes'), untimed: t('race.untimed', 'No clock') })[k];
  const goal = (kind: string) => { const m = /^Mate in (\d)$/.exec(kind); return m ? t('race.goalMate', 'Mate in {{n}}', { n: m[1] }) : t('race.goalWin', 'Find the winning move'); };
  const side = (fen: string) => (mover(fen) === 'w' ? t('race.white', 'White to move') : t('race.black', 'Black to move'));

  if (!race) {
    return (
      <div className="race race--start" data-testid="puzzle-race" data-phase="start">
        <div className="race-intro">
          <h1>{t('race.title', 'Puzzle race')}</h1>
          <p>{t('race.intro', 'Solve as many as you can. They get harder as you go, and three misses end the race.')}</p>
        </div>
        <div className="race-kinds" role="radiogroup" aria-label={t('race.choose', 'Choose a race')}>
          {RACE_KINDS.map(k => (
            <label key={k} className="race-kind">
              <input type="radio" name="race-kind" value={k} checked={picked === k} onChange={() => setPicked(k)} />
              <span className="race-kind__name">{kindName(k)}</span>
              <span className="race-kind__best">{bests[k] ? t('race.best', 'Your best: {{n}}', { n: bests[k] }) : t('race.noBest', 'Not tried yet')}</span>
            </label>
          ))}
        </div>
        <button type="button" className="race-btn race-btn--main race-btn--big" onClick={() => start(picked)} data-testid="race-start">{t('race.start', 'Start')}</button>
      </div>
    );
  }

  if (race.over) {
    const missed = race.tried.filter(x => !x.solved), n = solvedCount(race), top = hardestSolved(race);
    const why = { time: t('race.timeUp', 'Time is up'), misses: t('race.threeMisses', 'Three misses'), ended: t('race.stopped', 'You ended the race'), cleared: t('race.cleared', 'You solved every puzzle there is') }[race.over];
    return (
      <div className="race race--over" data-testid="puzzle-race" data-phase="over">
        <section className="race-result">
          <p className="race-result__why">{why}</p>
          <h1 ref={heading} tabIndex={-1}><strong>{n}</strong> {t('race.solved', 'solved')}</h1>
          <p className="race-result__facts">
            {isBest ? t('race.newBest', 'A new best for {{race}}.', { race: kindName(race.kind) }) : bests[race.kind] ? t('race.bestStands', 'Your best for {{race}} is {{n}}.', { race: kindName(race.kind), n: bests[race.kind] }) : ''}
            {top > 0 && <> {t('race.hardest', 'Hardest one solved: {{rating}}.', { rating: top })}</>}
          </p>
          <Track tried={race.tried} theme={settings.boardTheme} />
          <div className="race-acts">
            <button type="button" className="race-btn race-btn--main" onClick={() => start(race.kind)} data-testid="race-again"><RotateCcw aria-hidden />{t('race.again', 'Race again')}</button>
            <button type="button" className="race-btn" onClick={() => { setRace(null); setReview(null); }}>{t('race.other', 'Choose another race')}</button>
          </div>
        </section>
        {missed.length > 0 && (
          <section className="race-missed">
            <h2>{t('race.missedTitle', 'The ones you missed')}</h2>
            <ul>
              {missed.map(x => (
                <li key={x.puzzle.fen}>
                  <button type="button" aria-expanded={review === x} onClick={() => setReview(review === x ? null : x)}>
                    <MiniBoard fen={x.puzzle.fen} theme={settings.pieceTheme} flipped={mover(x.puzzle.fen) === 'b'} />
                    <span>
                      <b>{goal(x.puzzle.kind)}</b>
                      <span>{side(x.puzzle.fen)}</span>
                      {review === x ? <bdi className="race-answer" dir="ltr">{x.puzzle.moves.join(' ')}</bdi> : <u>{t('race.showAnswer', 'Show the answer')}</u>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  const left = race.endsAt === null ? now - race.startedAt : race.endsAt - now, misses = missedCount(race);
  return (
    <div className="race race--run" data-testid="puzzle-race" data-phase="run" data-showing={showing ?? undefined}>
      <h1 className="sr-only">{t('race.title', 'Puzzle race')}</h1>
      <div className="race-board">
        <ChessBoard
          key={race.tried.length - (showing ? 1 : 0)}
          game={game!} isFlipped={mover(race.puzzle.fen) === 'b'}
          boardTheme={settings.boardTheme} pieceTheme={settings.pieceTheme} showCoordinates={settings.showCoordinates}
          highlightLastMove showLegalMoves={settings.showLegalMoves} lastMove={lastMove} onMove={onMove}
          disabled={!!showing || race.step % 2 === 1} arrows={answer} allowSpatial={false}
        />
      </div>
      <aside className="race-side">
        <p className="race-goal" aria-live="polite">
          <i data-side={mover(race.puzzle.fen)} aria-hidden />
          <span>{showing === 'wrong' ? t('race.wasMove', 'The move was {{move}}', { move: race.puzzle.moves[race.step] }) : showing === 'solved' ? t('race.right', 'Solved') : `${side(race.puzzle.fen)}. ${goal(race.puzzle.kind)}`}</span>
        </p>
        <dl className="race-score">
          <div className="race-clock" data-low={race.endsAt !== null && left < 10_000 || undefined}><dt>{race.endsAt === null ? t('race.timeUsed', 'Time') : t('race.timeLeft', 'Time left')}</dt><dd>{race.endsAt === null && left < 10_000 ? `0:0${Math.floor(left / 1000)}` : clockText(left)}</dd></div>
          <div><dt>{t('race.solvedLabel', 'Solved')}</dt><dd data-testid="race-solved">{solvedCount(race)}</dd></div>
          <div><dt>{t('race.misses', 'Misses')}</dt><dd className="race-misses" aria-label={`${misses} / ${MISSES_ALLOWED}`}>{Array.from({ length: MISSES_ALLOWED }, (_, i) => <X key={i} data-on={i < misses || undefined} aria-hidden />)}</dd></div>
        </dl>
        <Track tried={race.tried} theme={settings.boardTheme} />
        <button type="button" className="race-btn race-end" onClick={() => finish(endRace(race, 'ended'))}><Flag aria-hidden />{t('race.end', 'End race')}</button>
      </aside>
    </div>
  );
};
