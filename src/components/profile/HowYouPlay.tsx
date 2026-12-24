import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Swords, Target } from 'lucide-react';
import { loadMistakes, recordMistakes } from '../../coach/mistakeLog';
import { MOTIF_LABELS, type MistakeMotif } from '../../coach/mistakes';
import { engine } from '../../engine/client';
import { readGame } from '../../next/analysis/line';
import { averageOf, checkGame, checkedGames, phaseAccuracy, PHASES, type Checked } from '../../next/insights/accuracy';
import { pointsOf, rivalsOf } from '../../next/insights/insights';
import type { MatchLogRecord } from '../../types/chess';
import { Empty, ResultBar, Section } from './ProfileSections';

const LOOK = { depth: 10, timeMs: 150 };
/** Games in one go, the shortest worth a check in half-moves, and how many moves make a phase's number worth comparing. */
const AT_ONCE = 5, SHORTEST = 10, ENOUGH = 15, ROWS = 5;
const PHASE = { opening: 'Opening, first 10 moves', middle: 'Middlegame', end: 'Endgame' };
const PHASE_WORD = { opening: 'opening', middle: 'middlegame', end: 'endgame' };
const NOTHING: Checked = { opening: [0, 0], middle: [0, 0], end: [0, 0] };

const Bar: React.FC<{ name: string; label: string; value: number; of: number }> = ({ name, label, value, of }) => (
  <li>
    <div className="flex items-center justify-between gap-3 text-sm mb-1.5"><span className="font-medium min-w-0">{name}</span><span className="pf-sub pf-num shrink-0">{label}</span></div>
    <div className="pf-progress" aria-hidden><span style={{ width: `${Math.min(100, (value / of) * 100)}%` }} /></div>
  </li>
);

