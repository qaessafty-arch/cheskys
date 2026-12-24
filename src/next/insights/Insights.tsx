import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { recordMistakes, loadMistakes } from '../../coach/mistakeLog';
import { MOTIF_LABELS, type MistakeMotif } from '../../coach/mistakes';
import { engine } from '../../engine/client';
import type { MatchLogRecord } from '../../types/chess';
import { readGame } from '../analysis/line';
import { Button } from '../design/Button';
import { pathFor } from '../router';
import { Link } from '../shell/Link';
import { averageOf, checkGame, checkedGames, gameAccuracy, phaseAccuracy, PHASES, type Checked } from './accuracy';
import { ofKind, openingsOf, pointsOf, ratingsOf, rivalsOf, scoreOf, type Kind, type Named, type Score } from './insights';
import { RatingChart } from './RatingChart';

const LOOK = { depth: 10, timeMs: 150 };
const AT_ONCE = 5, ROWS = 6, SHORTEST = 10;
/** Below this many moves a phase says little. */
const ENOUGH = 15;
const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const PART = [['won', 'Won', 'bg-data-won'], ['drawn', 'Drawn', 'bg-text-secondary'], ['lost', 'Lost', 'bg-data-lost']] as const;
const PHASE = { opening: 'Opening, first 10 moves', middle: 'Middlegame', end: 'Endgame' };

const Block = ({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) =>
  <section aria-label={title} className={`slab min-w-0 p-5 lg:p-6 ${className}`}><h3 className="display text-xl">{title}</h3>{children}</section>;

const inWords = (s: Score) => `${s.won} won, ${s.drawn} drawn, ${s.lost} lost`;
/** Won, drawn and lost as parts of one bar. The numbers stand beside it, so no colour has to be told apart. */
function ScoreBar({ s, className = 'h-3' }: { s: Score; className?: string }) {
  return <div aria-hidden title={inWords(s)} className={`flex gap-0.5 ${className}`}>{PART.map(([k, , fill]) => s[k] > 0 && <span key={k} className={`${fill} first:rounded-s-md last:rounded-e-md`} style={{ flexGrow: s[k] }} />)}</div>;
}
function Rows({ rows, unit }: { rows: Named[]; unit: string }) {
  const [all, setAll] = useState(false);
  return <>
    <ul className="mt-3 space-y-4">{rows.slice(0, all ? undefined : ROWS).map(r => (
      <li key={r.name} className="space-y-1.5 text-sm">
        <p className="flex items-baseline gap-3"><span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span><span className="shrink-0 tabular-nums">{pointsOf(r.score)}%</span></p>
        <ScoreBar s={r.score} className="h-2" />
        <p className="text-text-secondary">{inWords(r.score)}</p>
      </li>))}</ul>
    {rows.length > ROWS && !all && <Button look="secondary" className="mt-4" onClick={() => setAll(true)}>Show all {rows.length} {unit}</Button>}
  </>;
}
/** One measure, one colour, its number at the end. */
function Bars({ rows, of }: { rows: { name: string; value: number; label: string }[]; of: number }) {
  return <ul className="mt-3 space-y-3">{rows.map(r => (
    <li key={r.name} className="text-sm"><p className="flex justify-between gap-3"><span className="min-w-0">{r.name}</span><span className="shrink-0 font-semibold tabular-nums">{r.label}</span></p>
      <div aria-hidden className="mt-1.5 h-2 rounded-e-md bg-surface-raised"><div className="h-full rounded-e-md bg-accent" style={{ width: `${Math.min(100, (r.value / of) * 100)}%` }} /></div></li>
  ))}</ul>;
}

/** What the player's own games say about them. */
export function Insights({ uid, games, rating }: { uid: string; games: MatchLogRecord[]; rating: number }) {
  const [kind, setKind] = useState<Kind>('all');
  const ratings = useMemo(() => ratingsOf(games, rating), [games, rating]);
  const shown = useMemo(() => ofKind(games, kind), [games, kind]);
  const openings = useMemo(() => openingsOf(shown), [shown]);
  const rivals = useMemo(() => rivalsOf(shown), [shown]);
  const total = scoreOf(shown);
  return (
    <div className="space-y-4">
      <h2 className="display text-2xl">How you play</h2>
      <Block title="Rating">
        {ratings.length > 2 ? <div className="mt-4"><RatingChart points={ratings} /></div>
          : <p className="mt-2 text-sm text-text-secondary">The graph starts after two rated games. <Link href={pathFor('play')} className={link}>Find a match</Link></p>}
      </Block>
      <fieldset><legend className="sr-only">Games to count</legend>
        <div className="flex flex-wrap gap-2">{([['all', 'All games'], ['online', 'Online'], ['bots', 'Against bots']] as const).map(([v, t]) => (
          <label key={v} className="flex min-h-11 cursor-pointer items-center rounded-md bg-surface-raised px-4 text-sm font-semibold hover:bg-border has-checked:bg-accent-strong has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-accent-text">
            <input type="radio" name="games-kind" className="sr-only" checked={kind === v} onChange={() => setKind(v)} />{t}</label>))}</div>
      </fieldset>
      {!total.games ? <p role="status" className="text-sm text-text-secondary">No games of this kind yet.</p> : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-4">
          <Block title="Results">
            <ul className="mt-3 flex flex-wrap gap-x-5 text-sm">{PART.map(([k, name, fill]) => <li key={k} className="flex items-center gap-2"><span aria-hidden className={`size-3 rounded-md ${fill}`} />{name}</li>)}</ul>
            <ul className="mt-3 space-y-4 text-sm">{([['All', total], ['As White', scoreOf(shown.filter(g => g.playerColor === 'w'))], ['As Black', scoreOf(shown.filter(g => g.playerColor === 'b'))]] as const).map(([name, s]) => (
              <li key={name} className="space-y-1.5"><p className="flex justify-between gap-3"><span className="font-semibold">{name}</span><span className="text-text-secondary">{s.games ? inWords(s) : 'No games'}</span></p>{s.games > 0 && <ScoreBar s={s} />}</li>))}</ul>
          </Block>
          <Block title="Openings"><p className="mt-1 text-sm text-text-secondary">Points taken in each. A draw is half a point.</p>
            {openings.length ? <Rows rows={openings} unit="openings" /> : <p className="mt-2 text-sm">None recognised yet.</p>}</Block>
          </div>
          <div className="min-w-0 space-y-4">
          <Accuracy uid={uid} games={shown} />
          <Block title="Opponents"><p className="mt-1 text-sm text-text-secondary">Your score against each, by the name they played under.</p><Rows rows={rivals} unit="opponents" /></Block>
          </div>
        </div>
      )}
    </div>
  );
}

