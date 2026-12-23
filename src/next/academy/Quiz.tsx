import { useState, type FormEvent } from 'react';
import { PASS_SCORE, grade, pickQuiz } from '../../academy/grading';
import { QUIZ_BANK } from '../../academy/quizBank';
import type { Level } from '../../academy/types';
import { Board } from '../board/Board';
import { boardColumn, boardPage } from '../board/layout';
import { Button } from '../design/Button';
import { pathFor } from '../router';
import { Link } from '../shell/Link';
import { card } from './SolveBoard';
import type { Progress } from './useProgress';

const newQuiz = (level: number, progress: Progress) => pickQuiz(QUIZ_BANK, level, Date.now() & 0xffffffff, new Set(Object.keys(progress.state.correct)));

export function Quiz({ level, progress }: { level: Level; progress: Progress }) {
  // The questions are chosen once, so an answer does not reshuffle them.
  const [questions, setQuestions] = useState(() => newQuiz(level.n, progress));
  const [at, setAt] = useState(0);
  const [given, setGiven] = useState<string | null>(null);
  const [number, setNumber] = useState('');
  const [score, setScore] = useState(0);
  const [paid, setPaid] = useState(0);
  const [saving, setSaving] = useState<'no' | 'yes' | 'failed'>('no');
  const q = questions[at];

  if (!q) {
    const pass = Math.min(PASS_SCORE, questions.length);
    return (
      <section aria-label="Quiz result" className={`${card} mx-auto max-w-xl space-y-3`}>
        <h2 role="status" className="text-lg font-semibold">{score} of {questions.length} right. {score >= pass ? 'Passed.' : `${pass} are needed to pass.`}</h2>
        {paid > 0 && <p>You earned {paid} coins.</p>}
        <p className="flex flex-wrap items-center gap-4">
          <Button onClick={() => { setQuestions(newQuiz(level.n, progress)); setAt(0); setScore(0); setPaid(0); }}>Another quiz</Button>
          <Link href={pathFor('academy')} className="inline-flex min-h-11 items-center font-semibold text-accent-text">Back to the Academy</Link>
        </p>
      </section>
    );
  }

  const right = given !== null && grade(q, given);
  const send = async (answer: string, value = given) => {
    if (value === null) { setGiven(answer); if (grade(q, answer)) setScore(s => s + 1); }
    setSaving('yes');
    try { const coins = await progress.answer(q.id, answer, grade(q, answer)); setPaid(p => p + coins); setSaving('no'); }
    catch { setSaving('failed'); }
  };
  const next = () => { setAt(at + 1); setGiven(null); setNumber(''); setSaving('no'); };
  const picks = q.format === 'square';
  const side = q.format === 'move' && q.fen?.split(' ')[1] === 'b' ? 'b' : 'w';
  const marks = !picks || given === null ? undefined : [q.answer];

  return (
    <div className={q.fen ? boardPage : 'mx-auto max-w-xl'}>
      {q.fen && (
        <section aria-label="Position" className={boardColumn}>
          <Board key={q.id} fen={q.fen} side={side} canMove={q.format === 'move' && given === null} marks={marks}
            onMove={(a, b, p) => void send(a + b + (p ?? ''))} onPick={picks && given === null ? s => void send(s) : undefined} />
        </section>
      )}
      <section aria-label="Question" className={`${card} min-w-0 space-y-3`}>
        <p className="text-sm text-text-secondary">{level.title} quiz, question {at + 1} of {questions.length}</p>
        <h2 className="text-lg font-semibold">{q.prompt}</h2>
        {q.format === 'move' && given === null && <p className="text-sm text-text-secondary">Make your move on the board.</p>}
        {q.choices && (
          <div role="group" aria-label="Answers" className="space-y-2">
            {q.choices.map(c => (
              <Button key={c} look="secondary" disabled={given !== null && c !== given && c !== q.answer} aria-disabled={given !== null}
                className={`w-full !justify-start py-2 text-start ${given === null ? '' : c === q.answer ? '!border-success' : c === given ? '!border-danger' : ''}`}
                onClick={() => { if (given === null) void send(c); }}>{c}</Button>
            ))}
          </div>
        )}
        {q.format === 'number' && given === null && (
          <form className="flex items-end gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void send(number.trim()); }}>
            <label className="space-y-1 text-sm"><span className="block">Your answer</span>
              <input required inputMode="numeric" autoComplete="off" pattern="\d{1,4}" title="A whole number" value={number} onChange={e => setNumber(e.target.value)} className="min-h-11 w-28 rounded-md border border-border-strong bg-background px-3 text-base text-text-primary" />
            </label>
            <Button type="submit">Answer</Button>
          </form>
        )}
        <div role="status" className="text-sm">
          {given !== null && <><p className={`font-semibold ${right ? 'text-success' : 'text-danger'}`}>{right ? 'Right' : `Not quite. The answer is ${q.answer}.`}</p><p className="mt-1">{q.explain}</p></>}
        </div>
        {saving === 'failed' && <div role="alert" className="space-y-2 text-sm"><p className="text-danger">Your answer was not saved.</p><Button look="secondary" onClick={() => void send(given!)}>Save again</Button></div>}
        {given !== null && <Button disabled={saving === 'yes'} onClick={next}>{at + 1 < questions.length ? 'Next question' : 'See the result'}</Button>}
      </section>
    </div>
  );
}
