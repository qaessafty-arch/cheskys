import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { ArrowLeft, ChevronLeft, ChevronRight, Lightbulb, Play, RotateCcw, Undo2, Check, X } from 'lucide-react';
import type { AppSettings } from '../../types/chess';
import type { Lesson, PracticeTask } from '../../academy/types';
import { judgeStep, parseUci, learnerColor } from '../../academy/practice';
import { lessonReward, CURRENCY } from '../../academy/economy';
import { AcademyBoard } from './AcademyBoard';

type Stage = 'learn' | 'practice' | 'checkpoint';

interface LessonPlayerProps {
  lesson: Lesson;
  settings: AppSettings;
  ink: string;
  done: boolean;
  /** Earns KÛRO (signed in); otherwise progress is kept on this device. */
  earns: boolean;
  onBack: () => void;
  /** Sends the solved moves of every task; resolves to the KÛRO paid (0 if none). */
  onComplete: (attempts: Record<string, string[]>) => Promise<number>;
  onNext?: () => void;
}

/** The position after `count` demo steps, and the last of those moves. */
function demoAt(lesson: Lesson, count: number) {
  const g = new Chess(lesson.demo.fen);
  let last: { from: string; to: string } | null = null;
  for (const step of lesson.demo.steps.slice(0, count)) { const m = g.move(step.san); last = { from: m.from, to: m.to }; }
  return { fen: g.fen(), last };
}

