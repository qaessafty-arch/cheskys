import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Chess, Square, Move } from 'chess.js';
import { PanelContainer } from './PanelContainer';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { engine } from '../engine/client';
import { EngineSearchResponse } from '../engine/protocol';
import { detectOpening } from '../utils/openings';
import { soundManager } from '../utils/audio';
import { useAuth } from '../context/AuthContext';
import { getRespectProfile } from '../utils/respectSystem';
import {
  CoachMemory,
  StrengthTier,
  loadMemory,
  saveMemory,
  startSession,
  recordAttempt,
  recordAnalysedMove,
  weaknesses,
  strengths,
  improvementRate,
  engineMatchRate,
  strengthTier,
  recommendNext,
  COACH_MERGED_EVENT,
} from '../services/coachMemory';
import { mergeMemory } from '../coach/coachMerge';
import {
  Sparkles,
  Lightbulb,
  Trophy,
  BookOpen,
  Target,
  MessageSquare,
  Heart,
  Zap,
  Award,
  Flame,
  ClipboardPaste,
  Eye,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';
import { AppSettings, PieceColor, PieceType } from '../types/chess';
import { PromotionModal } from './PromotionModal';
import { TRAINING_EXERCISES, TrainingExercise } from '../data/coachExercises';
import { CoachId, getCoach, loadCoachId, saveCoachId } from '../coach/characters';
import { reviewGame, ReviewedMistake } from '../coach/review';
import { LoggedMistake, loadMistakes, practiceFor, recordMistakes, similarMistakes, mistakeCounts } from '../coach/mistakeLog';
import { winningChance } from '../utils/chessEngine';
import { CoachStage } from './coach/CoachStage';
import { ReviewPanel, ReviewView, RetryTask } from './coach/ReviewPanel';
import { hintFor, HINT_LEVELS, type HintStep } from '../coach/hints';

interface CoachPanelProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  initialFen?: string;
  initialPgn?: string;
  /** A finished game the coach can review; reviewed straight away when `autoReview` is set. */
  reviewGame?: CoachReviewRequest | null;
  autoReview?: boolean;
  /** Opens the Academy's lessons and quizzes. */
  onOpenAcademy?: () => void;
}

export interface CoachReviewRequest {
  id: string;
  startFen: string;
  moves: string[];
  playerColor: 'w' | 'b';
  opponent: string;
}

interface CoachAdvice {
  id: string;
  type: 'move' | 'plan' | 'tactic' | 'positional' | 'endgame' | 'opening';
  title: string;
  description: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  move?: string;
  fen?: string;
  explanation?: string;
  category: 'tactical' | 'positional' | 'strategic' | 'endgame' | 'opening';
  confidence: number;
}

interface CoachProfile {
  rating: number;
  strength: StrengthTier;
  weaknesses: string[];
  strengths: string[];
  sessions: number;
  solved: number;
  improvementRate: number | null;
  engineMatch: number | null;
}

interface CoachMessage {
  id: string;
  type: 'advice' | 'exercise' | 'praise' | 'warning' | 'celebration';
  content: string;
  timestamp: Date;
  relatedMove?: string;
  priority: 'high' | 'medium' | 'low';
}

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

const THEME_LABELS: Record<string, string> = {
  tactics_fork: 'forks',
  tactics_pin: 'pins',
  tactics_skewer: 'skewers',
  checkmate: 'checkmates',
  endgame: 'endgames',
  opening_italian: 'openings',
  prophylaxis: 'prophylaxis'
};
const themeLabel = (theme: string) => {
  const label = THEME_LABELS[theme] || theme.replace(/_/g, ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
};

/** Few pieces and no queens: the side to move should think in endgame terms. */
const isEndgame = (game: Chess) => {
  const pieces = game.board().flat().filter(Boolean) as { type: string }[];
  const heavyAndMinor = pieces.filter(p => p.type !== 'p' && p.type !== 'k');
  return !pieces.some(p => p.type === 'q') && heavyAndMinor.length <= 6;
};

const uciToSan = (fen: string, uci: string | null): string | null => {
  if (!uci) return null;
  try {
    const probe = new Chess(fen);
    const applied = probe.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: (uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q'
    });
    return applied ? applied.san : null;
  } catch {
    return null;
  }
};