function Accuracy({ uid, games }: { uid: string; games: MatchLogRecord[] }) {
  const [kept, setKept] = useState<Record<string, Checked>>(() => checkedGames.get(uid));
  const [mistakes, setMistakes] = useState(() => loadMistakes(uid));
  const [run, setRun] = useState<{ n: number; of: number; share: number } | 'failed' | null>(null);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  const done = games.flatMap(g => (kept[g.id] ? [kept[g.id]] : []));
  const next = games.filter(g => !kept[g.id] && g.pgn && g.movesCount >= SHORTEST).slice(0, AT_ONCE);
  const average = averageOf(done.flatMap(c => PHASES.map(p => c[p])));
  const phases = PHASES.map(p => ({ p, ...phaseAccuracy(done, p) })).filter(x => x.accuracy !== null);
  const sure = phases.filter(x => x.moves >= ENOUGH).sort((a, b) => b.accuracy! - a.accuracy!);
  const habits = useMemo(() => {
    const n = new Map<MistakeMotif, number>();
    for (const m of mistakes) n.set(m.motif, (n.get(m.motif) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [mistakes]);

  const check = async () => {
    stop.current = false;
    try {
      for (const [i, g] of next.entries()) {
        setRun({ n: i + 1, of: next.length, share: 0 });
        const line = readGame(g.pgn);
        const { checked, mistakes: found } = line
          ? await checkGame(line.start, line.san, g.playerColor, fen => engine.search({ fen }, LOOK), () => stop.current, share => { if (!stop.current) setRun({ n: i + 1, of: next.length, share }); })
          : { checked: { opening: [0, 0], middle: [0, 0], end: [0, 0] } as Checked, mistakes: [] };
        // Half a game would give a false number.
        if (stop.current) break;
        setMistakes(recordMistakes(uid, found, g.opponentName));
        setKept(checkedGames.add(uid, g.id, checked));
      }
      setRun(null);
    } catch { setRun('failed'); }
  };
  const busy = run !== null && run !== 'failed';
  return (
    <Block title="Accuracy">
      {average === null ? <p className="mt-2 text-sm">The engine can go through your finished games and measure how exact your moves were.</p> : <>
        <p className="mt-2 flex items-baseline gap-3"><span className="display text-4xl tabular-nums">{average}%</span><span className="text-sm text-text-secondary">over {done.length === 1 ? '1 checked game' : `${done.length} checked games`}</span></p>
        <Bars of={100} rows={phases.map(x => ({ name: PHASE[x.p], value: x.accuracy!, label: `${x.accuracy}%` }))} />
        {sure.length > 1 && sure[0].accuracy !== sure.at(-1)!.accuracy && <p className="mt-4 text-sm">You are most exact in the {{ opening: 'opening', middle: 'middlegame', end: 'endgame' }[sure[0].p]}. The {{ opening: 'opening', middle: 'middlegame', end: 'endgame' }[sure.at(-1)!.p]} costs you most.</p>}
      </>}
      <div className="mt-4 text-sm">
        {busy ? <div className="space-y-3"><p role="status">Checking game {run.n} of {run.of}…</p><progress aria-label="Progress" className="h-2 w-full accent-accent" max={run.of} value={run.n - 1 + run.share} /><Button look="secondary" onClick={() => { stop.current = true; }}>Stop</Button></div>
          : <>{run === 'failed' && <p role="alert" className="mb-3">The check stopped. Try again.</p>}
            {next.length ? <><Button look={average === null ? 'primary' : 'secondary'} onClick={() => void check()}>Check {next.length === 1 ? '1 game' : `${next.length} ${average === null ? '' : 'more '}games`}</Button><p className="mt-2 text-text-secondary">Up to 15 seconds a game.</p></>
              : <p className="text-text-secondary">{average === null ? `Games shorter than ${SHORTEST / 2} moves are not checked.` : 'Every game long enough is checked.'}</p>}</>}
      </div>
      {habits.length > 0 && <div className="mt-6 border-t border-border pt-5">
        <h4 className="font-semibold">What costs you games</h4>
        <p className="mt-1 text-sm text-text-secondary">Costly moves the coach has seen, by kind.</p>
        <Bars of={habits[0][1]} rows={habits.map(([m, n]) => ({ name: MOTIF_LABELS[m], value: n, label: String(n) }))} />
        <Link href={pathFor('academy')} className={`${link} mt-2`}>Practise in the Academy</Link>
      </div>}
    </Block>
  );
}
