import { useMemo, useState } from 'react';
import { LESSONS, LEVELS, lessonById } from '../../academy/curriculum';
import { loadDailyProgress, streakLabel } from '../../utils/dailyPuzzles';
import { Lesson } from '../academy/Lesson';
import { DailyPuzzle, PracticePuzzles } from '../academy/Puzzles';
import { Quiz } from '../academy/Quiz';
import { card } from '../academy/SolveBoard';
import { useProgress, type Progress } from '../academy/useProgress';
import type { Session } from '../adapters/session';
import { Button } from '../design/Button';
import { Notice } from '../design/states';
import { academyPath, pathFor } from '../router';
import { Link } from '../shell/Link';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';

export default function Academy({ session }: { session: Session }) {
  const progress = useProgress(session);
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const lesson = lessonById(params.get('lesson') ?? '');
  const level = params.has('quiz') ? LEVELS.find(l => String(l.n) === params.get('quiz')) : undefined;
  const puzzle = params.get('puzzle');
  const inside = params.has('lesson') || params.has('quiz') || params.has('puzzle');
  if (!inside) return <Overview session={session} progress={progress} />;
  return (
    <div className="mx-auto max-w-6xl space-y-2">
      <p><Link href={pathFor('academy')} className={link}>All of the Academy</Link></p>
      {puzzle === 'daily' ? <DailyPuzzle /> : puzzle === 'practice' ? <PracticePuzzles />
        : progress.where === 'loading' ? <Notice title="Loading your progress…" />
        : lesson ? <Lesson lesson={lesson} progress={progress} />
        : level ? <Quiz level={level} progress={progress} />
        : <Notice title="This lesson was not found" />}
    </div>
  );
}

function Overview({ session, progress }: { session: Session; progress: Progress }) {
  const { state, mastery, where } = progress;
  const next = LESSONS.find(l => !state.lessons[l.id]);
  const done = LESSONS.filter(l => state.lessons[l.id]).length;
  const [daily] = useState(() => loadDailyProgress());
  const [note, setNote] = useState('');
  const claim = async (n: number) => {
    try { const paid = await progress.claim(n); setNote(paid ? `You earned ${paid} coins.` : 'This reward was already collected.'); } catch { setNote('The reward was not collected. Try again.'); }
  };
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section aria-label="Next lesson" className={card}>
          <h2 className="text-sm text-text-secondary">{next ? (done ? 'Your next lesson' : 'Start here') : 'Every lesson is done'}</h2>
          {next && <><p className="mt-1 text-lg font-semibold">{next.title}</p><p className="mt-1 text-sm">{next.summary}</p>
            <p className="mt-3"><Link href={academyPath('lesson', next.id)} className="inline-flex min-h-11 items-center rounded-md bg-accent-strong px-4 text-sm font-semibold text-white hover:bg-accent-hover">{done ? 'Continue' : 'Start'}</Link></p></>}
        </section>
        <section aria-label="Puzzles" className={card}>
          <h2 className="text-sm text-text-secondary">Puzzles</h2>
          <p className="mt-1 text-lg font-semibold">{daily.solved ? "Today's puzzle is solved" : "Today's puzzle is waiting"}</p>
          <p className="mt-1 text-sm">{streakLabel(daily.streak)}</p>
          <p className="mt-3 flex flex-wrap gap-x-4"><Link href={academyPath('puzzle', 'daily')} className={link}>Puzzle of the day</Link><Link href={academyPath('puzzle', 'practice')} className={link}>Practice puzzles</Link></p>
        </section>
      </div>

      <section aria-label="Lessons" className="space-y-3">
        <h2 className="text-lg font-semibold">Lessons</h2>
        <div className="text-sm text-text-secondary" role="status">
          {where === 'loading' ? 'Loading your progress…'
            : where === 'failed' ? <span className="flex flex-wrap items-center gap-3">Your progress could not be loaded. <Button look="secondary" onClick={() => void progress.refresh()}>Try again</Button></span>
            : note || <>{done} of {LESSONS.length} done{where === 'device' && !session.signedIn ? '. Without an account this is kept on this device only.' : ''}</>}
        </div>
        <div className="space-y-2">
          {LEVELS.map((lv, i) => {
            const m = mastery[i];
            return (
              <details key={lv.n} open={next?.level === lv.n} className="rounded-lg border border-border bg-surface">
                <summary className="flex min-h-14 cursor-pointer flex-wrap items-center justify-between gap-x-4 px-4 py-2">
                  <span><span className="block font-semibold">{lv.n}. {lv.title}</span><span className="block text-sm text-text-secondary">{lv.tagline}</span></span>
                  <span className="text-sm text-text-secondary">{m.mastered ? 'Mastered' : `${m.lessonsDone} of ${m.lessonsTotal} lessons`}</span>
                </summary>
                <div className="border-t border-border px-4 pb-3">
                  <ul className="divide-y divide-border">{lv.lessons.map(l => (
                    <li key={l.id}><Link href={academyPath('lesson', l.id)} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"><span className="font-semibold text-accent-text">{l.title}</span>{state.lessons[l.id] ? <span className="shrink-0 text-success">Done</span> : null}</Link></li>
                  ))}</ul>
                  <p className="mt-2 flex flex-wrap items-center gap-x-4 text-sm"><Link href={academyPath('quiz', String(lv.n))} className={link}>Take the quiz</Link>
                    {m.answered > 0 && <span className="text-text-secondary">{m.firstTryRight} of {m.answered} right on the first try</span>}
                    {where === 'account' && m.mastered && !m.claimed && <Button look="secondary" onClick={() => void claim(lv.n)}>Collect the reward</Button>}</p>
                </div>
              </details>
            );
          })}
        </div>
      </section>
    </div>
  );
}