export const CoachPanel: React.FC<CoachPanelProps> = ({
  settings,
  initialFen,
  initialPgn,
  reviewGame: reviewRequest,
  autoReview,
  onOpenAcademy
}) => {
  const { user, profile } = useAuth();
  const accountId = user?.uid || profile?.uid || 'guest';
  // Same source as the header's rating: the account's Elo, else the local profile kept for guests.
  const localElo = getRespectProfile().elo;
  const rating = typeof profile?.elo === 'number' ? profile.elo : typeof localElo === 'number' ? localElo : 800;

  const [analysisGame, setAnalysisGame] = useState<Chess>(() => {
    const g = new Chess();
    if (initialPgn) {
      try { g.loadPgn(initialPgn); } catch {}
    } else if (initialFen) {
      try { g.load(initialFen); } catch {}
    }
    return g;
  });

  const [historyFens, setHistoryFens] = useState<string[]>([analysisGame.fen()]);
  const [historySans, setHistorySans] = useState<string[]>([]);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [evalScore, setEvalScore] = useState<number>(0);
  const [evalMate, setEvalMate] = useState<number | null>(null);
  const [bestMoveSan, setBestMoveSan] = useState<string | null>(null);
  const [searchDepth, setSearchDepth] = useState(0);
  const [fenInput, setFenInput] = useState('');
  const [showFenModal, setShowFenModal] = useState(false);
  const [coachAdvice, setCoachAdvice] = useState<CoachAdvice[]>([]);
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>([]);
  const [currentExercise, setCurrentExercise] = useState<TrainingExercise | null>(null);
  const [currentExerciseStep, setCurrentExerciseStep] = useState(0);
  const [showAllExercises, setShowAllExercises] = useState(false);
  const [showCoachChat, setShowCoachChat] = useState(true);
  const exerciseStartRef = useRef(0);
  const exerciseMistakesRef = useRef(0);
  const replyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The coach's memory follows the signed-in account and survives reloads.
  const [memory, setMemory] = useState<CoachMemory>(() => startSession(loadMemory(accountId), Date.now()));
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const loadedForRef = useRef(accountId);
  useEffect(() => {
    if (loadedForRef.current !== accountId) {
      loadedForRef.current = accountId;
      setMemory(startSession(loadMemory(accountId), Date.now()));
      return;
    }
    saveMemory(accountId, memory);
  }, [accountId, memory]);

  useEffect(() => () => {
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
  }, []);

  const coachProfile: CoachProfile = useMemo(() => ({
    rating,
    strength: strengthTier(rating),
    weaknesses: weaknesses(memory),
    strengths: strengths(memory),
    sessions: memory.sessions,
    solved: Object.values(memory.exercises).filter(r => r.solved > 0).length,
    improvementRate: improvementRate(memory),
    engineMatch: engineMatchRate(memory)
  }), [memory, rating]);

  const [coachId, setCoachId] = useState<CoachId>(loadCoachId);
  const coach = getCoach(coachId);
  const persona = coach;

  const pushMessages = useCallback((messages: CoachMessage[]) => {
    if (messages.length > 0) setCoachMessages(prev => [...messages, ...prev].slice(0, 20));
  }, []);

  const say = useCallback((type: CoachMessage['type'], content: string, priority: CoachMessage['priority'] = 'medium', relatedMove?: string) => {
    pushMessages([{ id: `${type}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type, content, timestamp: new Date(), priority, relatedMove }]);
  }, [pushMessages]);

  // Greets the player with what the coach has learned about them so far, once per account.
  const greetedRef = useRef<string | null>(null);
  useEffect(() => {
    if (greetedRef.current === accountId) return;
    greetedRef.current = accountId;
    const weak = weaknesses(memory);
    const solved = Object.values(memory.exercises).filter(r => r.solved > 0).length;
    if (solved === 0 && weak.length === 0) {
      say('advice', `${coach.lines.greeting[0]} Solve a few exercises, or review one of your games, and I'll learn where to help you most.`, 'high');
    } else if (weak.length > 0) {
      say('advice', `Welcome back. Last time ${themeLabel(weak[0])} gave you trouble, so I'll bring those up first.`, 'high');
    } else {
      say('advice', `Welcome back! ${solved} exercise${solved === 1 ? '' : 's'} solved so far. Let's keep going.`, 'high');
    }
    // Only once per account.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  const generateCoachAdvice = useCallback((game: Chess, result: EngineSearchResponse, bestSan: string | null) => {
    const advice: CoachAdvice[] = [];
    const now = Date.now();
    const moves = game.moves({ verbose: true });
    const mateNow = moves.find(m => m.san.includes('#'));
    const bestMove = bestSan ? moves.find(m => m.san === bestSan) : undefined;

    if (mateNow) {
      advice.push({
        id: `mate_${now}`,
        type: 'tactic',
        title: 'Checkmate Available!',
        description: `${mateNow.san} is checkmate right now.`,
        priority: 'critical',
        move: mateNow.san,
        category: 'tactical',
        confidence: 100,
        explanation: 'Always look for checks first — this one ends the game.'
      });
    } else if (result.mateIn !== null && result.mateIn > 0 && bestSan) {
      advice.push({
        id: `forced_mate_${now}`,
        type: 'tactic',
        title: `Forced Mate in ${result.mateIn}`,
        description: `There is a forced checkmate in ${result.mateIn}. It starts with ${bestSan}.`,
        priority: 'critical',
        move: bestSan,
        category: 'tactical',
        confidence: 95
      });
    } else if (bestMove && result.depth >= 6) {
      // Only point at captures and checks the engine actually recommends.
      const kind = bestMove.san.includes('+') ? 'check' : bestMove.flags.includes('c') ? 'capture' : null;
      if (kind) {
        advice.push({
          id: `best_${now}`,
          type: 'tactic',
          title: kind === 'check' ? 'Strong Checking Move' : 'Winning Capture',
          description: kind === 'check'
            ? `${bestMove.san} is the strongest move here — a forcing check.`
            : `Capturing with ${bestMove.san} on ${bestMove.to} is the best move.`,
          priority: 'high',
          move: bestMove.san,
          category: 'tactical',
          confidence: 85
        });
      }
    }

    if (isEndgame(game)) {
      advice.push({
        id: `endgame_${now}`,
        type: 'endgame',
        title: 'Endgame Technique',
        description: 'With the queens gone, activate your king and push passed pawns.',
        priority: 'medium',
        category: 'endgame',
        confidence: 90
      });
    }

    const sans = game.history();
    if (sans.length > 0 && sans.length < 12) {
      const openingInfo = detectOpening(sans);
      if (openingInfo) {
        advice.push({
          id: `opening_${now}`,
          type: 'opening',
          title: `Opening: ${openingInfo.name}`,
          description: `You are in the ${openingInfo.name}. ${openingInfo.variation || 'Main line.'}`,
          priority: 'medium',
          category: 'opening',
          confidence: 85
        });
      }
    }

    // Personalised: remind the player of the pattern they miss most often.
    const weak = weaknesses(memory, 1)[0];
    if (weak && advice.length < 3) {
      advice.push({
        id: `focus_${now}`,
        type: 'plan',
        title: `Your focus: ${themeLabel(weak)}`,
        description: `You've been missing ${themeLabel(weak)} lately. Scan this position for one before you move.`,
        priority: 'low',
        category: 'tactical',
        confidence: 70
      });
    }

    setCoachAdvice(advice);
    if (advice.length > 0 && advice[0].priority !== 'low') {
      say('advice', `${pick(persona.catchphrases)} ${advice[0].description}`, 'high');
    }
  }, [memory, persona, say]);

  const reviewActiveRef = useRef(false);
  const generateRef = useRef(generateCoachAdvice);
  generateRef.current = generateCoachAdvice;

  useEffect(() => {
    let cancelled = false;
    const fen = analysisGame.fen();
    if (analysisGame.isGameOver()) {
      setBestMoveSan(null);
      const mated = analysisGame.isCheckmate();
      setEvalMate(mated ? 0 : null);
      setEvalScore(mated ? (analysisGame.turn() === 'w' ? -100 : 100) : 0);
      return;
    }

    engine
      .search({ fen }, { depth: 16, timeMs: 2000 })
      .then(result => {
        if (cancelled) return;
        // mateIn counts from the side to move; the bar wants White's view.
        const whiteMate = result.mateIn === null ? null : analysisGame.turn() === 'w' ? result.mateIn : -result.mateIn;
        setEvalMate(whiteMate);
        setEvalScore(whiteMate !== null ? Math.sign(whiteMate) * 50 : result.scoreWhite / 100);
        setSearchDepth(result.depth);
        const san = uciToSan(fen, result.bestMove);
        setBestMoveSan(san);
        if (!currentExercise && !reviewActiveRef.current) generateRef.current(analysisGame, result, san);
      })
      .catch(() => {
        if (!cancelled) setBestMoveSan(null);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisGame]);

  const applyMove = (game: Chess, from: Square, to: Square, promotion?: PieceType): { next: Chess; move: Move } | null => {
    try {
      const next = new Chess(game.fen());
      const move = next.move({ from, to, promotion });
      return move ? { next, move } : null;
    } catch {
      return null;
    }
  };

  const pushPosition = (next: Chess, san: string, baseFens = historyFens, baseSans = historySans, baseStep = currentStep) => {
    const newFens = [...baseFens.slice(0, baseStep + 1), next.fen()];
    const newSans = [...baseSans.slice(0, baseStep), san];
    setHistoryFens(newFens);
    setHistorySans(newSans);
    setCurrentStep(newFens.length - 1);
    setAnalysisGame(next);
    return { newFens, newSans };
  };

  const handleAnalysisMove = (from: Square, to: Square, promotion?: PieceType) => {
    const applied = applyMove(analysisGame, from, to, promotion);
    if (!applied) return;
    const { next, move } = applied;
    soundManager.playMove();

    // Learn from real play: compare the move with the engine's choice at a trustworthy depth.
    if (bestMoveSan && searchDepth >= 8) {
      const matched = move.san === bestMoveSan;
      setMemory(m => recordAnalysedMove(m, matched));
      if (!matched && !move.san.includes('#')) {
        say('warning', `Playable, but the engine preferred ${bestMoveSan}.`, 'low', move.san);
      }
    }

    pushPosition(next, move.san);

    if (move.san.includes('#')) {
      say('celebration', `Checkmate! ${persona.catchphrases[0]}`, 'high', move.san);
    } else if (move.san.includes('+')) {
      say('praise', `Good check! Keep the pressure on.`, 'medium', move.san);
    } else if (move.flags.includes('c') && move.san === bestMoveSan) {
      say('praise', `Good capture! ${pick(persona.catchphrases)}`, 'medium', move.san);
    }
  };

  // Graduated help for the move the player is on; cleared when that move is played.
  const [hint, setHint] = useState<HintStep | null>(null);
  const giveHint = (fen: string, exercise: TrainingExercise, step: number, level: number) => {
    const h = hintFor(fen, exercise.solution[step], exercise.hint, level);
    setHint(h);
    return h;
  };
  const askForHint = () => {
    if (!currentExercise || currentExerciseStep % 2 === 1) return;
    const level = Math.min((hint?.level ?? 0) + 1, HINT_LEVELS);
    if (hint && hint.level >= HINT_LEVELS) return;
    exerciseMistakesRef.current += 1; // help counts, so the exercise comes back sooner
    const h = giveHint(analysisGame.fen(), currentExercise, currentExerciseStep, level);
    if (h) say('advice', h.text, 'medium');
  };

  const loadExercisePosition = (exercise: TrainingExercise) => {
    setHint(null);
    const g = new Chess(exercise.fen);
    setAnalysisGame(g);
    setHistoryFens([exercise.fen]);
    setHistorySans([]);
    setCurrentStep(0);
    setCurrentExerciseStep(0);
  };

  const startExercise = (exercise: TrainingExercise) => {
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    setCurrentExercise(exercise);
    setCoachAdvice([]);
    loadExercisePosition(exercise);
    exerciseStartRef.current = Date.now();
    exerciseMistakesRef.current = 0;
    const rec = memory.exercises[exercise.id];
    const note = rec?.solved ? ' A review — show me it stuck.' : '';
    say('exercise', `New exercise: ${exercise.title}. ${exercise.description}.${note}`, 'high');
  };

  const finishExercise = (exercise: TrainingExercise, solved: boolean) => {
    const timeMs = Date.now() - exerciseStartRef.current;
    const mistakes = exerciseMistakesRef.current;
    const updated = recordAttempt(memoryRef.current, exercise, { solved, mistakes, timeMs, at: Date.now() });
    setMemory(updated);
    setCurrentExercise(null);
    setHint(null);
    if (solved) {
      const clean = mistakes === 0 ? ' Flawless!' : ` (${mistakes} miss${mistakes === 1 ? '' : 'es'} on the way.)`;
      say('celebration', `Exercise completed in ${Math.max(1, Math.round(timeMs / 1000))}s.${clean} Outstanding work!`, 'high');
    }
    const next = recommendNext(TRAINING_EXERCISES, updated, rating, Date.now(), exercise.id);
    if (next) say('advice', `Up next I'd suggest "${next.title}".`, 'medium');
    if (solved && !reviewActiveRef.current) {
      // Some finished lines are dead positions the board would announce as "Game over: draw";
      // hand back a fresh board for free analysis instead.
      replyTimerRef.current = setTimeout(() => {
        const fresh = new Chess();
        setAnalysisGame(fresh);
        setHistoryFens([fresh.fen()]);
        setHistorySans([]);
        setCurrentStep(0);
      }, 1800);
    }
  };

  const handleExerciseMove = (from: Square, to: Square, promotion?: PieceType) => {
    // Odd steps are the coach's reply, which is still being played.
    if (!currentExercise || currentExerciseStep % 2 === 1) return;
    const applied = applyMove(analysisGame, from, to, promotion);
    if (!applied) return;
    const { next, move } = applied;
    soundManager.playMove();

    const expected = currentExercise.solution[currentExerciseStep];
    // Any checkmate is accepted where the solution mates, even a different one.
    const correct = move.san === expected || (expected.endsWith('#') && next.isCheckmate());
    if (!correct) {
      exerciseMistakesRef.current += 1;
      // Each miss gives a little more away: the idea, then the piece, then the square.
      const h = giveHint(analysisGame.fen(), currentExercise, currentExerciseStep, Math.max(exerciseMistakesRef.current, hint?.level ?? 0));
      say('warning', `Not quite — ${move.san} isn't it. ${h?.text ?? 'Think about the key tactical idea.'}`, 'medium', move.san);
      return; // The board stays on the exercise position so the player can try again.
    }
    setHint(null);

    const { newFens, newSans } = pushPosition(next, move.san);
    const step = currentExerciseStep + 1;
    if (step >= currentExercise.solution.length) {
      finishExercise(currentExercise, true);
      return;
    }

    say('praise', `Excellent! ${pick(persona.catchphrases)}`, 'medium', move.san);
    // The coach plays the opponent's reply, then it's the player's turn again.
    const reply = currentExercise.solution[step];
    const exercise = currentExercise;
    setCurrentExerciseStep(step);
    replyTimerRef.current = setTimeout(() => {
      const after = new Chess(next.fen());
      const replyMove = after.move(reply);
      soundManager.playMove();
      pushPosition(after, replyMove.san, newFens, newSans, newFens.length - 1);
      setCurrentExerciseStep(step + 1);
      if (step + 1 >= exercise.solution.length) finishExercise(exercise, true);
    }, 500);
  };

  const showSolution = () => {
    if (!currentExercise) return;
    const exercise = currentExercise;
    say('advice', `The solution is ${exercise.solution.join(', ')}. We'll come back to this one soon.`, 'high');
    finishExercise(exercise, false);
    loadExercisePosition(exercise);
  };

  const restartExercise = () => {
    if (!currentExercise) return;
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    loadExercisePosition(currentExercise);
  };

  const startRecommended = () => {
    const next = recommendNext(TRAINING_EXERCISES, memory, rating, Date.now(), currentExercise?.id);
    if (next) startExercise(next);
  };

  const handleLoadFen = () => {
    try {
      const g = new Chess(fenInput.trim());
      setCurrentExercise(null);
      setAnalysisGame(g);
      setHistoryFens([g.fen()]);
      setHistorySans([]);
      setCurrentStep(0);
      setShowFenModal(false);
      setFenInput('');
    } catch {
      alert('Invalid FEN format.');
    }
  };


  // ---- Choosing a coach -------------------------------------------------------------
  const changeCoach = (id: CoachId) => {
    if (id === coachId) return;
    setCoachId(id);
    saveCoachId(id);
    const next = getCoach(id);
    say('advice', pick(next.lines.greeting), 'high');
  };
  const pokeCoach = () => say('advice', pick(coach.lines.poke), 'medium');

  // ---- Game review: find the mistakes, retry them, then train the same pattern ---------
  const [review, setReview] = useState<ReviewView | null>(null);
  const reviewRunRef = useRef(0);
  const reviewStampRef = useRef(0);
  const lineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const evalCacheRef = useRef(new Map<string, number>());
  const [mistakeLog, setMistakeLog] = useState<LoggedMistake[]>(() => loadMistakes(accountId));
  useEffect(() => setMistakeLog(loadMistakes(accountId)), [accountId]);
  // Records from the player's other devices arrive here once the account sync has merged them.
  useEffect(() => {
    const onMerged = (e: Event) => {
      if ((e as CustomEvent).detail?.accountId !== accountId) return;
      setMemory(m => mergeMemory(m, loadMemory(accountId)));
      setMistakeLog(loadMistakes(accountId));
    };
    window.addEventListener(COACH_MERGED_EVENT, onMerged);
    return () => window.removeEventListener(COACH_MERGED_EVENT, onMerged);
  }, [accountId]);

  const reviewSearch = (fen: string) => engine.search({ fen }, { depth: 12, timeMs: 500 });
  /** Evaluation in pawns for the side to move (mates as +/-50), cached per position. */
  const evalFor = async (fen: string) => {
    const cached = evalCacheRef.current.get(fen);
    if (cached !== undefined) return cached;
    const res = await reviewSearch(fen);
    const value = res.mateIn !== null ? Math.sign(res.mateIn || 1) * 50 : res.score / 100;
    evalCacheRef.current.set(fen, value);
    return value;
  };

  const showPosition = (fen: string) => {
    if (lineTimerRef.current) clearTimeout(lineTimerRef.current);
    const g = new Chess(fen);
    setCurrentExercise(null);
    setAnalysisGame(g);
    setHistoryFens([fen]);
    setHistorySans([]);
    setCurrentStep(0);
  };

  const taskFromReview = (m: ReviewedMistake): RetryTask => ({
    key: m.id,
    fenBefore: m.fenBefore,
    playedSan: m.playedSan,
    bestSan: m.bestSan,
    bestLineSan: m.bestLineSan,
    explanation: m.explanation,
    label: m.label,
    motif: m.motif,
    severity: m.severity,
    moveLabel: m.moveLabel,
    backRank: m.backRank,
  });

  const taskFromLog = (m: LoggedMistake): RetryTask => ({
    key: m.id,
    fenBefore: m.fenBefore,
    playedSan: m.playedSan,
    bestSan: m.bestSan,
    bestLineSan: m.bestSan ? [m.bestSan] : [],
    explanation: m.explanation,
    label: m.label,
    motif: m.motif,
    severity: m.severity,
    moveLabel: m.moveLabel,
    fromEarlierGame: { opponent: m.opponent, date: m.date },
  });

  const presentTask = (task: RetryTask, tasks: RetryTask[], index: number, earlier: RetryTask | null, log: LoggedMistake[]) => {
    showPosition(task.fenBefore);
    setIsFlipped(new Chess(task.fenBefore).turn() === 'b');
    setReview({
      phase: 'ready',
      tasks,
      index,
      earlier,
      step: 'try',
      similar: earlier ? [] : similarMistakes(log, task.motif, reviewStampRef.current),
      practice: practiceFor(task.motif, { backRank: task.backRank, max: 3 }),
    });
    const intro = earlier ? `This is from your game against ${earlier.fromEarlierGame?.opponent}.` : pick(coach.lines.mistake[task.severity]);
    say('exercise', `${intro} You played ${task.moveLabel} ${task.playedSan}. ${coach.lines.tryAgain}`, 'high');
  };

  const startReview = async (request: CoachReviewRequest) => {
    const run = ++reviewRunRef.current;
    setCurrentExercise(null);
    setCoachAdvice([]);
    setReview({ phase: 'analysing', done: 0, total: 0 });
    say('advice', coach.lines.reviewStart, 'high');
    try {
      const mistakes = await reviewGame(request.startFen, request.moves, request.playerColor, reviewSearch, {
        onProgress: (done, total) => {
          if (reviewRunRef.current === run) setReview({ phase: 'analysing', done, total });
        },
        isCancelled: () => reviewRunRef.current !== run,
      });
      if (reviewRunRef.current !== run) return;
      reviewStampRef.current = Date.now();
      const log = recordMistakes(accountId, mistakes, request.opponent, reviewStampRef.current);
      setMistakeLog(log);
      const tasks = mistakes.map(taskFromReview);
      if (tasks.length === 0) {
        setReview({ phase: 'ready', tasks, index: 0, earlier: null, step: 'try', similar: [], practice: [] });
        say('celebration', coach.lines.reviewClean, 'high');
        return;
      }
      say('advice', coach.lines.reviewSummary(tasks.length), 'high');
      // Give the summary a moment before the first position.
      lineTimerRef.current = setTimeout(() => {
        if (reviewRunRef.current === run) presentTask(tasks[0], tasks, 0, null, log);
      }, 1200);
    } catch {
      if (reviewRunRef.current === run) {
        setReview(null);
        say('warning', 'The engine could not review this game. Please try again.', 'high');
      }
    }
  };

  const closeReview = () => {
    reviewRunRef.current++;
    if (lineTimerRef.current) clearTimeout(lineTimerRef.current);
    setReview(null);
    setIsFlipped(false);
  };

  const reviewedRequestRef = useRef<string | null>(null);
  useEffect(() => {
    if (!reviewRequest || !autoReview || reviewedRequestRef.current === reviewRequest.id) return;
    reviewedRequestRef.current = reviewRequest.id;
    startReview(reviewRequest);
    // Start once per game handed over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewRequest?.id, autoReview]);

  const activeTask = review?.phase === 'ready' ? review.earlier ?? review.tasks[review.index] ?? null : null;

  const finishTask = (step: 'solved' | 'revealed') => {
    if (!activeTask || review?.phase !== 'ready') return;
    setReview({ ...review, step });
    const tip = coach.lines.motifTip[activeTask.motif];
    if (step === 'solved') say('praise', `${pick(coach.lines.retryRight)} ${activeTask.explanation} ${tip}`, 'high');
    else say('advice', `${coach.lines.reveal} ${activeTask.bestLineSan.join(' ')}. ${activeTask.explanation} ${tip}`, 'high');
  };

  const handleReviewMove = async (from: Square, to: Square, promotion?: PieceType) => {
    if (!activeTask || review?.phase !== 'ready' || review.step !== 'try') return;
    const applied = applyMove(analysisGame, from, to, promotion);
    if (!applied) return;
    const { next, move } = applied;
    soundManager.playMove();
    const task = activeTask;
    const accept = () => {
      pushPosition(next, move.san);
      finishTask('solved');
    };
    if (move.san === task.bestSan || (task.bestSan?.endsWith('#') && next.isCheckmate())) {
      accept();
      return;
    }
    if (move.san === task.playedSan) {
      say('warning', `That is the move from the game. ${coach.lines.retryWrong}`, 'medium', move.san);
      return;
    }
    // Another move can be just as good: compare it with the best move's evaluation.
    setReview({ ...review, step: 'checking' });
    try {
      const [bestEval, replyEval] = await Promise.all([evalFor(task.fenBefore), next.isGameOver() ? Promise.resolve(0) : evalFor(next.fen())]);
      const attemptEval = next.isCheckmate() ? 50 : -replyEval;
      const drop = winningChance(bestEval) - winningChance(attemptEval);
      if (drop < 3) {
        pushPosition(next, move.san);
        setReview(r => (r && r.phase === 'ready' ? { ...r, step: 'solved' } : r));
        say('praise', `${coach.lines.retryAlsoGood} ${task.explanation} ${coach.lines.motifTip[task.motif]}`, 'high', move.san);
        return;
      }
    } catch {
      // Without the engine only the best move counts.
    }
    setReview(r => (r && r.phase === 'ready' ? { ...r, step: 'try' } : r));
    say('warning', `${move.san} is not better. ${coach.lines.retryWrong}`, 'medium', move.san);
  };

  const replayBestLine = () => {
    if (!activeTask) return;
    if (lineTimerRef.current) clearTimeout(lineTimerRef.current);
    const start = new Chess(activeTask.fenBefore);
    const line = activeTask.bestLineSan.length ? activeTask.bestLineSan : activeTask.bestSan ? [activeTask.bestSan] : [];
    showPosition(start.fen());
    let fens = [start.fen()];
    let sans: string[] = [];
    const g = new Chess(start.fen());
    line.forEach((san, i) => {
      lineTimerRef.current = setTimeout(() => {
        try {
          const m = g.move(san);
          soundManager.playMove();
          fens = [...fens, g.fen()];
          sans = [...sans, m.san];
          setHistoryFens(fens);
          setHistorySans(sans);
          setCurrentStep(fens.length - 1);
          setAnalysisGame(new Chess(g.fen()));
        } catch {
          // Line ended.
        }
      }, 700 * (i + 1));
    });
  };

  const revealTask = () => {
    if (!activeTask) return;
    finishTask('revealed');
    replayBestLine();
  };

  const selectTask = (index: number) => {
    if (review?.phase !== 'ready' || index < 0 || index >= review.tasks.length) return;
    presentTask(review.tasks[index], review.tasks, index, null, mistakeLog);
  };

  const retryEarlier = (m: LoggedMistake) => {
    if (review?.phase !== 'ready') return;
    const task = taskFromLog(m);
    presentTask(task, review.tasks, review.index, task, mistakeLog);
  };

  const backToGameMistake = () => selectTask(review?.phase === 'ready' ? review.index : 0);

  const practiceFromReview = (ex: TrainingExercise) => {
    setIsFlipped(new Chess(ex.fen).turn() === 'b');
    startExercise(ex);
  };

  reviewActiveRef.current = review !== null;
  const commonMistakes = mistakeCounts(mistakeLog).slice(0, 3);

  const recommended = recommendNext(TRAINING_EXERCISES, memory, rating, Date.now(), currentExercise?.id);
  const visibleExercises = showAllExercises ? TRAINING_EXERCISES : TRAINING_EXERCISES.slice(0, 4);
  const remaining = TRAINING_EXERCISES.filter(e => !((memory.exercises[e.id]?.solved ?? 0) > 0)).length;

  // A pawn reaching the last rank asks which piece to promote to before the move is played.
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const handleBoardMove = (from: Square, to: Square) => {
    const piece = analysisGame.get(from);
    const promoting = piece?.type === 'p' && (to[1] === '8' || to[1] === '1');
    if (promoting) {
      if (analysisGame.moves({ square: from, verbose: true }).some(m => m.to === to)) setPendingPromotion({ from, to });
      return;
    }
    routeMove(from, to);
  };
  const routeMove = (from: Square, to: Square, promotion?: PieceType) => {
    if (currentExercise) handleExerciseMove(from, to, promotion);
    else if (activeTask && review?.phase === 'ready' && review.step !== 'solved' && review.step !== 'revealed') handleReviewMove(from, to, promotion);
    else handleAnalysisMove(from, to, promotion);
  };

  return (
    <PanelContainer className="coach-view flex flex-col lg:flex-row items-center lg:items-start justify-center gap-5">
      <div className="flex items-stretch justify-center gap-2 sm:gap-3 w-full lg:flex-1 board-fit board-fit--coach">
        {settings.showEvalBar && settings.boardView !== '3d' && (
          <div className="w-5 sm:w-8 shrink-0 flex glass-premium overflow-hidden !rounded-xl border-ui-line">
            <EvalBar score={evalScore} isFlipped={isFlipped} mateIn={evalMate} />
          </div>
        )}
        <ChessBoard
          game={analysisGame}
          isFlipped={isFlipped}
          boardTheme={settings.boardTheme}
          pieceTheme={settings.pieceTheme}
          showCoordinates={settings.showCoordinates}
          highlightLastMove={settings.highlightLastMove}
          showLegalMoves={settings.showLegalMoves}
          lastMove={null}
          onMove={handleBoardMove}
          hintSquares={currentExercise && hint ? hint.squares : undefined}
          showTerritory={settings.showTerritory}
          showWeather={settings.showWeather}
        />
      </div>

      <div className="coach-side w-full lg:w-96 flex flex-col gap-3">
        {onOpenAcademy && (
          <button
            type="button"
            onClick={onOpenAcademy}
            className="glass-card px-4 py-3 text-left flex items-center gap-3 hover:border-ui-accent-line-2"
            data-testid="open-academy"
          >
            <span className="text-2xl" aria-hidden>🎓</span>
            <span className="min-w-0">
              <span className="block font-bold text-sm">CHESKYS Academy</span>
              <span className="block text-xs opacity-70">Lessons, quizzes and KÛRO, level 0 to 10</span>
            </span>
          </button>
        )}
        <div className="glass-card p-4 shadow-xl space-y-3">
          <CoachStage
            coach={coach}
            onChangeCoach={changeCoach}
            speech={coachMessages[0] ? { id: coachMessages[0].id, type: coachMessages[0].type, text: coachMessages[0].content } : null}
            onPoke={pokeCoach}
            badge={
              <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
              coachProfile.strength === 'master' ? 'bg-ui-warning-soft text-ui-warning-text border border-ui-warning-line' :
              coachProfile.strength === 'expert' ? 'bg-ui-accent-soft text-ui-accent-text border border-ui-accent-line' :
              coachProfile.strength === 'advanced' ? 'bg-ui-accent-soft text-ui-accent-text border border-ui-accent-line' :
              coachProfile.strength === 'intermediate' ? 'bg-ui-success-soft text-ui-success-text border border-ui-success-line' :
              'bg-ui-success-soft text-ui-success-text border border-ui-success-line'
            }`}>
              {coachProfile.strength.charAt(0).toUpperCase() + coachProfile.strength.slice(1)}
            </span>
            }
          />

          {review ? (
            <ReviewPanel
              coach={coach}
              view={review}
              onSelect={selectTask}
              onReveal={revealTask}
              onRetryEarlier={retryEarlier}
              onBackToGame={backToGameMistake}
              onPractice={practiceFromReview}
              onReplayLine={replayBestLine}
              onClose={closeReview}
            />
          ) : reviewRequest && (
            <button
              type="button"
              onClick={() => startReview(reviewRequest)}
              className="w-full py-2.5 px-3 rounded-xl text-ui-text font-black text-[11px] uppercase tracking-wider transition-all hover:brightness-110 active:scale-[0.98] shadow-lg"
              style={{ background: coach.accent }}
            >
              Review your last game vs {reviewRequest.opponent}
            </button>
          )}

          {commonMistakes.length > 0 && !review && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-ui-text-2">Your most common mistakes:</span>
              {commonMistakes.map(c => (
                <span key={c.motif} className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-ui-warning-soft text-ui-warning-text border border-ui-warning-line">
                  {c.label} ×{c.count}
                </span>
              ))}
            </div>
          )}

          {currentExercise && (
            <div className="glass-card p-3 border border-ui-accent-line bg-ui-accent-soft">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-black text-ui-text uppercase tracking-wider truncate">{currentExercise.title}</span>
                <span className="text-[11px] text-ui-text-2 font-mono shrink-0">
                  move {Math.floor(currentExerciseStep / 2) + 1} / {Math.ceil(currentExercise.solution.length / 2)}
                </span>
              </div>
              <p className="text-xs text-ui-text-2 leading-relaxed mb-2">{currentExercise.description}</p>
              {hint && (
                <p className="text-xs leading-relaxed mb-2 flex items-start gap-1.5" style={{ color: 'var(--ds-text, #fff)' }} role="status" data-testid="exercise-hint">
                  <Lightbulb className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
                  <span><span className="sr-only">Hint {hint.level} of {HINT_LEVELS}: </span>{hint.text}</span>
                </p>
              )}
              <div className="flex gap-2">
                <button onClick={askForHint} disabled={currentExerciseStep % 2 === 1 || (hint?.level ?? 0) >= HINT_LEVELS} data-testid="exercise-hint-btn" className="flex-1 py-2 rounded-lg bg-ui-fill-2 hover:bg-ui-fill-3 disabled:opacity-40 disabled:cursor-not-allowed border border-ui-line text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5" aria-hidden /> Hint{hint ? ` ${hint.level}/${HINT_LEVELS}` : ''}
                </button>
                <button onClick={restartExercise} className="flex-1 py-2 rounded-lg bg-ui-fill-2 hover:bg-ui-fill-3 border border-ui-line text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" /> Restart
                </button>
                <button onClick={showSolution} className="flex-1 py-2 rounded-lg bg-ui-fill-2 hover:bg-ui-fill-3 border border-ui-line text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" /> Solution
                </button>
              </div>
            </div>
          )}

          {showCoachChat && coachMessages.length > 1 && (
            <div className="glass-card p-3 max-h-64 overflow-y-auto space-y-2" aria-live="polite">
              {coachMessages.slice(1, 10).map(msg => (
                <div
                  key={msg.id}
                  className={`flex gap-2 p-2 rounded-xl transition-all ${
                    msg.priority === 'high' ? 'bg-ui-accent-soft border border-ui-accent-line' :
                    msg.priority === 'medium' ? 'bg-ui-success-soft border border-ui-success-line' :
                    'bg-ui-fill border border-ui-line'
                  }`}
                >
                  <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${
                    msg.type === 'celebration' ? 'bg-ui-warning-soft text-ui-warning-text' :
                    msg.type === 'praise' ? 'bg-ui-success-soft text-ui-success-text' :
                    msg.type === 'warning' ? 'bg-ui-warning-soft text-ui-warning-text' :
                    msg.type === 'exercise' ? 'bg-ui-accent-soft text-ui-accent-text' :
                    'bg-ui-accent-soft text-ui-accent-text'
                  }`}>
                    {msg.type === 'celebration' && <Trophy className="w-3.5 h-3.5" />}
                    {msg.type === 'praise' && <Heart className="w-3.5 h-3.5" />}
                    {msg.type === 'warning' && <Zap className="w-3.5 h-3.5" />}
                    {msg.type === 'exercise' && <Target className="w-3.5 h-3.5" />}
                    {msg.type === 'advice' && <Lightbulb className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-ui-text leading-relaxed">{msg.content}</p>
                    <span className="text-[10px] text-ui-text-2 font-mono">{msg.timestamp.toLocaleTimeString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {coachAdvice.length > 0 && (
            <div className="glass-card p-3 space-y-2">
              <div className="flex items-center gap-2 mb-1">
                <Lightbulb className="w-4 h-4 text-ui-warning-text" />
                <span className="font-black text-xs text-ui-text uppercase tracking-wider">Coach Insights</span>
              </div>
              {coachAdvice.slice(0, 3).map(advice => (
                <div
                  key={advice.id}
                  className={`p-2.5 rounded-xl border transition-all ${
                    advice.priority === 'critical' ? 'bg-ui-danger-soft border-ui-danger-line' :
                    advice.priority === 'high' ? 'bg-ui-warning-soft border-ui-warning-line' :
                    advice.priority === 'medium' ? 'bg-ui-warning-soft border-ui-warning-line' :
                    'bg-ui-accent-soft border-ui-accent-line'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <div className={`flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center ${
                      advice.priority === 'critical' ? 'bg-ui-danger-soft text-ui-danger-text' :
                      advice.priority === 'high' ? 'bg-ui-warning-soft text-ui-warning-text' :
                      advice.priority === 'medium' ? 'bg-ui-warning-soft text-ui-warning-text' :
                      'bg-ui-accent-soft text-ui-accent-text'
                    }`}>
                      {advice.priority === 'critical' && <Zap className="w-3 h-3" />}
                      {advice.priority === 'high' && <Target className="w-3 h-3" />}
                      {advice.priority === 'medium' && <Lightbulb className="w-3 h-3" />}
                      {advice.priority === 'low' && <MessageSquare className="w-3 h-3" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-black text-ui-text uppercase tracking-wider mb-0.5">{advice.title}</p>
                      <p className="text-xs text-ui-text-2 leading-relaxed">{advice.description}</p>
                      {advice.move && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-ui-fill-2 text-[11px] font-mono font-black text-ui-warning-text">
                          {advice.move}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="glass-card p-3 space-y-2">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-ui-success-text" />
                <span className="font-black text-xs text-ui-text uppercase tracking-wider">Training</span>
              </div>
              <span className="text-[11px] text-ui-text-2 font-mono">{remaining === 0 ? 'All solved' : `${remaining} left of ${TRAINING_EXERCISES.length}`}</span>
            </div>
            <div className="space-y-1.5">
              {visibleExercises.map(ex => {
                const rec = memory.exercises[ex.id];
                const done = (rec?.solved ?? 0) > 0;
                const isNext = recommended?.id === ex.id;
                return (
                  <button
                    key={ex.id}
                    onClick={() => startExercise(ex)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                      currentExercise?.id === ex.id
                        ? 'bg-ui-accent-soft border-ui-accent-line text-ui-text'
                        : done
                          ? 'bg-ui-success-soft border-ui-success-line text-ui-success-text'
                          : 'bg-ui-fill border-ui-line hover:bg-ui-fill-2 hover:border-ui-line text-ui-text-2'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center ${
                          ex.difficulty === 'easy' ? 'bg-ui-success-soft text-ui-success-text' :
                          ex.difficulty === 'medium' ? 'bg-ui-warning-soft text-ui-warning-text' :
                          ex.difficulty === 'hard' ? 'bg-ui-warning-soft text-ui-warning-text' :
                          'bg-ui-danger-soft text-ui-danger-text'
                        }`}>
                          {ex.difficulty === 'easy' && <Sparkles className="w-3 h-3" />}
                          {ex.difficulty === 'medium' && <Target className="w-3 h-3" />}
                          {ex.difficulty === 'hard' && <Flame className="w-3 h-3" />}
                          {ex.difficulty === 'master' && <Award className="w-3 h-3" />}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-black text-ui-text truncate">{ex.title}</div>
                          <div className="text-[11px] text-ui-text-2 truncate">
                            {themeLabel(ex.theme)} · {ex.difficulty.charAt(0).toUpperCase() + ex.difficulty.slice(1)}
                            {rec?.bestTimeMs ? ` · best ${Math.max(1, Math.round(rec.bestTimeMs / 1000))}s` : ''}
                          </div>
                        </div>
                      </div>
                      {isNext && !currentExercise && <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full bg-ui-accent-soft text-ui-accent-text font-black">Next</span>}
                      {done && !isNext && <CheckCircle2 className="shrink-0 w-4 h-4 text-ui-success-text" aria-label="Solved" />}
                    </div>
                  </button>
                );
              })}
              <button
                onClick={() => setShowAllExercises(v => !v)}
                className="w-full py-2 px-3 rounded-xl bg-ui-accent text-ui-text font-black text-[11px] uppercase tracking-wider transition-all hover:brightness-110 active:scale-[0.98] flex items-center justify-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{showAllExercises ? 'Show Fewer' : `All Exercises (${TRAINING_EXERCISES.length})`}</span>
              </button>
            </div>
          </div>

          <div className="glass-card p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-xs text-ui-text uppercase tracking-wider">Progress</span>
              <span className="text-[11px] text-ui-text-2 font-mono">
                {coachProfile.sessions} session{coachProfile.sessions === 1 ? '' : 's'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2 rounded-xl bg-ui-fill border border-ui-line text-center">
                <div className="text-lg font-black text-ui-text">{coachProfile.rating}</div>
                <div className="text-[10px] text-ui-text-2 font-mono uppercase tracking-wider">Rating</div>
              </div>
              <div className="p-2 rounded-xl bg-ui-fill border border-ui-line text-center">
                <div className="text-lg font-black text-ui-success-text">{coachProfile.solved}</div>
                <div className="text-[10px] text-ui-text-2 font-mono uppercase tracking-wider">Solved</div>
              </div>
              <div className="p-2 rounded-xl bg-ui-fill border border-ui-line text-center" title="Change in success rate: your last 10 exercises compared with the 10 before">
                <div className="text-lg font-black text-ui-warning-text">
                  {coachProfile.improvementRate === null ? '—' : `${coachProfile.improvementRate > 0 ? '+' : ''}${coachProfile.improvementRate}%`}
                </div>
                <div className="text-[10px] text-ui-text-2 font-mono uppercase tracking-wider">Trend</div>
              </div>
              <div className="p-2 rounded-xl bg-ui-fill border border-ui-line text-center" title="How often your analysis moves match the engine's first choice">
                <div className="text-lg font-black text-ui-accent-text">{coachProfile.engineMatch === null ? '—' : `${coachProfile.engineMatch}%`}</div>
                <div className="text-[10px] text-ui-text-2 font-mono uppercase tracking-wider">Accuracy</div>
              </div>
            </div>
            {(coachProfile.weaknesses.length > 0 || coachProfile.strengths.length > 0) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {coachProfile.weaknesses.map(w => (
                  <span key={`w_${w}`} className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-ui-warning-soft text-ui-warning-text border border-ui-warning-line">Work on {themeLabel(w)}</span>
                ))}
                {coachProfile.strengths.map(s => (
                  <span key={`s_${s}`} className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-ui-success-soft text-ui-success-text border border-ui-success-line">Strong at {themeLabel(s)}</span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={startRecommended}
              disabled={!recommended}
              className="flex-1 min-w-0 py-2.5 px-3 rounded-xl bg-ui-success text-ui-text font-black text-[11px] uppercase tracking-wider transition-all hover:brightness-110 active:scale-[0.98] flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Target className="w-3.5 h-3.5" />
              <span className="truncate">{recommended ? `Train: ${recommended.title}` : 'Start Training'}</span>
            </button>
            <button
              onClick={() => setShowCoachChat(!showCoachChat)}
              aria-label={showCoachChat ? 'Hide coach messages' : 'Show coach messages'}
              className="px-3 py-2 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 border border-ui-line transition-all cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setShowFenModal(v => !v)}
              aria-label="Load a position from FEN"
              className="px-3 py-2 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 border border-ui-line transition-all cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
            </button>
          </div>

          {showFenModal && (
            <div className="glass-card p-3 space-y-2">
              <label htmlFor="coach-fen" className="text-[11px] font-black text-ui-text-2 uppercase tracking-wider">Analyse a position (FEN)</label>
              <input
                id="coach-fen"
                value={fenInput}
                onChange={e => setFenInput(e.target.value)}
                placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                className="w-full bg-ui-inset border border-ui-line rounded-lg py-2 px-3 text-ui-text text-xs font-mono focus:outline-none focus:border-ui-success-line"
              />
              <button onClick={handleLoadFen} className="w-full py-2 rounded-lg bg-ui-success hover:brightness-110 text-ui-text text-[11px] font-black uppercase tracking-wider">
                Load Position
              </button>
            </div>
          )}
        </div>
      </div>
      {pendingPromotion && (
        <PromotionModal
          color={analysisGame.turn() as PieceColor}
          pieceTheme={settings.pieceTheme}
          onSelect={piece => {
            const { from, to } = pendingPromotion;
            setPendingPromotion(null);
            routeMove(from, to, piece);
          }}
        />
      )}
    </PanelContainer>
  );
};

export type { CoachAdvice, TrainingExercise, CoachProfile, CoachMessage };
