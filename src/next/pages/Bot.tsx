import { useEffect, useRef, useState } from 'react';
import { hintFor, type HintStep } from '../../coach/hints';
import { useAuth } from '../../context/AuthContext';
import { engine } from '../../engine/client';
import type { PieceColor } from '../../types/chess';
import { usePlayer } from '../adapters/player';
import { readGame, toParams } from '../analysis/line';
import { useBoardView } from '../arena/settings';
import { gameBoard, gamePage, gameStage } from '../board/layout';
import { MoveList } from '../board/MoveList';
import { ReplayBar, useReplay } from '../board/Replay';
import { useMoveSounds } from '../board/sounds';
import { Stage } from '../board/Stage';
import { Portrait } from '../bots/Portrait';
import { useBotGame } from '../bots/useBotGame';
import { Button } from '../design/Button';
import { Notice } from '../design/states';
import { pathFor } from '../router';
import { Link } from '../shell/Link';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const WORD = { inaccuracy: 'is a little loose', mistake: 'is a mistake', blunder: 'is a serious mistake' };
const RESULT = { win: 'You won', loss: 'You lost', draw: 'Draw' };

export default function BotGamePage() {
  const player = usePlayer();
  const { user, profile } = useAuth();
  const b = useBotGame(user?.uid, user?.uid || profile?.uid || 'guest');
  const deep = useBoardView().mode === '3d';
  const [turned, setTurned] = useState(false);
  const [asking, setAsking] = useState(false);
  const [hint, setHint] = useState<HintStep | null>(null);
  const [looking, setLooking] = useState(false);
  const position = useRef('');
  const moves = b.board?.history() ?? [];
  const fen = b.board?.fen() ?? '';
  position.current = fen;
  const pgn = b.end && b.board ? b.board.pgn() : '';
  const [line, setLine] = useState<ReturnType<typeof readGame>>(null);
  useEffect(() => setLine(pgn ? readGame(pgn) : null), [pgn]);
  const replay = useReplay(line);
  useMoveSounds(replay.shown?.fen ?? fen, b.end ? replay.moves : moves, !!b.game);
  useEffect(() => { setHint(null); setLooking(false); }, [fen]);

  if (!b.game || !b.bot || !b.board) {
    return <Notice title="No bot game is open"><p>Pick a bot on the Play page.</p><p><Link href={pathFor('play')} className={link}>Go to Play</Link></p></Notice>;
  }
  const { game: g, bot, warning } = b;
  const last = b.board.history({ verbose: true }).at(-1);
  const bottom: PieceColor = turned ? (g.side === 'w' ? 'b' : 'w') : g.side;
  const help = async () => {
    const at = fen; setLooking(true);
    const r = await engine.search({ fen: at }, { depth: 12, timeMs: 700 }).catch(() => null);
    // The position may have changed while it looked.
    if (position.current !== at) return;
    setLooking(false);
    const san = r?.bestMove && b.board!.moves({ verbose: true }).find(m => m.from + m.to + (m.promotion ?? '') === r.bestMove)?.san;
    if (san) { if (!hint) b.helped(); setHint(hintFor(at, san, undefined, (hint?.level ?? 0) + 1)); }
  };
  // The bot's row has its picture; both rows are as high, so nothing moves when the board turns.
  const row = (side: PieceColor) => (
    <div className="flex min-h-14 items-center gap-3 py-1.5 short:flex-col short:items-start short:py-0">
      {side !== g.side && <Portrait bot={bot} className="size-11" />}
      <p className="min-w-0 text-base"><span className="block truncate font-semibold">{side === g.side ? player.displayName : bot.name} <span className="font-normal text-text-secondary">{side === g.side ? '' : bot.elo}</span></span></p>
      {side !== g.side && b.said && <p role="status" className="min-w-0 rounded-md bg-surface-raised px-3 py-2 text-sm short:hidden">{b.said}</p>}
    </div>
  );
  return (
    <div className={gamePage(deep)}>
      <section aria-label="Game" className={gameBoard(deep)}>
        <div className="short:col-start-2 short:row-start-1">{row(bottom === 'w' ? 'b' : 'w')}</div>
        <div className="short:col-start-1 short:row-span-3 short:row-start-1">
          <Stage className={gameStage(deep)} fen={replay.shown?.fen ?? fen} last={replay.shown ? replay.shown.last : last ?? null} side={bottom} mover={g.side} canMove={b.mine} plan={!b.end && !warning} marks={hint?.squares} onMove={b.move}
            arrows={warning?.bestUci ? [{ from: warning.bestUci.slice(0, 2), to: warning.bestUci.slice(2, 4) }] : undefined} />
        </div>
        <div className="short:col-start-2 short:row-start-3">{row(bottom)}</div>
      </section>

      <div className="min-w-0 space-y-3">
        {!b.end && <p data-testid="turn" className="display text-xl">{warning ? 'The coach stopped the game' : b.checking ? 'The coach is looking' : b.mine ? 'Your move' : `${bot.name} is thinking`}</p>}
        <p aria-live="polite" className="sr-only">{moves.length ? `${moves.length % 2 ? 'White' : 'Black'} played ${moves.at(-1)}` : ''}</p>
        {b.failed && <div role="alert" className="slab space-y-3 p-4 text-sm"><p>{bot.name} could not answer.</p><Button onClick={b.retry}>Try again</Button></div>}

        {warning && (
          <section role="alertdialog" aria-label="The coach" className="slab space-y-3 border-s-4 border-warning p-4">
            <h2 className="display text-xl"><bdi>{warning.playedSan}</bdi> {WORD[warning.severity]}</h2>
            <p className="text-sm">{warning.explanation}</p>
            {warning.bestSan && <p className="text-sm text-text-secondary">The arrow shows a better move: <bdi className="font-semibold text-text-primary">{warning.bestSan}</bdi>.</p>}
            <div className="flex flex-wrap gap-2"><Button autoFocus onClick={b.takeBack}>Take it back</Button><Button look="secondary" onClick={b.playOn}>Play on</Button></div>
          </section>
        )}

        {b.end && (
          <section aria-label="Result" className="slab space-y-3 p-5">
            <div role="status"><h2 className="display text-2xl">{RESULT[b.end.result]}</h2></div>
            <p className="text-sm text-text-secondary">{b.end.reason}{g.help ? ` With help ${g.help === 1 ? 'once' : `${g.help} times`}.` : ''}</p>
            {replay.total > 0 && <ReplayBar replay={replay} />}
            <div className="flex flex-wrap gap-3"><Button onClick={b.again}>Play again, other colour</Button></div>
            <p className="flex flex-wrap gap-x-4"><Link href={pathFor('play')} className={link}>Choose another bot</Link>
              {line?.uci.length ? <Link href={`${pathFor('analysis')}?${toParams(line, g.side)}`} className={link}>Analyse this game</Link> : null}</p>
          </section>
        )}

        {!b.end && !warning && (asking ? (
          <section role="alertdialog" aria-label="Resign this game?" className="space-y-3 rounded-lg border border-danger bg-surface p-4">
            <p className="text-sm font-semibold">Resign this game? {bot.name} wins.</p>
            <div className="flex flex-wrap gap-3"><Button autoFocus look="secondary" onClick={() => setAsking(false)}>Keep playing</Button><Button look="secondary" className="!text-danger" onClick={() => { setAsking(false); b.resign(); }}>Yes, resign</Button></div>
          </section>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button look="secondary" disabled={!b.mine || looking || hint?.level === 3} onClick={() => void help()}>{looking ? 'Looking…' : hint ? 'Tell me more' : 'Hint'}</Button>
            <Button look="secondary" disabled={moves.length < (g.side === 'w' ? 1 : 2)} onClick={b.takeBack}>Take back</Button>
            <Button look="secondary" onClick={() => setAsking(true)}>Resign</Button>
          </div>
        ))}
        {hint && !b.end && <p role="status" className="slab p-4 text-sm">{hint.text}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <Button look="secondary" aria-pressed={turned} onClick={() => setTurned(t => !t)}>Turn the board</Button>
          {!b.end && <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-accent" checked={g.coach} onChange={e => b.setCoach(e.target.checked)} />Coach</label>}
        </div>
        <MoveList moves={moves} at={b.end ? replay.at : undefined} />
      </div>
    </div>
  );
}
