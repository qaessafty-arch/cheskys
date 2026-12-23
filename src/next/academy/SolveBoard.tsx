import { useRef, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { judgeStep, learnerColor } from '../../academy/practice';
import type { PracticeTask } from '../../academy/types';
import { soundManager } from '../../utils/audio';
import { Board } from '../board/Board';
import { boardColumn, boardPage } from '../board/layout';
import { Button } from '../design/Button';

export const card = 'rounded-lg border border-border bg-surface p-4';

/**
 * A position with one right line. A wrong move is taken back at once, so it can be tried again.
 * `onSolved` gets the player's moves, and whether the answer was looked at.
 */
export function SolveBoard({ task, anyMate = false, heading, children, onSolved }: {
  task: PracticeTask;
  /** Puzzles accept any checkmate, also one the line does not name. */
  anyMate?: boolean;
  heading: ReactNode;
  /** Shown once it is solved. */
  children: ReactNode;
  onSolved: (moves: string[], shown: boolean) => void;
}) {
  const game = useRef(new Chess(task.fen));
  const [view, setView] = useState<{ fen: string; last: { from: string; to: string } | null }>({ fen: task.fen, last: null });
  const [moves, setMoves] = useState<string[]>([]);
  const [note, setNote] = useState<{ wrong: boolean; text: string } | null>(null);
  const [solved, setSolved] = useState(false);
  const [help, setHelp] = useState<'none' | 'hint' | 'answer'>('none');
  const side = learnerColor(task);

  const move = (from: string, to: string, promotion?: string) => {
    const before = new Chess(game.current.fen());
    const verdict = judgeStep(task, game.current, { from, to, promotion }, moves.length * 2);
    let done = verdict.kind === 'solved';
    if (verdict.kind === 'illegal') return;
    if (verdict.kind === 'wrong') {
      const played = before.move({ from, to, promotion });
      if (!anyMate || !before.isCheckmate()) {
        soundManager.playWrong();
        setNote({ wrong: true, text: `${played.san} is not it. Try again.` });
        return;
      }
      game.current = before;
      done = true;
    }
    const mine = [...moves, from + to + (promotion ?? '')];
    const last = game.current.history({ verbose: true }).at(-1);
    setMoves(mine);
    setView({ fen: game.current.fen(), last: last ? { from: last.from, to: last.to } : null });
    if (done) { soundManager.playCorrect(); setSolved(true); setNote(null); onSolved(mine, help === 'answer'); }
    else { soundManager.playMove(); setNote({ wrong: false, text: `Right. The answer was ${verdict.kind === 'progress' ? verdict.reply : ''}. Your move.` }); }
  };

  return (
    <div className={boardPage}>
      <section aria-label="Position" className={boardColumn}>
        <Board fen={view.fen} last={view.last} side={side} canMove={!solved} onMove={move} />
      </section>
      <section aria-label="Task" className={`${card} min-w-0 space-y-3`}>
        {heading}
        <h2 className="text-lg font-semibold">{task.prompt}</h2>
        <div role="status" className="text-sm">
          {solved ? <><p className="font-semibold text-success">Solved</p><p className="mt-1">{task.why}</p></>
            : note ? <p className={note.wrong ? 'text-danger' : ''}>{note.text}</p>
            : <p className="text-text-secondary">You play {side === 'w' ? 'White' : 'Black'}.</p>}
        </div>
        {!solved && help !== 'none' && <p className="text-sm">{task.hint}</p>}
        {!solved && help === 'answer' && task.line.length > 0 && <p className="text-sm">Answer: <span dir="ltr">{task.line.join(' ')}</span></p>}
        {!solved && help === 'none' && <Button look="secondary" onClick={() => setHelp('hint')}>Hint</Button>}
        {!solved && help === 'hint' && task.line.length > 0 && <Button look="secondary" onClick={() => setHelp('answer')}>Show the answer</Button>}
        {solved && children}
      </section>
    </div>
  );
}
