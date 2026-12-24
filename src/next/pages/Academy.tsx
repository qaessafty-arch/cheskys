import { useMemo, useState } from 'react';
import { LESSONS, LEVELS, lessonById } from '../../academy/curriculum';
import { Lesson } from '../academy/Lesson';
import { DailyPuzzle, PracticePuzzles } from '../academy/Puzzles';
import { Quiz } from '../academy/Quiz';
import Today from '../academy/Today';
import { MiniBoard } from '../board/MiniBoard';
import { useProgress, type Progress } from '../academy/useProgress';
import type { Session } from '../adapters/session';
import { BIG, Button } from '../design/Button';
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
  const [note, setNote] = useState('');
  const claim = async (n: number) => {
    try { const paid = await progress.claim(n); setNote(paid ? `You earned ${paid} coins.` : 'This reward was already collected.'); } catch { setNote('The reward was not collected. Try again.'); }
  };
  return (
    <div className="mx-auto max-w-7xl space-y-10">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-5">
        <section aria-label="Next lesson" className="slab grid items-center gap-6 p-6 sm:grid-cols-[minmax(0,1fr)_14rem] lg:grid-cols-[minmax(0,1fr)_18rem] lg:p-8">
          <div>
            <h2 className="text-text-secondary">{next ? (done ? 'Your next lesson' : 'Start here') : 'Every lesson is done'}</h2>
            {next && <><p className="display mt-2 text-3xl lg:text-4xl">{next.title}</p><p className="mt-3 text-text-secondary">{next.summary}</p>
              <p className="mt-6"><Link href={academyPath('lesson', next.id)} className={BIG}>{done ? 'Continue' : 'Start'}</Link></p></>}
          </div>
          {next && <MiniBoard fen={next.demo.fen} className="max-sm:hidden" />}
        </section>
        <section aria-label="Puzzles" className="slab flex flex-col justify-between gap-5 p-6 lg:p-8">
          <h2 className="display text-2xl">Puzzle of the day</h2>
          <Today />
          <p className="flex flex-wrap gap-x-6"><Link href={academyPath('puzzle', 'daily')} className={link}>Solve today's puzzle</Link><Link href={academyPath('puzzle', 'practice')} className={link}>Practice puzzles</Link></p>
        </section>
      </div>

      <section aria-label="Lessons" className="space-y-4">
        <h2 className="display text-3xl">Lessons</h2>
        <div className="text-sm text-text-secondary" role="status">
          {where === 'loading' ? 'Loading your progress…'
            : where === 'failed' ? <span className="flex flex-wrap items-center gap-3">Your progress could not be loaded. <Button look="secondary" onClick={() => void progress.refresh()}>Try again</Button></span>
            : note || <>{done} of {LESSONS.length} done{where === 'device' && !session.signedIn ? '. Without an account this is kept on this device only.' : ''}</>}
        </div>
        <div className="space-y-2">
          {LEVELS.map((lv, i) => {
            const m = mastery[i];
            return (
              <details key={lv.n} open={next?.level === lv.n} className="slab group">
                <summary className="grid min-h-20 cursor-pointer list-none grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-3 hover:bg-surface-raised lg:grid-cols-[3.5rem_minmax(0,1fr)_auto] [&::-webkit-details-marker]:hidden">
                  <span className="display text-3xl tabular-nums text-text-muted group-open:text-accent-text lg:text-4xl">{lv.n}</span>
                  <span><span className="block text-lg font-semibold">{lv.title}</span><span className="block text-sm text-text-secondary">{lv.tagline}</span></span>
                  <span className="text-end text-sm text-text-secondary">
                    {/* One square for each lesson. */}
                    <span aria-hidden className="mb-1.5 flex justify-end gap-1">{lv.lessons.map(l => <span key={l.id} className={`size-3 ${state.lessons[l.id] ? 'bg-success' : 'bg-border-strong'}`} />)}</span>
                    {m.mastered ? 'Mastered' : `${m.lessonsDone} of ${m.lessonsTotal} lessons`}
                  </span>
                </summary>
                <div className="px-5 pb-5 lg:ps-[5.75rem]">
                  <ul className="grid gap-2 md:grid-cols-3">{lv.lessons.map(l => (
                    <li key={l.id}><Link href={academyPath('lesson', l.id)} className="flex h-full min-h-14 items-center justify-between gap-3 rounded-md bg-surface-raised px-4 py-3 hover:bg-border"><span className="font-semibold">{l.title}</span>{state.lessons[l.id] ? <span className="shrink-0 text-sm text-success">Done</span> : null}</Link></li>
                  ))}</ul>
                  <p className="mt-3 flex flex-wrap items-center gap-x-4 text-sm"><Link href={academyPath('quiz', String(lv.n))} className={link}>Take the quiz</Link>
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
