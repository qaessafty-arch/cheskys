import { useEffect, useMemo, useState } from 'react';
import type { PracticeTask } from '../../academy/types';
import type { Puzzle } from '../../types/chess';
import { fetchLiveDailyPuzzle, getTodayDateKey, loadDailyProgress, saveDailyProgress, streakLabel, type DailyPuzzleData } from '../../utils/dailyPuzzles';
import { PRACTICE_CATEGORIES, getPuzzlesByCategory, type TacticalTheme } from '../../utils/puzzleDatabase';
import { Button } from '../design/Button';
import { Notice } from '../design/states';
import { academyPath } from '../router';
import { Link } from '../shell/Link';
import { SolveBoard } from './SolveBoard';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';

const asTask = (p: Puzzle, hint: string, why: string): PracticeTask => ({ id: p.id, prompt: p.description, fen: p.fen, goal: 'exact', line: p.solutionMoves, hint, why });

/** One puzzle a day, the same as in the current app; days solved are kept on this device. */
export function DailyPuzzle() {
  const [puzzle, setPuzzle] = useState<DailyPuzzleData | null>(null);
  const [day] = useState(getTodayDateKey);
  const [progress, setProgress] = useState(() => loadDailyProgress(day));
  useEffect(() => { let here = true; void fetchLiveDailyPuzzle(day).then(p => { if (here) setPuzzle(p); }); return () => { here = false; }; }, [day]);
  if (!puzzle) return <Notice title="Opening today's puzzle…" />;
  return (
    <SolveBoard task={asTask(puzzle, puzzle.tacticalTidbit, puzzle.solutionExplanation ?? '')} anyMate
      onSolved={(_, shown) => { if (!shown) setProgress(saveDailyProgress(day, true)); }}
      heading={<p className="text-sm text-text-secondary">Puzzle of the day, rated {puzzle.rating}{progress.solved ? ', solved today' : ''}</p>}>
      <p className="text-sm">{progress.solved ? streakLabel(progress.streak) : 'It counts for your streak when you solve it without the answer.'}</p>
      <p className="flex flex-wrap gap-x-4">
        <Link href={academyPath('puzzle', 'practice')} className={link}>More puzzles</Link>
        {puzzle.sourceUrl && <a href={puzzle.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>From Lichess</a>}
      </p>
    </SolveBoard>
  );
}

const shuffled = <T,>(list: T[]) => list.map(v => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);

export function PracticePuzzles() {
  const [theme, setTheme] = useState<TacticalTheme | 'All'>('All');
  const [at, setAt] = useState(0);
  const [solved, setSolved] = useState(0);
  // Every puzzle of the theme once, before any comes back.
  const puzzles = useMemo(() => shuffled(getPuzzlesByCategory(theme)), [theme]);
  const puzzle = puzzles[at % puzzles.length];
  return (
    <SolveBoard key={`${theme} ${at}`} task={asTask(puzzle, 'Look at every check and capture first.', `The line: ${puzzle.solutionMoves.join(' ')}`)} anyMate
      onSolved={(_, shown) => { if (!shown) setSolved(n => n + 1); }}
      heading={
        <div className="space-y-3">
          <label className="block space-y-1 text-sm"><span>Kind of puzzle</span>
            <select value={theme} onChange={e => { setTheme(e.target.value as TacticalTheme); setAt(0); }} className="min-h-11 w-full rounded-md border border-border-strong bg-background px-3 text-base text-text-primary">
              <option value="All">All kinds</option>
              {PRACTICE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <p className="flex items-center justify-between text-sm text-text-secondary"><span>Rated {puzzle.rating}. Solved now: {solved}</span>
            <Button look="secondary" onClick={() => setAt(at + 1)}>Skip</Button></p>
        </div>
      }>
      <Button onClick={() => setAt(at + 1)}>Next puzzle</Button>
    </SolveBoard>
  );
}
