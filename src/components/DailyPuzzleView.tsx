import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDialogRef } from '../system/useDialogRef';
import SideDot from './SideDot';
import { PanelContainer } from './PanelContainer';
import { Chess, Square } from 'chess.js';
import { AppSettings, PieceColor } from '../types/chess';
import {
  DailyPuzzleData,
  getTodayDateKey,
  getFormattedDate,
  getDailyPuzzleForDate,
  fetchLiveDailyPuzzle,
  loadDailyProgress,
  saveDailyProgress,
  getTimeUntilNextDailyPuzzle,
  getMonthlyCalendarDays,
  generateDailyShareText,
  difficultyBadgeClass,
  streakLabel,
} from '../utils/dailyPuzzles';
import { ChessBoard } from './ChessBoard';
import { soundManager } from '../utils/audio';
import { useAuth } from '../context/AuthContext';
import {
  Sun,
  Flame,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  Lightbulb,
  Share2,
  Check,
  RotateCcw,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Trophy,
  RefreshCw,
  Info,
  Award,
  Zap,
  HelpCircle,
  X
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { isCorrectPuzzleMove, isPuzzleFinished } from '../utils/puzzleCheck';
import { copyText } from '../utils/clipboard';

interface DailyPuzzleViewProps {
  settings: AppSettings;
  onNavigateMode?: (mode: 'ai' | 'puzzle' | 'analysis') => void;
}

export const DailyPuzzleView: React.FC<DailyPuzzleViewProps> = ({
  settings,
  onNavigateMode
}) => {
  const calendarDialogRef = useDialogRef(() => setIsCalendarOpen(false));
  const { user, profile, updateRespectMetrics } = useAuth();

  const todayKey = getTodayDateKey();
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [dailyPuzzle, setDailyPuzzle] = useState<DailyPuzzleData>(() => getDailyPuzzleForDate(todayKey));
  const [dailyProgress, setDailyProgress] = useState(() => loadDailyProgress(todayKey));
  const [isLoadingLive, setIsLoadingLive] = useState(false);

  // 24h Countdown Timer State
  const [timeUntilReset, setTimeUntilReset] = useState(getTimeUntilNextDailyPuzzle());

  // Interactive Chess State
  const [puzzleGame, setPuzzleGame] = useState<Chess>(() => new Chess(dailyPuzzle.fen));
  const [moveStep, setMoveStep] = useState(0);
  const [puzzleStatus, setPuzzleStatus] = useState<'playing' | 'correct' | 'wrong' | 'completed'>('playing');
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [showCelebrationBanner, setShowCelebrationBanner] = useState(false);

  // Month navigation for archive calendar
  const now = new Date();
  const [calendarYear, setCalendarYear] = useState(now.getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(now.getMonth());

  // 1-second interval to update 24-hour reset countdown
  useEffect(() => {
    const timer = setInterval(() => {
      const remaining = getTimeUntilNextDailyPuzzle();
      setTimeUntilReset(remaining);

      // If at 00:00:00 midnight, auto-refresh to today's new puzzle
      if (remaining.hours === 0 && remaining.minutes === 0 && remaining.seconds === 0) {
        const newTodayKey = getTodayDateKey();
        if (newTodayKey !== todayKey) {
          setSelectedDateKey(newTodayKey);
        }
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [todayKey]);

  // Load puzzle data whenever selectedDateKey changes
  useEffect(() => {
    let isMounted = true;

    const loadPuzzle = async () => {
      const localPuzzle = getDailyPuzzleForDate(selectedDateKey);
      setDailyPuzzle(localPuzzle);
      setPuzzleGame(new Chess(localPuzzle.fen));
      setMoveStep(0);
      setShowHint(false);
      setShowSolution(false);

      const progress = loadDailyProgress(selectedDateKey);
      setDailyProgress(progress);
      setPuzzleStatus(progress.solved ? 'completed' : 'playing');
      setShowCelebrationBanner(false);

      // Attempt online fetch if today's puzzle
      if (selectedDateKey === todayKey) {
        setIsLoadingLive(true);
        try {
          const liveData = await fetchLiveDailyPuzzle(todayKey);
          if (isMounted && liveData) {
            setDailyPuzzle(liveData);
            if (!progress.solved) {
              setPuzzleGame(new Chess(liveData.fen));
            }
          }
        } catch {
          // Keep local fallback
        } finally {
          if (isMounted) setIsLoadingLive(false);
        }
      }
    };

    loadPuzzle();

    return () => {
      isMounted = false;
    };
  }, [selectedDateKey, todayKey]);

  // Trigger a satisfying multi-wave celebration animation with Kurdish heraldic colors & stars
  const triggerCelebrationEffects = () => {
    try {
      // Wave 1: Central high-velocity golden burst
      confetti({
        particleCount: 80,
        spread: 90,
        startVelocity: 45,
        origin: { x: 0.5, y: 0.55 },
        colors: ['#F5C453', '#8C2425', '#52673A', '#FFFFFF', '#FFD700'],
        zIndex: 9999
      });

      // Wave 2: Left cannon burst with Emerald & Gold after 160ms
      setTimeout(() => {
        confetti({
          particleCount: 50,
          angle: 60,
          spread: 65,
          startVelocity: 50,
          origin: { x: 0.1, y: 0.7 },
          colors: ['#F5C453', '#52673A', '#8C2425', '#FFFFFF'],
          zIndex: 9999
        });
      }, 160);

      // Wave 3: Right cannon burst with Crimson & Gold after 320ms
      setTimeout(() => {
        confetti({
          particleCount: 50,
          angle: 120,
          spread: 65,
          startVelocity: 50,
          origin: { x: 0.9, y: 0.7 },
          colors: ['#F5C453', '#8C2425', '#52673A', '#FFFFFF'],
          zIndex: 9999
        });
      }, 320);

      // Wave 4: Shimmering golden star shower after 480ms
      setTimeout(() => {
        confetti({
          particleCount: 45,
          spread: 120,
          startVelocity: 24,
          decay: 0.93,
          scalar: 1.25,
          origin: { x: 0.5, y: 0.35 },
          colors: ['#FFD700', '#F5C453', '#FFF9E6', '#52673A'],
          shapes: ['circle'],
          zIndex: 9999
        });
      }, 480);
    } catch (err) {
      console.error('Confetti animation error:', err);
    }
  };

  const handlePuzzleMove = (from: Square, to: Square) => {
    if (puzzleStatus === 'completed' || puzzleStatus === 'wrong') return;

    try {
      // The opponent's reply is still being played: only the solver's moves count.
      if (puzzleGame.turn() !== dailyPuzzle.playerColor) return;

      // Validate move with chess.js
      const tempGame = new Chess(puzzleGame.fen());
      const move = tempGame.move({ from, to, promotion: 'q' });
      if (!move) return;

      const expectedMoveSan = dailyPuzzle.solutionMoves[moveStep];
      if (!expectedMoveSan) return;

      if (isCorrectPuzzleMove(puzzleGame.fen(), move, expectedMoveSan)) {
        // Player move is correct!
        const nextGame = new Chess(puzzleGame.fen());
        nextGame.move({ from, to, promotion: 'q' });
        setPuzzleGame(nextGame);
        soundManager.playMove();

        const nextStep = moveStep + 1;
        setMoveStep(nextStep);

        if (isPuzzleFinished(move, nextStep, dailyPuzzle.solutionMoves.length)) {
          // Solved entire puzzle correctly!
          setPuzzleStatus('completed');
          setShowCelebrationBanner(true);
          soundManager.playVictory();

          const updated = saveDailyProgress(selectedDateKey, true);
          setDailyProgress(updated);

          // Reward Respect points (+25 Respect). Rating is not changed by puzzles.
          if (updateRespectMetrics) {
            updateRespectMetrics({
              respectPoints: 25
            });
          }

          // Trigger multi-wave celebratory confetti
          triggerCelebrationEffects();
        } else {
          // Opponent automatically replies after short delay
          const opponentMoveSan = dailyPuzzle.solutionMoves[nextStep];
          setTimeout(() => {
            try {
              const oppGame = new Chess(nextGame.fen());
              oppGame.move(opponentMoveSan);
              setPuzzleGame(oppGame);
              soundManager.playMove();
              setMoveStep(nextStep + 1);
            } catch {
              // Ignore
            }
          }, 450);
        }
      } else {
        // Inaccurate move
        soundManager.playWrong();
        setPuzzleStatus('wrong');
      }
    } catch {
      // Illegal move
    }
  };

  const handleReset = () => {
    setPuzzleGame(new Chess(dailyPuzzle.fen));
    setMoveStep(0);
    setPuzzleStatus('playing');
    setShowHint(false);
    setShowSolution(false);
    setShowCelebrationBanner(false);
  };

  const handleShare = () => {
    const text = generateDailyShareText(dailyPuzzle, dailyProgress.streak || 1);
    if (navigator.clipboard) {
      void copyText(text);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    }
  };

  const calendarDays = getMonthlyCalendarDays(calendarYear, calendarMonth);
  const monthTitle = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
    new Date(calendarYear, calendarMonth, 1)
  );

  return (
    <PanelContainer>
      {/* 24-Hour Top Mission Banner */}
      <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-ui-accent-line shadow-2xl relative overflow-hidden bg-ui-panel ">
        {/* Kurdish Sun Glow Effect */}
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-ui-accent-soft rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 relative z-10">
          {/* Title & Brand */}
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl ui-icon-tile bg-ui-accent p-0.5 flex-shrink-0">
              <div className="w-full h-full bg-ui-panel rounded-[14px] flex items-center justify-center text-ui-accent-text">
                <Sun className="w-6 h-6 animate-spin-slow" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-2xl font-black font-heading text-ui-text tracking-tight">
                  Daily Puzzle
                </h1>
                <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-ui-accent-soft text-ui-accent-text border border-ui-accent-line uppercase tracking-wide">
                  New Every Day
                </span>
                {isLoadingLive && (
                  <span className="text-[10px] text-ui-success-text font-mono flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Loading...
                  </span>
                )}
              </div>
              <p className="text-xs text-ui-text-2 mt-0.5">
                A new puzzle every 24 hours. Solve it each day to keep your streak and earn Respect points.
              </p>
            </div>
          </div>

          {/* 24-Hour Countdown & Streak Metrics Pill */}
          <div className="flex items-center gap-2 sm:gap-3 w-full lg:w-auto justify-between lg:justify-end flex-wrap">
            {/* 24h Countdown Badge */}
            <div className="flex items-center gap-2 bg-ui-inset px-3.5 py-2 rounded-2xl border border-ui-line backdrop-blur-md">
              <Clock className="w-4 h-4 text-ui-accent-text animate-pulse" />
              <div>
                <div className="text-[10px] uppercase font-bold text-ui-text-2 leading-none">
                  Next Puzzle In
                </div>
                <div className="text-xs sm:text-sm font-mono font-black text-ui-text tracking-wide">
                  {timeUntilReset.formatted}
                </div>
              </div>
            </div>

            {/* Streak Counter */}
            <div className="flex items-center gap-2 bg-ui-warning-soft px-3.5 py-2 rounded-2xl border border-ui-warning-line text-ui-warning-text">
              <Flame className="w-4 h-4 text-ui-warning-text animate-pulse" />
              <div>
                <div className="text-[10px] uppercase font-bold text-ui-warning-text leading-none">
                  Daily Streak
                </div>
                <div className="text-xs sm:text-sm font-mono font-black text-ui-warning-text">
                  {dailyProgress.streak || (dailyProgress.solved ? 1 : 0)} Days
                </div>
              </div>
            </div>

            {/* Calendar / Archive Toggle */}
            <button
              onClick={() => setIsCalendarOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-ui-fill-2 hover:bg-ui-fill-3 border border-ui-line text-ui-text text-xs font-bold transition-all hover:scale-105 cursor-pointer shadow-sm"
              title="Open past puzzles calendar"
            >
              <Calendar className="w-4 h-4 text-ui-accent-text" />
              <span className="hidden sm:inline">Past Puzzles</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Tactical Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Interactive Board */}
        <div className="lg:col-span-7 flex flex-col items-center justify-center">
          <div className="cks-board-stage relative p-3 sm:p-4 rounded-3xl bg-ui-well border-2 border-ui-accent-line shadow-2xl w-full max-w-[560px] mx-auto">
            <ChessBoard
              game={puzzleGame}
              isFlipped={dailyPuzzle.playerColor === 'b'}
              boardTheme={settings.boardTheme}
              pieceTheme={settings.pieceTheme}
              showCoordinates={settings.showCoordinates}
              highlightLastMove={settings.highlightLastMove}
              showLegalMoves={settings.showLegalMoves}
              lastMove={null}
              onMove={handlePuzzleMove}
              disabled={puzzleStatus === 'completed'}
            />

            {/* Celebratory Victory Overlay directly triggered on puzzle solve */}
            {showCelebrationBanner && puzzleStatus === 'completed' && (
              <div className="absolute inset-2 sm:inset-3 rounded-2xl bg-ui-panel border-2 border-ui-accent-line-2 shadow-2xl z-30 p-4 flex flex-col items-center justify-center text-center animate-in zoom-in-90 fade-in duration-300">
                {/* Animated Kurdish Sun badge */}
                <div className="relative w-16 h-16 rounded-2xl bg-ui-accent p-0.5 mb-2.5">
                  <div className="w-full h-full bg-ui-panel rounded-[14px] flex items-center justify-center text-ui-accent-text">
                    <Sparkles className="w-8 h-8 animate-bounce" />
                  </div>
                </div>

                <span className="text-[10px] font-black uppercase tracking-widest text-ui-accent-text bg-ui-accent-soft px-2.5 py-0.5 rounded-full border border-ui-accent-line mb-1">
                  Solved
                </span>

                <h3 className="text-xl sm:text-2xl font-black font-heading text-ui-text tracking-tight">
                  Puzzle Solved!
                </h3>

                <p className="text-xs text-ui-text-2 max-w-xs mt-1 mb-3">
                  You found every correct move.
                </p>

                {/* Reward metrics badges */}
                <div className="flex items-center gap-2 mb-4 flex-wrap justify-center">
                  <div className="px-3 py-1 rounded-xl bg-ui-warning-soft border border-ui-warning-line text-ui-warning-text text-xs font-black flex items-center gap-1.5 shadow-sm">
                    <Award className="w-3.5 h-3.5 text-ui-warning-text" />
                    <span>+25 Respect</span>
                  </div>
                  <div className="px-3 py-1 rounded-xl bg-ui-success-soft border border-ui-success-line text-ui-success-text text-xs font-black flex items-center gap-1.5 shadow-sm">
                    <Trophy className="w-3.5 h-3.5 text-ui-success-text" />
                    <span>+15 Tactics Elo</span>
                  </div>
                  <div className="px-3 py-1 rounded-xl bg-ui-danger-soft border border-ui-danger-line text-ui-text text-xs font-black flex items-center gap-1.5 shadow-sm">
                    <Flame className="w-3.5 h-3.5 text-ui-warning-text animate-pulse" />
                    <span>{streakLabel(dailyProgress.streak || 1)}</span>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-2 w-full max-w-xs justify-center">
                  <button
                    onClick={triggerCelebrationEffects}
                    className="flex-1 py-2 px-3 rounded-xl bg-ui-accent hover:brightness-110 text-ui-text font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md hover:scale-105"
                    title="Show confetti again"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-ui-text" />
                    <span>Confetti</span>
                  </button>
                  <button
                    onClick={handleShare}
                    className="flex-1 py-2 px-3 rounded-xl bg-ui-success hover:brightness-110 border border-ui-success-line text-ui-text font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 text-ui-warning-text" /> : <Share2 className="w-3.5 h-3.5" />}
                    <span>{isCopied ? 'Copied!' : 'Share'}</span>
                  </button>
                  <button
                    onClick={() => setShowCelebrationBanner(false)}
                    className="py-2 px-3 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 border border-ui-line text-ui-text font-bold text-xs transition-all cursor-pointer"
                    title="Analyze this position"
                  >
                    Inspect
                  </button>
                </div>
              </div>
            )}

            {/* Move Instruction / Step Progress Chip */}
            <div className="cks-board-caption mt-3 px-4 py-2.5 rounded-2xl bg-ui-well backdrop-blur-md border border-ui-accent-line flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <SideDot color={dailyPuzzle.playerColor === 'w' ? 'w' : 'b'} />
                <span className="font-black text-ui-text">
                  {dailyPuzzle.playerColor === 'w' ? 'White to move and win' : 'Black to move and win'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-ui-text-2 font-mono text-[11px]">
                <span>
                  Step {Math.min(Math.floor(moveStep / 2) + 1, Math.ceil(dailyPuzzle.solutionMoves.length / 2))} /{' '}
                  {Math.ceil(dailyPuzzle.solutionMoves.length / 2)}
                </span>
                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.ceil(dailyPuzzle.solutionMoves.length / 2) }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`w-2 h-2 rounded-full transition-all ${
                        idx < Math.floor(moveStep / 2)
                          ? 'bg-ui-success'
                          : idx === Math.floor(moveStep / 2)
                          ? 'bg-ui-accent animate-ping'
                          : 'bg-ui-fill-3'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Mission Lore, Details, Feedback & Controls */}
        <div className="lg:col-span-5 space-y-4">
          <div className="glass-panel p-5 sm:p-6 rounded-3xl border border-ui-accent-line shadow-xl space-y-4 relative overflow-hidden">
            {/* Header Info: Date & Solved Status */}
            <div className="flex items-center justify-between pb-3 border-b border-ui-line">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-ui-accent-text" />
                <span className="text-xs font-black text-ui-text">{getFormattedDate(selectedDateKey)}</span>
                {selectedDateKey === todayKey && (
                  <span className="text-[10px] font-bold px-2 py-0.2 rounded-full bg-ui-success-soft text-ui-success-text border border-ui-success-line">
                    TODAY
                  </span>
                )}
              </div>

              {dailyProgress.solved ? (
                <div className="flex items-center gap-1.5 text-xs font-black text-ui-success-text bg-ui-inset px-2.5 py-1 rounded-full border border-ui-success-line shadow-sm">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Solved</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs font-bold text-ui-accent-text bg-ui-accent-soft px-2.5 py-1 rounded-full border border-ui-accent-line">
                  <Zap className="w-3.5 h-3.5 text-ui-accent-text" />
                  <span>Unsolved</span>
                </div>
              )}
            </div>

            {/* Badges & Difficulty */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-black border ${difficultyBadgeClass(dailyPuzzle.difficulty)}`}>
                {dailyPuzzle.difficulty} · {dailyPuzzle.rating} Elo
              </span>
              <span className="px-2.5 py-0.5 rounded-lg bg-ui-success-soft text-ui-success-text text-[11px] font-bold border border-ui-success-line shadow-sm">
                {dailyPuzzle.theme}
              </span>
              <span className="px-2.5 py-0.5 rounded-lg bg-ui-inset text-ui-text-2 text-[11px] font-mono border border-ui-line">
                +25 Respect
              </span>
            </div>

            {/* Title & Description */}
            <div>
              <h2 className="text-lg sm:text-xl font-black text-ui-text tracking-tight">{dailyPuzzle.title}</h2>
              <p className="text-xs text-ui-text-2 mt-1 leading-relaxed">{dailyPuzzle.description}</p>
            </div>

            {/* Peshmerga Lore / Zagros Backstory */}
            {dailyPuzzle.loreContext && (
              <div className="p-3.5 rounded-2xl bg-ui-fill border border-ui-accent-line text-xs text-ui-text-2 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-ui-accent-text">
                  <span>From the game</span>
                </div>
                <p className="text-[11px] leading-relaxed text-ui-text-2">{dailyPuzzle.loreContext}</p>
              </div>
            )}

            {/* Solved Victory Banner */}
            {puzzleStatus === 'completed' && (
              <div className="p-4 rounded-2xl bg-ui-panel border border-ui-success-line text-ui-success-text space-y-2 animate-in zoom-in-95 shadow-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-ui-success-text" />
                    <div>
                      <h4 className="font-black text-sm text-ui-text">Puzzle Solved!</h4>
                      <p className="text-[11px] text-ui-success-text">+25 Respect Points & +15 Tactics Rating awarded</p>
                    </div>
                  </div>
                  <button
                    onClick={handleShare}
                    className="px-3 py-1.5 rounded-xl bg-ui-success-soft hover:brightness-110 border border-ui-success-line text-ui-text font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 text-ui-warning-text" /> : <Share2 className="w-3.5 h-3.5" />}
                    <span>{isCopied ? 'Copied!' : 'Share'}</span>
                  </button>
                </div>

                {dailyPuzzle.solutionExplanation && (
                  <div className="pt-2 border-t border-ui-success-line text-[11px] text-ui-text leading-relaxed">
                    <strong className="text-ui-accent-text block mb-0.5">Explanation:</strong>
                    {dailyPuzzle.solutionExplanation}
                  </div>
                )}
              </div>
            )}

            {/* Inaccuracy Banner */}
            {puzzleStatus === 'wrong' && (
              <div className="p-3.5 rounded-2xl bg-ui-danger-soft border border-ui-danger-line text-ui-danger-text flex items-center gap-2.5 animate-in zoom-in-95">
                <XCircle className="w-5 h-5 text-ui-danger-text shrink-0" />
                <div className="text-xs">
                  <strong className="block font-bold">Wrong Move</strong>
                  <span>That was not the best move. Try again!</span>
                </div>
              </div>
            )}

            {/* Hint Box */}
            {showHint && !puzzleStatus.includes('completed') && (
              <div className="p-3.5 rounded-2xl bg-ui-warning-soft border border-ui-warning-line text-ui-warning-text text-xs space-y-1 animate-in fade-in">
                <div className="flex items-center gap-1.5 font-bold text-ui-warning-text">
                  <Lightbulb className="w-4 h-4 text-ui-warning-text" />
                  <span>Hint</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  {dailyPuzzle.tacticalTidbit || 'Look for checks, undefended pieces and a weak king.'}
                </p>
                <div className="pt-1 text-[11px] font-mono text-ui-warning-text">
                  Key move starts with piece: "
                  <strong className="text-ui-text font-bold">{dailyPuzzle.solutionMoves[moveStep]?.charAt(0)}</strong>"
                </div>
              </div>
            )}

            {/* Full Solution Breakdown Modal/Accordion */}
            {showSolution && (
              <div className="p-3.5 rounded-2xl bg-ui-inset border border-ui-accent-line text-ui-accent-text text-xs space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between font-bold text-ui-accent-text">
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-ui-accent-text" />
                    <span>Full Solution</span>
                  </span>
                  <button onClick={() => setShowSolution(false)} className="text-ui-text-2 hover:text-ui-text">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2 flex-wrap font-mono text-xs text-ui-text">
                  {dailyPuzzle.solutionMoves.map((m, i) => (
                    <span key={i} className="px-2 py-0.5 rounded-md bg-ui-inset border border-ui-line">
                      {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}
                      <strong className="text-ui-accent-text">{m}</strong>
                    </span>
                  ))}
                </div>
                {dailyPuzzle.solutionExplanation && (
                  <p className="text-[11px] text-ui-text-2 leading-relaxed pt-1">
                    {dailyPuzzle.solutionExplanation}
                  </p>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              {puzzleStatus === 'wrong' ? (
                <button
                  onClick={handleReset}
                  className="col-span-2 py-3 rounded-2xl bg-ui-accent text-ui-text font-black text-xs flex items-center justify-center gap-2 hover:scale-[1.01] transition-all cursor-pointer shadow-lg border border-ui-accent-line"
                >
                  <RotateCcw className="w-4 h-4 text-ui-accent-text" />
                  <span>Try Again</span>
                </button>
              ) : puzzleStatus === 'completed' ? (
                <>
                  <button
                    onClick={handleShare}
                    className="py-3 px-3 rounded-2xl bg-ui-success text-ui-text font-black text-xs flex items-center justify-center gap-1.5 hover:scale-[1.01] transition-all cursor-pointer shadow-md border border-ui-success-line"
                  >
                    {isCopied ? <Check className="w-4 h-4 text-ui-warning-text" /> : <Share2 className="w-4 h-4" />}
                    <span>{isCopied ? 'Copied!' : 'Share Result'}</span>
                  </button>
                  <button
                    onClick={() => setIsCalendarOpen(true)}
                    className="py-3 px-3 rounded-2xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text font-bold text-xs flex items-center justify-center gap-1.5 border border-ui-line transition-all cursor-pointer"
                  >
                    <Calendar className="w-4 h-4 text-ui-accent-text" />
                    <span>Past Puzzles</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => setShowHint(true)}
                    className="py-2.5 px-3 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text font-bold text-xs flex items-center justify-center gap-1.5 border border-ui-line transition-all cursor-pointer"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-ui-accent-text" />
                    <span>Hint</span>
                  </button>
                  <button
                    onClick={handleReset}
                    className="py-2.5 px-3 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text font-bold text-xs flex items-center justify-center gap-1.5 border border-ui-line transition-all cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-ui-text-2" />
                    <span>Reset Board</span>
                  </button>
                  <button
                    onClick={() => setShowSolution(prev => !prev)}
                    className="col-span-2 py-2 px-3 rounded-xl bg-ui-fill hover:bg-ui-fill-2 text-ui-text-2 hover:text-ui-text text-[11px] font-bold flex items-center justify-center gap-1 border border-ui-line transition-all cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-ui-accent-text" />
                    <span>{showSolution ? 'Hide Solution' : 'Show Solution'}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="glass-panel p-4 rounded-3xl border border-ui-line grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-2xl bg-ui-fill border border-ui-line">
              <div className="text-base sm:text-lg font-black text-ui-warning-text font-mono">
                {dailyProgress.streak || (dailyProgress.solved ? 1 : 0)}
              </div>
              <div className="text-[10px] text-ui-text-2 uppercase font-semibold">Active Streak</div>
            </div>

            <div className="p-2.5 rounded-2xl bg-ui-fill border border-ui-line">
              <div className="text-base sm:text-lg font-black text-ui-success-text font-mono">
                {dailyProgress.totalDailySolved}
              </div>
              <div className="text-[10px] text-ui-text-2 uppercase font-semibold">Total Solved</div>
            </div>

            <div className="p-2.5 rounded-2xl bg-ui-fill border border-ui-line">
              <div className="text-base sm:text-lg font-black text-ui-accent-text font-mono">
                {profile?.respectPoints ?? 100}
              </div>
              <div className="text-[10px] text-ui-text-2 uppercase font-semibold">Respect Points</div>
            </div>
          </div>
        </div>
      </div>

      {/* Daily Puzzle Archive Calendar Modal */}
      {isCalendarOpen && createPortal(
        <div ref={calendarDialogRef} className="fixed inset-0 z-50 flex items-center justify-center bg-ui-overlay backdrop-blur-md p-4 animate-in fade-in">
          <div className="relative glass-panel rounded-3xl p-5 sm:p-7 max-w-xl w-full border border-ui-accent-line shadow-2xl max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setIsCalendarOpen(false)}
              className="absolute top-4 right-4 text-ui-text-2 hover:text-ui-text p-2 rounded-xl hover:bg-ui-fill-2 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-ui-accent-soft text-ui-accent-text flex items-center justify-center border border-ui-accent-line">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xl font-heading font-black text-ui-text">Past Puzzles</h3>
                <p className="text-xs text-ui-text-2">Pick a day on the calendar to play its puzzle</p>
              </div>
            </div>

            {/* Month Selector Bar */}
            <div className="flex items-center justify-between bg-ui-inset p-2 rounded-2xl border border-ui-line mb-4">
              <button
                onClick={() => {
                  if (calendarMonth === 0) {
                    setCalendarMonth(11);
                    setCalendarYear(calendarYear - 1);
                  } else {
                    setCalendarMonth(calendarMonth - 1);
                  }
                }}
                aria-label="Previous month"
                className="p-2 rounded-xl hover:bg-ui-fill-2 text-ui-text transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-bold text-sm text-ui-text font-ui" data-testid="calendar-month">{monthTitle}</span>
              <button
                onClick={() => {
                  if (calendarMonth === 11) {
                    setCalendarMonth(0);
                    setCalendarYear(calendarYear + 1);
                  } else {
                    setCalendarMonth(calendarMonth + 1);
                  }
                }}
                aria-label="Next month"
                className="p-2 rounded-xl hover:bg-ui-fill-2 text-ui-text transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Calendar Days Grid */}
            <div className="grid grid-cols-7 gap-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                <div key={d} className="text-center text-[10px] font-bold text-ui-text-2 uppercase py-1">
                  {d}
                </div>
              ))}

              {calendarDays.map((day, index) => {
                const isSelected = selectedDateKey === day.dateKey;
                const isSolved = (dailyProgress.solvedDates || []).includes(day.dateKey);

                return (
                  <button
                    key={day.dateKey}
                    // The 1st starts under its own weekday.
                    style={index === 0 ? { gridColumnStart: new Date(calendarYear, calendarMonth, 1).getDay() + 1 } : undefined}
                    disabled={day.isFuture}
                    onClick={() => {
                      setSelectedDateKey(day.dateKey);
                      setIsCalendarOpen(false);
                    }}
                    className={`h-16 p-1.5 rounded-2xl border flex flex-col items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-ui-accent border-ui-accent-line-2 ring-2 ring-ui-accent-line-2 text-ui-text shadow-lg'
                        : day.isToday
                        ? 'bg-ui-warning-soft border-ui-warning-line text-ui-warning-text'
                        : isSolved
                        ? 'bg-ui-inset border-ui-success-line text-ui-success-text'
                        : day.isFuture
                        ? 'opacity-30 cursor-not-allowed border-ui-line bg-ui-inset text-ui-text-3'
                        : 'bg-ui-inset border-ui-line text-ui-text-2 hover:bg-ui-fill-2 hover:border-ui-accent-line'
                    }`}
                  >
                    <span className="text-xs font-bold font-mono">{day.dayNumber}</span>
                    <div>
                      {isSolved ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-ui-success-text" />
                      ) : day.isToday ? (
                        <Sun className="w-3.5 h-3.5 text-ui-accent-text animate-spin-slow" />
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-ui-fill-3 inline-block" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-ui-line flex items-center justify-between text-xs text-ui-text-2">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-ui-success-text" /> Solved
              </span>
              <span className="flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-ui-accent-text" /> Today's Puzzle
              </span>
              <span className="flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-ui-warning-text" /> Streak
              </span>
            </div>
          </div>
        </div>
      , document.body)}
    </PanelContainer>
  );
};
