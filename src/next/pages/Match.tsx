import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useOnlineHistory } from '../../hooks/useOnlineHistory';
import type { PieceColor } from '../../types/chess';
import { usePlayer } from '../adapters/player';
import { readGame, toParams } from '../analysis/line';
import { useMoveSounds } from '../board/sounds';
import { Stage } from '../board/Stage';
import { gameBoard, gamePage, gameStage } from '../board/layout';
import { MoveList } from '../board/MoveList';
import { ReplayBar, useReplay } from '../board/Replay';
import { Reaction, ReactionKeys, useReactions } from '../match/Reactions';
import { useBoardView } from '../arena/settings';
import { Button } from '../design/Button';
import { Notice } from '../design/states';
import { Chat } from '../match/Chat';
import { clockAt, gameOf, isLive, outcome, turnOf, type MatchState } from '../match/matchState';
import { lastGame } from '../match/lastGame';
import { useMatch } from '../match/useMatch';
import { pathFor } from '../router';
import { Link } from '../shell/Link';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const RESULT = { won: 'You won', lost: 'You lost', draw: 'Draw', white: 'White won', black: 'Black won', cancelled: 'Game cancelled' };

export function Match(props: { matchId: string; watching: boolean; ready: boolean }) {
  if (!props.matchId) return <GameMissing />;
  // Who you are decides your seat, so the game opens once the sign-in is known.
  if (!props.ready) return <Notice title="Opening the game…" />;
  return <Game {...props} />;
}

function GameMissing() {
  return (
    <Notice title="This game was not found">
      <p>It may have been closed, or the address is incomplete.</p>
      <p><Link href={pathFor('play')} className={link}>Go to Play</Link></p>
    </Notice>
  );
}

