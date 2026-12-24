import { useEffect, useState } from 'react';
import { getDailyPuzzleForDate, fetchLiveDailyPuzzle, loadDailyProgress, streakLabel } from '../../utils/dailyPuzzles';
import { MiniBoard } from '../board/MiniBoard';

/** Today's puzzle: its position, whether it is solved, and the streak. Loaded on its own: it brings every puzzle with it. */
export default function Today() {
  const [daily] = useState(() => loadDailyProgress());
  const [puzzle, setPuzzle] = useState(() => getDailyPuzzleForDate());
  useEffect(() => { let here = true; void fetchLiveDailyPuzzle().then(p => { if (here) setPuzzle(p); }, () => { /* the one on this device stays */ }); return () => { here = false; }; }, []);
  const side = puzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  return (
    <span className="grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-5 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <MiniBoard fen={puzzle.fen} side={side} />
      <span className="space-y-1">
        <span className="block font-semibold">{daily.solved ? "Today's puzzle is solved." : "Today's puzzle is waiting."}</span>
        <span className="block text-sm text-text-secondary">{side === 'w' ? 'White' : 'Black'} to move, rated {puzzle.rating}</span>
        <span className="block text-sm text-reward">{streakLabel(daily.streak)}</span>
      </span>
    </span>
  );
}
