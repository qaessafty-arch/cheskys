import React, { useState } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import type { AppSettings } from '../../types/chess';
import type { QuizQuestion } from '../../academy/types';
import { grade, PASS_SCORE } from '../../academy/grading';
import { CURRENCY, QUESTION_REWARD } from '../../academy/economy';
import { AcademyBoard } from './AcademyBoard';

const FILES = 'abcdefgh';

interface QuizPlayerProps {
  title: string;
  questions: QuizQuestion[];
  settings: AppSettings;
  ink: string;
  earns: boolean;
  /** Records the answer (server or device); resolves to the KÛRO paid. */
  onAnswer: (q: QuizQuestion, answer: string, right: boolean) => Promise<number>;
  onBack: () => void;
  onRetry: () => void;
}

const DIFFICULTY_LABEL: Record<string, string> = { beginner: 'Beginner', novice: 'Novice', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert', master: 'Master' };

export const QuizPlayer: React.FC<QuizPlayerProps> = ({ title, questions, settings, ink, earns, onAnswer, onBack, onRetry }) => {
  const [index, setIndex] = useState(0);
  const [given, setGiven] = useState<string | null>(null);
  const [numberText, setNumberText] = useState('');
  const [score, setScore] = useState(0);
  const [earned, setEarned] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = questions[index];
  const finished = index >= questions.length;
  const right = q && given !== null ? grade(q, given) : false;

  const submit = async (answer: string) => {
    if (!q || given !== null || pending) return;
    const ok = grade(q, answer);
    setGiven(answer);
    if (ok) setScore(s => s + 1);
    setPending(true); setError(null);
    try {
      const paid = await onAnswer(q, answer, ok);
      if (paid) setEarned(e => e + paid);
    } catch (e) {
      setError((e as Error).message || 'Your answer could not be saved.');
    } finally {
      setPending(false);
    }
  };

  const next = () => { setIndex(i => i + 1); setGiven(null); setNumberText(''); setError(null); };

  if (finished) {
    const passed = score >= Math.min(PASS_SCORE, questions.length);
    return (
      <div className="flex flex-col gap-4 max-w-xl mx-auto w-full" data-testid="quiz-result">
        <div className="academy-kicker">{title}</div>
        <h2 className="academy-display text-3xl">{score} of {questions.length}</h2>
        <p className={`academy-note ${passed ? 'academy-note--right' : 'academy-note--wrong'}`}>
          {passed ? 'Passed. Mastery counts your first answer to each question, so keep going until every level is mastered.' : `Pass mark is ${Math.min(PASS_SCORE, questions.length)}. Review the lessons and try again — new questions come first.`}
        </p>
        {earns && <p className="text-sm">Earned this quiz: <strong>{earned} {CURRENCY}</strong></p>}
        <div className="flex gap-2">
          <button type="button" className="academy-btn" onClick={onBack}><ArrowLeft className="w-4 h-4" /> Academy</button>
          <button type="button" className="academy-btn academy-btn--primary" onClick={onRetry}>Another quiz</button>
        </div>
      </div>
    );
  }

  const answered = given !== null;
  const boardInteractive = q.format === 'move' && !answered;
  return (
    <div className="flex flex-col gap-4" data-testid="quiz-player">
      <div className="flex items-center gap-3">
        <button type="button" className="academy-btn" onClick={onBack} aria-label="Leave the quiz"><ArrowLeft className="w-4 h-4" /></button>
        <div className="min-w-0">
          <div className="academy-kicker">{title}</div>
          <div className="academy-muted text-xs">Question {index + 1} of {questions.length} · {DIFFICULTY_LABEL[q.difficulty]}{earns ? ` · ${QUESTION_REWARD[q.difficulty]} ${CURRENCY} for a first correct answer` : ''}</div>
        </div>
        <div className="ml-auto academy-bar w-32" aria-hidden><span style={{ width: `${(index / questions.length) * 100}%` }} /></div>
      </div>

      <div className={`grid grid-cols-1 ${q.fen || q.format === 'square' ? 'lg:grid-cols-[minmax(0,1fr)_minmax(300px,420px)]' : ''} gap-5 items-start`}>
        {q.format === 'square' ? (
          <div className="w-full max-w-[min(560px,calc(100svh-330px))] mx-auto lg:mx-0">
            <div className="academy-squares" role="grid" aria-label="Board squares">
              {[8, 7, 6, 5, 4, 3, 2, 1].map(rank => FILES.split('').map((f, fi) => {
                const sq = `${f}${rank}`;
                const state = answered ? (sq === given ? (right ? 'right' : 'wrong') : sq === q.answer ? 'right' : undefined) : undefined;
                return (
                  <button key={sq} type="button" aria-label={sq} disabled={answered} data-state={state}
                    className={(fi + rank) % 2 === 1 ? 'is-light' : 'is-dark'} onClick={() => submit(sq)}>
                    {fi === 0 && <span className="absolute left-0.5 top-0.5 text-[10px] font-bold text-[var(--ac-night)] opacity-70">{rank}</span>}
                    {rank === 1 && <span className="absolute right-0.5 bottom-0.5 text-[10px] font-bold text-[var(--ac-night)] opacity-70">{f}</span>}
                  </button>
                );
              }))}
            </div>
          </div>
        ) : q.fen ? (
          <div className="w-full max-w-[min(560px,calc(100svh-330px))] mx-auto lg:mx-0">
            <AcademyBoard
              fen={q.fen}
              settings={settings}
              ink={ink}
              label="Question position"
              flipped={q.fen.split(' ')[1] === 'b' && q.format === 'move'}
              onMove={boardInteractive ? (uci) => { void submit(uci); return true; } : undefined}
            />
          </div>
        ) : null}

        <div className="flex flex-col gap-3">
          <h3 className="academy-display text-xl sm:text-2xl">{q.prompt}</h3>
          {q.format === 'move' && !answered && <p className="academy-muted text-sm">Make your move on the board.</p>}
          {(q.format === 'choice' || q.format === 'true-false') && (
            <div className="flex flex-col gap-2" role="group" aria-label="Answers">
              {q.choices!.map(c => (
                <button key={c} type="button" className="academy-choice" disabled={answered}
                  data-state={answered ? (c === q.answer ? 'right' : c === given ? 'wrong' : undefined) : undefined}
                  onClick={() => submit(c)}>{c}</button>
              ))}
            </div>
          )}
          {q.format === 'number' && (
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (/^\d{1,4}$/.test(numberText.trim())) void submit(numberText.trim()); }}>
              <label className="sr-only" htmlFor="academy-number">Your answer</label>
              <input id="academy-number" inputMode="numeric" autoComplete="off" value={numberText} disabled={answered}
                onChange={e => setNumberText(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                className="w-28 min-h-[40px] px-3 rounded-[4px] bg-[var(--ac-night)] border border-[var(--ac-steel)] text-[var(--ac-paper)] text-lg focus-visible:outline-2 focus-visible:outline-[var(--ac-gold)]" />
              <button type="submit" className="academy-btn academy-btn--primary" disabled={answered || !numberText}>Answer</button>
            </form>
          )}
          {answered && (
            <div role="status" className={`academy-note ${right ? 'academy-note--right' : 'academy-note--wrong'} text-sm`}>
              <p className="font-semibold mb-1">{right ? <><Check className="inline w-4 h-4 mr-1" />Right.</> : <><X className="inline w-4 h-4 mr-1" />Not quite — the answer is {q.answer}.</>}</p>
              <p>{q.explain}</p>
            </div>
          )}
          {error && <p role="alert" className="academy-note academy-note--wrong text-sm">{error}</p>}
          {answered && <button type="button" className="academy-btn academy-btn--primary self-start" onClick={next} disabled={pending}>{index + 1 < questions.length ? 'Next question' : 'See result'}</button>}
        </div>
      </div>
    </div>
  );
};