function Game({ matchId, watching }: { matchId: string; watching: boolean }) {
  const player = usePlayer();
  const { user, refreshStats } = useAuth();
  const m = useMatch(matchId, player.uid, watching);
  const { state, seat } = m;
  const [turned, setTurned] = useState(false);
  const [asking, setAsking] = useState(false);
  const moves = state.moves.length;

  const over = !!state.record && !!outcome(state.record, seat);
  const review = useMemo(() => (over ? readGame(state.pgn) : null), [over, state.pgn]);
  const replay = useReplay(review);
  const reactions = useReactions(matchId, [state.record?.whitePlayer?.uid, state.record?.blackPlayer?.uid], player.uid);
  useMoveSounds(replay.shown?.fen ?? state.fen, over && review ? replay.moves : state.moves, !!state.record);

  const saved = useMemo(() => (m.rating ? { white: m.rating.white.ratingDelta, black: m.rating.black.ratingDelta } : null), [m.rating]);
  useOnlineHistory(matchId, state.record, seat, saved, user?.uid);
  // The profile shows the new rating without a reload.
  useEffect(() => { if (saved) void refreshStats(); }, [saved]);

  const deep = useBoardView().mode === '3d';
  const playing = !!seat && isLive(state.record);
  useEffect(() => { if (playing) lastGame.set(matchId); }, [playing, matchId]);

  const r = state.record;
  if (!r) return m.missing ? <GameMissing /> : <Notice title="Opening the game…" />;
  if (r.status === 'waiting') {
    return (
      <Notice title="Waiting for an opponent">
        <p>The game starts when someone joins with the code <strong dir="ltr">{r.code ?? r.id}</strong>.</p>
        <p><Link href={pathFor('play')} className={link}>Back to Play</Link></p>
      </Notice>
    );
  }

  const live = isLive(r);
  const result = outcome(r, seat);
  const bottom: PieceColor = (seat ?? 'w') === 'w' ? (turned ? 'b' : 'w') : (turned ? 'w' : 'b');
  const top: PieceColor = bottom === 'w' ? 'b' : 'w';
  const offer = r.drawOfferFrom && live ? (r.drawOfferFrom === player.uid ? 'mine' : 'theirs') : null;
  const rematch = r.rematchOfferFrom ? (r.rematchOfferFrom === player.uid ? 'mine' : 'theirs') : null;
  const change = seat && m.rating ? (seat === 'w' ? m.rating.white : m.rating.black) : null;
  const claim = !!seat && live && gameOf(state.pgn, state.fen).isThreefoldRepetition();
  const lastSan = state.moves[moves - 1];

  const row = (side: PieceColor) => {
    const p = side === 'w' ? r.whitePlayer : r.blackPlayer;
    return (
      <div className="flex min-h-11 items-center justify-between gap-3 py-1.5 short:flex-col short:items-start short:justify-start short:gap-1 short:py-0">
        <p className="min-w-0 max-w-full text-base">
          <span className="block truncate font-semibold">{p?.displayName ?? (side === 'w' ? 'White' : 'Black')} <span className="font-normal text-text-secondary">{p?.elo ?? ''}</span></span>
          {live && seat && side !== seat && !m.opponentHere && <span role="status" className="block text-xs text-warning">Lost connection, waiting for them</span>}
        </p>
        {p && <Reaction emoji={reactions[p.uid]} />}
        {r.timeControl?.initialSeconds ? <Clock state={state} side={side} /> : null}
      </div>
    );
  };

  return (
    <div className={gamePage(deep)}>
      <section aria-label="Game" className={gameBoard(deep)}>
        <div className="short:col-start-2 short:row-start-1">{row(top)}</div>
        <div className="short:col-start-1 short:row-span-3 short:row-start-1">
          <Stage className={gameStage(deep)}
            fen={replay.shown?.fen ?? state.fen} last={replay.shown ? replay.shown.last : state.last} side={bottom} canMove={m.myTurn && bottom === seat} plan={!!seat && live && bottom === seat} onMove={m.move} />
        </div>
        <div className="short:col-start-2 short:row-start-3">{row(bottom)}</div>
      </section>

      <div className="min-w-0 space-y-3">
        <p aria-live="polite" className="sr-only">{lastSan ? `${moves % 2 ? 'White' : 'Black'} played ${lastSan}` : ''}</p>
        {live && <p data-testid="turn" className="display text-xl">{!seat ? `${turnOf(state.fen) === 'w' ? 'White' : 'Black'} to move` : turnOf(state.fen) === seat ? 'Your move' : 'Your opponent is thinking'}</p>}
        {m.notice && <p role="status" className="text-sm text-warning">{m.notice}</p>}

        {result && (
          <section aria-label="Result" className="space-y-3 slab p-5">
            <div role="status"><h2 className="display text-2xl">{RESULT[result]}</h2></div>
            {r.reason && <p className="text-sm text-text-secondary">{r.reason}</p>}
            {change && <p className="text-sm">Rating {change.newRating} ({change.ratingDelta >= 0 ? '+' : ''}{change.ratingDelta})</p>}
            {r.status === 'awaiting_fate' ? <Fate won={result === 'won'} deadline={Number((r as any).fateDeadline) || 0} send={m.send} /> : seat && result !== 'cancelled' && (
              <div className="flex flex-wrap gap-3">
                {rematch === 'theirs' ? <><Button onClick={() => m.send('accept_rematch')}>Accept rematch</Button><Button look="secondary" onClick={() => m.send('decline_rematch')}>Decline</Button></>
                  : <Button disabled={rematch === 'mine'} onClick={() => m.send('offer_rematch')}>{rematch === 'mine' ? 'Rematch offered' : 'Rematch'}</Button>}
              </div>
            )}
            {replay.total > 0 && <ReplayBar replay={replay} />}
            <p className="flex flex-wrap gap-x-4"><Link href={pathFor(seat ? 'play' : 'watch')} className={link}>{seat ? 'Back to Play' : 'Back to Watch'}</Link>
              {review?.uci.length ? <Link href={`${pathFor('analysis')}?${toParams(review, bottom)}`} className={link}>Analyse this game</Link> : null}</p>
          </section>
        )}

        {seat && live && (asking ? (
          <section role="alertdialog" aria-label="Resign this game?" className="space-y-3 rounded-lg border border-danger bg-surface p-4">
            <p className="text-sm font-semibold">Resign this game? Your opponent wins.</p>
            <div className="flex flex-wrap gap-3">
              <Button autoFocus look="secondary" onClick={() => setAsking(false)}>Keep playing</Button>
              <Button look="secondary" className="!text-danger" onClick={() => { setAsking(false); m.send('resign'); }}>Yes, resign</Button>
            </div>
          </section>
        ) : (
          <div className="flex flex-wrap gap-2">
            {offer === 'theirs' ? <><p role="status" className="w-full text-sm">Your opponent offers a draw.</p>
              <Button onClick={() => m.send('accept_draw')}>Accept draw</Button><Button look="secondary" onClick={() => m.send('decline_draw')}>Decline</Button></>
              : claim ? <Button look="secondary" onClick={() => m.send('claim_draw')}>Claim draw</Button>
              : <Button look="secondary" disabled={offer === 'mine' || moves === 0} onClick={() => m.send('offer_draw')}>{offer === 'mine' ? 'Draw offered' : 'Offer draw'}</Button>}
            <Button look="secondary" onClick={() => setAsking(true)}>Resign</Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-4">
          <Button look="secondary" aria-pressed={turned} onClick={() => setTurned(t => !t)}>Turn the board</Button>
          {!result && <Link href={pathFor(seat ? 'play' : 'watch')} className={link}>{seat ? 'Back to Play' : 'Back to Watch'}</Link>}
        </div>

        {seat && <ReactionKeys matchId={matchId} uid={player.uid} name={player.displayName} />}
        <MoveList moves={state.moves} at={result ? replay.at : undefined} />
        {seat && <Chat matchId={matchId} uid={player.uid} name={player.displayName} />}
      </div>
    </div>
  );
}

function Clock({ state, side }: { state: MatchState; side: PieceColor }) {
  const [now, setNow] = useState(() => Date.now());
  const running = isLive(state.record) && turnOf(state.fen) === side;
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [running, state.clock.at]);
  const left = clockAt(state, side, now);
  const whole = Math.ceil(left);
  const text = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  return (
    <span role="timer" aria-label={`${side === 'w' ? 'White' : 'Black'} clock ${text}`} dir="ltr"
      className={`display min-w-24 rounded-md px-3 py-1.5 text-center text-2xl tabular-nums lg:text-3xl ${running ? (left < 20 ? 'bg-danger text-background' : 'bg-text-primary text-background') : 'bg-surface text-text-secondary'}`}>{text}</span>
  );
}

/** After checkmate the winner decides how many rating points the loser gives up. */
function Fate({ won, deadline, send }: { won: boolean; deadline: number; send: (event: string, extra?: object) => void }) {
  const [left, setLeft] = useState<number | null>(null);
  const sent = useRef(false);
  const choose = (choice: 'execute' | 'spare') => {
    if (sent.current) return;
    sent.current = true;
    send('resolve_fate', { choice });
  };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && won) chooseRef.current('execute');
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [deadline, won]);
  if (!won) return <p className="text-sm text-text-secondary">The winner is choosing Execute or Spare.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-text-secondary">Execute takes the full rating points. Spare takes fewer and earns respect.{left !== null && ` ${left}s left, then Execute.`}</p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => choose('spare')}>Spare</Button>
        <Button look="secondary" onClick={() => choose('execute')}>Execute</Button>
      </div>
    </div>
  );
}
