import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { LESSONS } from '../../academy/curriculum';
import type { Lesson as LessonData } from '../../academy/types';
import { Board } from '../board/Board';
import { boardColumn, boardPage } from '../board/layout';
import { Button } from '../design/Button';
import { Link } from '../shell/Link';
import { academyPath } from '../router';
import { SolveBoard, card } from './SolveBoard';
import type { Progress } from './useProgress';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const coins = (n: number) => (n ? ` You earned ${n} coins.` : '');

export function Lesson({ lesson, progress }: { lesson: LessonData; progress: Progress }) {
  // -1 is the explanation; then one step for each practice task.
  const [at, setAt] = useState(-1);
  const [moves, setMoves] = useState<Record<string, string[]>>({});
  const [end, setEnd] = useState<'saving' | 'failed' | { paid: number } | null>(null);
  const task = lesson.practice[at];
  const next = LESSONS[LESSONS.findIndex(l => l.id === lesson.id) + 1];
  const finish = async () => {
    setEnd('saving');
    try { setEnd({ paid: await progress.finishLesson(lesson.id, moves) }); } catch { setEnd('failed'); }
  };

  if (end && typeof end === 'object') {
    return (
      <section aria-label="Lesson finished" className={`${card} mx-auto max-w-xl space-y-3`}>
        <h2 role="status" className="display text-2xl">Lesson finished.{coins(end.paid)}</h2>
        <p>{lesson.checkpoint}</p>
        <h3 className="text-sm font-semibold">Common mistakes</h3>
        <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">{lesson.mistakes.map(m => <li key={m}>{m}</li>)}</ul>
        <p className="flex flex-wrap gap-x-4">
          {next && <Link href={academyPath('lesson', next.id)} className={link}>Next: {next.title}</Link>}
          <Link href={academyPath('quiz', String(lesson.level))} className={link}>Take the quiz</Link>
        </p>
      </section>
    );
  }
  if (!task) return <Learn lesson={lesson} onPractice={() => setAt(0)} />;
  return (
    <SolveBoard key={task.id} task={task} onSolved={m => setMoves(all => ({ ...all, [task.id]: m }))}
      heading={<p className="text-sm text-text-secondary">{lesson.title}, task {at + 1} of {lesson.practice.length}</p>}>
      {at + 1 < lesson.practice.length ? <Button onClick={() => setAt(at + 1)}>Next task</Button>
        : <Button disabled={end === 'saving'} onClick={() => void finish()}>{end === 'saving' ? 'Saving…' : 'Finish the lesson'}</Button>}
      {end === 'failed' && <p role="alert" className="text-sm text-danger">This was not saved. Check your connection and try again.</p>}
    </SolveBoard>
  );
}

function Learn({ lesson, onPractice }: { lesson: LessonData; onPractice: () => void }) {
  const [step, setStep] = useState(0);
  const { demo } = lesson;
  const shown = useMemo(() => {
    const g = new Chess(demo.fen);
    let last: { from: string; to: string } | null = null;
    for (const s of demo.steps.slice(0, step)) { const m = g.move(s.san); last = { from: m.from, to: m.to }; }
    return { fen: g.fen(), last };
  }, [demo, step]);
  const words = step ? demo.steps[step - 1].say : demo.intro;
  return (
    <div className={boardPage}>
      <section aria-label="Example" className={boardColumn}>
        <Board fen={shown.fen} last={shown.last} side="w" canMove={false} marks={step ? demo.steps[step - 1].mark : demo.mark} />
      </section>
      <div className="min-w-0 space-y-4">
        <section aria-label="Steps" className={`${card} space-y-4`}>
        <p role="status" className="min-h-18 text-lg">{words}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button look="secondary" disabled={!step} onClick={() => setStep(step - 1)}>Back</Button>
          <Button look="secondary" disabled={step === demo.steps.length} onClick={() => setStep(step + 1)}>Next move</Button>
        </div>
        </section>
      <section aria-label="Lesson" className={`${card} min-w-0 space-y-3`}>
        <h2 className="display text-2xl">{lesson.title}</h2>
        {lesson.explain.map(p => <p key={p}>{p}</p>)}
        <Button onClick={onPractice}>Practise</Button>
      </section>
      </div>
    </div>
  );
}