export const LessonPlayer: React.FC<LessonPlayerProps> = ({ lesson, settings, ink, done, earns, onBack, onComplete, onNext }) => {
  const [stage, setStage] = useState<Stage>('learn');
  // Demo
  const [step, setStep] = useState(0);
  const [autoplay, setAutoplay] = useState(false);
  const demo = useMemo(() => demoAt(lesson, step), [lesson, step]);
  useEffect(() => {
    if (!autoplay) return;
    if (step >= lesson.demo.steps.length) { setAutoplay(false); return; }
    const t = window.setTimeout(() => setStep(s => s + 1), 1400);
    return () => window.clearTimeout(t);
  }, [autoplay, step, lesson.demo.steps.length]);

  // Practice
  const [taskIndex, setTaskIndex] = useState(0);
  const task: PracticeTask | undefined = lesson.practice[taskIndex];
  const gameRef = useRef(new Chess(task?.fen));
  const [fen, setFen] = useState(task?.fen ?? lesson.demo.fen);
  const [ply, setPly] = useState(0);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [moves, setMoves] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ kind: 'right' | 'wrong' | 'info'; text: string } | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [solved, setSolved] = useState<Record<string, string[]>>({});
  const [firstTry, setFirstTry] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ paid: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resetTask = (index = taskIndex) => {
    const t = lesson.practice[index];
    gameRef.current = new Chess(t.fen);
    setFen(t.fen); setPly(0); setLastMove(null); setMoves([]); setFeedback(null); setShowHint(false);
  };
  useEffect(() => { setStage('learn'); setStep(0); setTaskIndex(0); setSolved({}); setFirstTry({}); setResult(null); setError(null); resetTask(0); }, [lesson.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const playMove = (uci: string): boolean => {
    if (!task || solved[task.id]) return false;
    const move = parseUci(uci);
    if (!move) return false;
    const before = gameRef.current.fen();
    const verdict = judgeStep(task, gameRef.current, move, ply);
    if (verdict.kind === 'illegal') return false;
    if (verdict.kind === 'wrong') {
      setFirstTry(f => (task.id in f ? f : { ...f, [task.id]: false }));
      setFeedback({ kind: 'wrong', text: `${verdict.san} is not it. ${task.hint}` });
      gameRef.current = new Chess(before);
      return false;
    }
    const mine = [...moves, uci];
    setMoves(mine);
    const history = gameRef.current.history({ verbose: true });
    const last = history[history.length - 1];
    setLastMove(last ? { from: last.from, to: last.to } : null);
    setFen(gameRef.current.fen());
    if (verdict.kind === 'solved') {
      setFirstTry(f => (task.id in f ? f : { ...f, [task.id]: true }));
      setSolved(s => ({ ...s, [task.id]: mine }));
      setFeedback({ kind: 'right', text: task.why });
    } else {
      setPly(p => p + 2);
      setFeedback({ kind: 'info', text: `Good. The board answers ${verdict.reply}. Your move.` });
    }
    return true;
  };

  const undo = () => {
    if (!task || solved[task.id] || moves.length === 0) return;
    // Take back the learner's last move and the board's reply.
    const g = new Chess(task.fen);
    const keep = moves.slice(0, -1);
    keep.forEach((u, i) => { g.move(parseUci(u)! as any); if (task.line[i * 2 + 1]) g.move(task.line[i * 2 + 1]); });
    gameRef.current = g;
    setMoves(keep); setPly(keep.length * 2); setFen(g.fen()); setLastMove(null); setFeedback(null);
  };

  const hintSquares = (): string[] => {
    if (!task || !showHint) return [];
    if (task.goal !== 'exact') return [];
    try { const m = new Chess(gameRef.current.fen()).move(task.line[ply]); return [m.from]; } catch { return []; }
  };

  const allSolved = lesson.practice.every(t => solved[t.id]);
  const firstTryCount = lesson.practice.filter(t => firstTry[t.id]).length;

  const finish = async () => {
    setSaving(true); setError(null);
    try {
      const paid = await onComplete(solved);
      setResult({ paid });
    } catch (e) {
      setError((e as Error).message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const stageTabs: { id: Stage; label: string; enabled: boolean }[] = [
    { id: 'learn', label: '1 · Learn', enabled: true },
    { id: 'practice', label: '2 · Practice', enabled: true },
    { id: 'checkpoint', label: '3 · Checkpoint', enabled: allSolved },
  ];

  const boardFen = stage === 'learn' ? demo.fen : fen;
  const stepText = step === 0 ? lesson.demo.intro : lesson.demo.steps[step - 1].say;
  const stepMarks = step === 0 ? lesson.demo.mark : lesson.demo.steps[step - 1].mark;

  return (
    <div className="flex flex-col gap-4" data-testid="lesson-player">
      <div className="flex items-start gap-3">
        <button type="button" className="academy-btn" onClick={onBack} aria-label="Back to the Academy"><ArrowLeft className="w-4 h-4" /></button>
        <div className="min-w-0">
          <div className="academy-kicker">Level {lesson.level} · Lesson</div>
          <h2 className="academy-display text-2xl sm:text-3xl">{lesson.title}</h2>
          <p className="academy-muted text-sm mt-1">{lesson.summary}</p>
        </div>
        {done && <span className="academy-chip academy-chip--gold ml-auto shrink-0"><Check className="w-3 h-3" /> Completed</span>}
      </div>

      <div role="tablist" aria-label="Lesson stages" className="flex gap-1 border-b border-[var(--ac-steel)]">
        {stageTabs.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={stage === t.id} disabled={!t.enabled} className="academy-tab disabled:opacity-40" onClick={() => setStage(t.id)}>{t.label}</button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)] gap-5 items-start">
        <div className="w-full max-w-[min(640px,calc(100svh-330px))] mx-auto lg:mx-0">
          <AcademyBoard
            fen={boardFen}
            settings={settings}
            ink={ink}
            label={stage === 'learn' ? 'Demonstration board' : 'Practice board'}
            onMove={stage === 'practice' ? playMove : undefined}
            lastMove={stage === 'learn' ? demo.last : lastMove}
            marks={stage === 'learn' ? stepMarks : hintSquares()}
            flipped={stage === 'practice' && !!task && learnerColor(task) === 'b'}
          />
        </div>

        <div className="flex flex-col gap-4">
          {stage === 'learn' && (
            <>
              <div className="academy-surface p-4">
                <div className="academy-kicker mb-2">You will learn to</div>
                <ul className="space-y-1.5 text-sm">
                  {lesson.objectives.map(o => <li key={o} className="flex gap-2"><span className="text-[var(--ac-gold)]">—</span><span>{o}</span></li>)}
                </ul>
              </div>
              <div className="academy-surface p-4 space-y-3 text-[15px] leading-relaxed">
                {lesson.explain.map(p => <p key={p.slice(0, 24)}>{p}</p>)}
              </div>
              <div className="academy-surface p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="academy-kicker">Demonstration</div>
                  <span className="academy-muted text-xs" aria-live="polite">Step {step} of {lesson.demo.steps.length}</span>
                </div>
                <p className="academy-note text-sm min-h-[3em]" aria-live="polite">{stepText}</p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button type="button" className="academy-btn" onClick={() => { setAutoplay(false); setStep(0); }} aria-label="Reset the demonstration"><RotateCcw className="w-4 h-4" /> Reset</button>
                  <button type="button" className="academy-btn" disabled={step === 0} onClick={() => { setAutoplay(false); setStep(s => Math.max(0, s - 1)); }} aria-label="Previous step"><ChevronLeft className="w-4 h-4" /></button>
                  <button type="button" className="academy-btn" disabled={step >= lesson.demo.steps.length} onClick={() => { setAutoplay(false); setStep(s => s + 1); }} aria-label="Next step"><ChevronRight className="w-4 h-4" /></button>
                  <button type="button" className="academy-btn" onClick={() => { setStep(0); setAutoplay(true); }}><Play className="w-4 h-4" /> Replay</button>
                  <button type="button" className="academy-btn academy-btn--primary ml-auto" onClick={() => setStage('practice')}>Practice</button>
                </div>
              </div>
            </>
          )}

          {stage === 'practice' && task && (
            <div className="academy-surface p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="academy-kicker">Task {taskIndex + 1} of {lesson.practice.length}</div>
                <div className="flex gap-1" aria-label="Tasks solved">
                  {lesson.practice.map((t, i) => (
                    <span key={t.id} className={`w-2.5 h-2.5 rounded-full ${solved[t.id] ? 'bg-[var(--ac-turquoise)]' : i === taskIndex ? 'bg-[var(--ac-gold)]' : 'bg-[var(--ac-steel)]'}`} />
                  ))}
                </div>
              </div>
              <p className="text-[15px] font-semibold">{task.prompt}</p>
              <p className="academy-muted text-xs">{learnerColor(task) === 'w' ? 'You play White.' : 'You play Black.'}</p>
              {feedback && (
                <p role="status" className={`academy-note text-sm ${feedback.kind === 'right' ? 'academy-note--right' : feedback.kind === 'wrong' ? 'academy-note--wrong' : ''}`}>
                  {feedback.kind === 'right' && <Check className="inline w-4 h-4 mr-1 text-[var(--ac-turquoise)]" />}
                  {feedback.kind === 'wrong' && <X className="inline w-4 h-4 mr-1 text-[var(--ac-rose)]" />}
                  {feedback.text}
                </p>
              )}
              {showHint && !solved[task.id] && <p className="academy-note text-sm"><Lightbulb className="inline w-4 h-4 mr-1 text-[var(--ac-gold)]" />{task.hint}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="academy-btn" onClick={() => setShowHint(true)} disabled={showHint || !!solved[task.id]}><Lightbulb className="w-4 h-4" /> Hint</button>
                <button type="button" className="academy-btn" onClick={undo} disabled={!moves.length || !!solved[task.id]}><Undo2 className="w-4 h-4" /> Undo</button>
                <button type="button" className="academy-btn" onClick={() => resetTask()} disabled={!!solved[task.id]}><RotateCcw className="w-4 h-4" /> Reset</button>
              </div>
              <div className="flex gap-2 pt-1">
                <button type="button" className="academy-btn" disabled={taskIndex === 0} onClick={() => { setTaskIndex(i => i - 1); resetTask(taskIndex - 1); }}>Previous</button>
                {taskIndex < lesson.practice.length - 1 ? (
                  <button type="button" className="academy-btn academy-btn--primary ml-auto" disabled={!solved[task.id]} onClick={() => { setTaskIndex(i => i + 1); resetTask(taskIndex + 1); }}>Next task</button>
                ) : (
                  <button type="button" className="academy-btn academy-btn--primary ml-auto" disabled={!allSolved} onClick={() => setStage('checkpoint')}>Checkpoint</button>
                )}
              </div>
            </div>
          )}

          {stage === 'checkpoint' && (
            <div className="academy-surface p-4 flex flex-col gap-3">
              <div className="academy-kicker">Checkpoint</div>
              <p className="academy-display text-xl">{lesson.checkpoint}</p>
              <hr className="academy-rule" />
              <div>
                <div className="academy-kicker mb-1.5" style={{ color: 'var(--ac-rose)' }}>Common mistakes</div>
                <ul className="space-y-1.5 text-sm">{lesson.mistakes.map(m => <li key={m} className="flex gap-2"><X className="w-4 h-4 shrink-0 text-[var(--ac-rose)] mt-0.5" /><span>{m}</span></li>)}</ul>
              </div>
              <p className="text-sm academy-muted">Solved first try: {firstTryCount} of {lesson.practice.length}.</p>
              {result ? (
                <p role="status" className="academy-note academy-note--right text-sm">
                  {result.paid > 0 ? `Lesson complete: +${result.paid} ${CURRENCY}.` : done ? 'Lesson complete (already rewarded).' : earns ? 'Lesson complete.' : 'Lesson complete — saved on this device. Sign in to earn KÛRO.'}
                </p>
              ) : (
                <button type="button" className="academy-btn academy-btn--gold" onClick={finish} disabled={saving}>
                  {saving ? 'Saving…' : done ? 'Complete again' : earns ? `Complete lesson · +${lessonReward(lesson.level)} ${CURRENCY}` : 'Complete lesson'}
                </button>
              )}
              {error && <p role="alert" className="academy-note academy-note--wrong text-sm">{error}</p>}
              {result && onNext && <button type="button" className="academy-btn academy-btn--primary" onClick={onNext}>Next lesson</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