/** How exact the player's moves were, by part of the game, measured by the engine on this device; and what kind of mistake costs most. */
export const AccuracyCard: React.FC<{ uid: string; games: MatchLogRecord[] }> = ({ uid, games }) => {
  const [kept, setKept] = useState<Record<string, Checked>>(() => checkedGames.get(uid));
  const [mistakes, setMistakes] = useState(() => loadMistakes(uid));
  const [run, setRun] = useState<{ n: number; of: number; share: number } | 'failed' | null>(null);
  const stop = useRef(false);
  useEffect(() => { setKept(checkedGames.get(uid)); setMistakes(loadMistakes(uid)); return () => { stop.current = true; }; }, [uid]);

  const done = games.flatMap(g => (kept[g.id] ? [kept[g.id]] : []));
  const next = games.filter(g => !kept[g.id] && g.pgn && g.movesCount >= SHORTEST && g.mode !== 'pass_and_play').slice(0, AT_ONCE);
  const average = averageOf(done.flatMap(c => PHASES.map(p => c[p])));
  const phases = PHASES.map(p => ({ p, ...phaseAccuracy(done, p) })).filter(x => x.accuracy !== null);
  const sure = phases.filter(x => x.moves >= ENOUGH).sort((a, b) => b.accuracy! - a.accuracy!);
  const habits = useMemo(() => {
    const n = new Map<MistakeMotif, number>();
    for (const m of mistakes) n.set(m.motif, (n.get(m.motif) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, ROWS);
  }, [mistakes]);

  const check = async () => {
    stop.current = false;
    try {
      for (const [i, g] of next.entries()) {
        setRun({ n: i + 1, of: next.length, share: 0 });
        const line = readGame(g.pgn);
        const result = line
          ? await checkGame(line.start, line.san, g.playerColor, fen => engine.search({ fen }, LOOK), () => stop.current, share => { if (!stop.current) setRun({ n: i + 1, of: next.length, share }); })
          : { checked: NOTHING, mistakes: [] };
        // Half a game would give a false number.
        if (stop.current) break;
        setMistakes(recordMistakes(uid, result.mistakes, g.opponentName));
        setKept(checkedGames.add(uid, g.id, result.checked));
      }
      setRun(null);
    } catch { setRun('failed'); }
  };

  return (
    <>
      <Section icon={<Sparkles className="w-5 h-5" aria-hidden />} title="Accuracy">
        <div data-testid="accuracy">
          {average === null ? <p className="pf-sub mt-0">The engine can go through your finished games and measure how exact your moves were.</p> : (
            <>
              <p className="mt-0 mb-4 flex flex-wrap items-baseline gap-x-3"><span className="text-3xl font-semibold pf-num" style={{ color: 'var(--ds-text)' }}>{average}%</span><span className="pf-sub">over {done.length === 1 ? '1 checked game' : `${done.length} checked games`}</span></p>
              <ul className="list-none p-0 m-0 space-y-3">{phases.map(x => <Bar key={x.p} name={PHASE[x.p]} label={`${x.accuracy}%`} value={x.accuracy!} of={100} />)}</ul>
              {sure.length > 1 && sure[0].accuracy !== sure.at(-1)!.accuracy && <p className="text-sm mt-4 mb-0">You are most exact in the {PHASE_WORD[sure[0].p]}. The {PHASE_WORD[sure.at(-1)!.p]} costs you most.</p>}
            </>
          )}
          <div className="mt-4">
            {run !== null && run !== 'failed' ? (
              <div className="space-y-3">
                <p role="status" className="m-0 text-sm">Checking game {run.n} of {run.of}…</p>
                <div className="pf-progress" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(((run.n - 1 + run.share) / run.of) * 100)}><span style={{ width: `${((run.n - 1 + run.share) / run.of) * 100}%` }} /></div>
                <button type="button" className="pf-btn" onClick={() => { stop.current = true; }}>Stop</button>
              </div>
            ) : (
              <>
                {run === 'failed' && <p role="alert" className="text-sm">The check stopped. Try again.</p>}
                {next.length ? (
                  <><button type="button" className={`pf-btn ${average === null ? 'pf-btn--primary' : ''}`} onClick={() => void check()}>Check {next.length === 1 ? '1 game' : `${next.length} ${average === null ? '' : 'more '}games`}</button><p className="pf-sub text-sm mt-2 mb-0">Up to 15 seconds a game, on this device.</p></>
                ) : <p className="pf-sub text-sm m-0">{average === null ? `Games shorter than ${SHORTEST / 2} moves are not checked.` : 'Every game long enough is checked.'}</p>}
              </>
            )}
          </div>
        </div>
      </Section>
      <Section icon={<Target className="w-5 h-5" aria-hidden />} title="What costs you games">
        {habits.length ? <ul className="list-none p-0 m-0 space-y-3">{habits.map(([m, n]) => <Bar key={m} name={MOTIF_LABELS[m]} label={`${n} ${n === 1 ? 'time' : 'times'}`} value={n} of={habits[0][1]} />)}</ul>
          : <Empty title="No mistakes noted yet" text="Costly moves are counted here by kind when your games are checked or the coach reviews them." />}
      </Section>
    </>
  );
};

/** The player's score against each opponent, by the name the history knows them by. */
export const RivalsCard: React.FC<{ games: MatchLogRecord[] }> = ({ games }) => {
  const [all, setAll] = useState(false);
  const rivals = useMemo(() => rivalsOf(games), [games]);
  return (
    <Section icon={<Swords className="w-5 h-5" aria-hidden />} title="Opponents">
      {rivals.length ? (
        <>
          <ul className="list-none p-0 m-0 grid gap-x-8 gap-y-4 md:grid-cols-2">
            {rivals.slice(0, all ? undefined : ROWS + 1).map(r => (
              <li key={r.name} className="min-w-0">
                <div className="flex items-center justify-between gap-3 mb-1.5 text-sm"><bdi className="font-medium truncate">{r.name}</bdi><span className="pf-sub pf-num shrink-0">{pointsOf(r.score)}% of the points</span></div>
                <ResultBar record={{ games: r.score.games, wins: r.score.won, draws: r.score.drawn, losses: r.score.lost, winRate: null }} label={`Against ${r.name}`} />
              </li>
            ))}
          </ul>
          {rivals.length > ROWS + 1 && !all && <button type="button" className="pf-btn mt-4" onClick={() => setAll(true)}>Show all {rivals.length} opponents</button>}
        </>
      ) : <Empty title="No opponents yet" text="Your score against each player and bot is shown here." />}
    </Section>
  );
};
