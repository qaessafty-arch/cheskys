import React, { useState, useEffect } from 'react';
import { Chess, Move, Square } from 'chess.js';
import { motion, AnimatePresence } from 'motion/react';
import { AppSettings } from '../types/chess';
import { ChessBoard } from './ChessBoard';
import { soundManager } from '../utils/audio';
import { EXTENDED_PUZZLES, TacticalTheme, DifficultyLevel, getRandomPuzzle, ExtendedPuzzle, PRACTICE_CATEGORIES } from '../utils/puzzleDatabase';
import { PanelContainer } from './PanelContainer';
import { Trophy, Flame, Target, Clock, ArrowRight, RotateCcw, CheckCircle2, XCircle, Lightbulb } from 'lucide-react';
import confetti from 'canvas-confetti';
import { isCorrectPuzzleMove, isPuzzleFinished } from '../utils/puzzleCheck';

interface PuzzlePracticeProps {
  settings: AppSettings;
  onNavigateHome: () => void;
}

export const PuzzlePractice: React.FC<PuzzlePracticeProps> = ({ settings, onNavigateHome }) => {
  const [selectedCategory, setSelectedCategory] = useState<TacticalTheme | 'All'>('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyLevel | 'Any'>('Any');
  
  const [currentPuzzle, setCurrentPuzzle] = useState<ExtendedPuzzle | null>(null);
  const [game, setGame] = useState<Chess | null>(null);
  const [moveStep, setMoveStep] = useState(0);
  
  // Stats
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [solved, setSolved] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [rating, setRating] = useState(1200);
  
  // Puzzle State
  const [puzzleState, setPuzzleState] = useState<'playing' | 'correct' | 'incorrect'>('playing');
  const [startTime, setStartTime] = useState(0);
  const [timeTaken, setTimeTaken] = useState(0);
  
  const loadNextPuzzle = () => {
    const diff = selectedDifficulty === 'Any' ? undefined : selectedDifficulty;
    const next = getRandomPuzzle(selectedCategory, diff);
    setCurrentPuzzle(next);
    setGame(new Chess(next.fen));
    setMoveStep(0);
    setPuzzleState('playing');
    setStartTime(Date.now());
  };

  useEffect(() => {
    loadNextPuzzle();
  }, [selectedCategory, selectedDifficulty]);

  const handleMove = (source: Square, target: Square, promotion?: string) => {
    if (puzzleState !== 'playing' || !currentPuzzle || !game) return false;

    // The opponent's reply is still being played: only the solver's moves count.
    if (game.turn() !== currentPuzzle.playerColor) return false;

    const gameCopy = new Chess(game.fen());
    try {
      const move = gameCopy.move({ from: source, to: target, promotion: promotion || 'q' });
      if (!move) return false;

      const expectedMoveSan = currentPuzzle.solutionMoves[moveStep];
      
      if (isCorrectPuzzleMove(game.fen(), move, expectedMoveSan)) {
        // Correct Move
        setGame(gameCopy);
        soundManager.playMove();
        
        if (isPuzzleFinished(move, moveStep + 1, currentPuzzle.solutionMoves.length)) {
          // Solved completely
          const timeMs = Date.now() - startTime;
          setTimeTaken(timeMs / 1000);
          setPuzzleState('correct');
          soundManager.playCorrect();
          confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
          
          setStreak(s => {
            const newStreak = s + 1;
            setMaxStreak(m => Math.max(m, newStreak));
            return newStreak;
          });
          setSolved(s => s + 1);
          setAttempts(a => a + 1);
          
          // Basic Elo calculation logic (placeholder)
          const ratingDiff = currentPuzzle.rating - rating;
          const kFactor = 32;
          const expectedScore = 1 / (1 + Math.pow(10, ratingDiff / 400));
          setRating(Math.round(rating + kFactor * (1 - expectedScore)));
          
        } else {
          // Auto-play the opponent's scripted reply so the player only moves their own side
          const replyGame = new Chess(gameCopy.fen());
          replyGame.move(currentPuzzle.solutionMoves[moveStep + 1]);
          setMoveStep(s => s + 2);
          setTimeout(() => {
            setGame(prev => (prev === gameCopy ? replyGame : prev));
            soundManager.playMove();
          }, 400);
        }
        return true;
      } else {
        // Incorrect Move
        setPuzzleState('incorrect');
        soundManager.playWrong();
        setStreak(0);
        setAttempts(a => a + 1);
        
        // Basic Elo penalty
        const ratingDiff = currentPuzzle.rating - rating;
        const kFactor = 32;
        const expectedScore = 1 / (1 + Math.pow(10, ratingDiff / 400));
        setRating(Math.max(400, Math.round(rating + kFactor * (0 - expectedScore))));
        return false;
      }
    } catch {
      return false;
    }
  };

  if (!currentPuzzle || !game) return null;

  return (
    <div className="w-full h-full md:max-h-[100dvh] flex flex-col md:flex-row text-ui-text overflow-x-hidden md:overflow-hidden p-2 md:p-6 gap-6 relative">
      
      {/* Left Column: Stats & Controls */}
      <div className="w-full md:w-[320px] flex flex-col gap-4 z-10 shrink-0">
        
        {/* Header */}
        <PanelContainer className="p-4 flex flex-col gap-2">
          <div className="flex justify-between items-center">
            <h1 className="text-xl font-black text-ui-text flex items-center gap-2">
              <Target className="w-5 h-5 text-ui-success-text" />
              Tactics Trainer
            </h1>
          </div>
          <p className="text-xs text-ui-text-2 font-bold uppercase tracking-wider">
            Puzzle Rating: <span className="text-ui-success-text text-sm">{rating}</span>
          </p>
        </PanelContainer>

        {/* Stats Panel */}
        <PanelContainer className="p-4 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-ui-fill rounded-xl p-3 flex flex-col gap-1 border border-ui-line">
              <div className="flex items-center justify-between">
                <Flame className={`w-4 h-4 ${streak > 2 ? 'text-ui-warning-text' : 'text-ui-text-3'}`} />
                <span className="text-lg font-black">{streak}</span>
              </div>
              <span className="text-[10px] text-ui-text-2 font-bold uppercase tracking-wider">Streak</span>
            </div>
            
            <div className="bg-ui-fill rounded-xl p-3 flex flex-col gap-1 border border-ui-line">
              <div className="flex items-center justify-between">
                <Trophy className="w-4 h-4 text-ui-success-text" />
                <span className="text-lg font-black">{solved}/{attempts}</span>
              </div>
              <span className="text-[10px] text-ui-text-2 font-bold uppercase tracking-wider">Solved</span>
            </div>
          </div>
          
          <div className="w-full h-2 bg-ui-fill rounded-full overflow-hidden">
            <motion.div 
              className="h-full bg-ui-success"
              initial={{ width: 0 }}
              animate={{ width: attempts > 0 ? `${(solved / attempts) * 100}%` : '0%' }}
              transition={{ duration: 0.5 }}
            />
          </div>
          <p className="text-right text-xs text-ui-text-2 font-bold">Accuracy: {attempts > 0 ? Math.round((solved / attempts) * 100) : 0}%</p>
        </PanelContainer>

        {/* Puzzle Info */}
        <PanelContainer className="p-4 flex flex-col gap-3 flex-1 overflow-y-auto">
          <h2 className="text-sm font-black uppercase tracking-wider text-ui-text-2 border-b border-ui-line pb-2">
            Current Puzzle
          </h2>
          <div className="space-y-2 text-sm text-ui-text-2">
            <div className="flex justify-between">
              <span className="text-ui-text-3">Theme:</span>
              <span className="font-bold text-ui-text">{currentPuzzle.theme}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ui-text-3">Difficulty:</span>
              <span className={`font-bold ${
                currentPuzzle.level === 'Beginner' ? 'text-ui-success-text' :
                currentPuzzle.level === 'Intermediate' ? 'text-ui-accent-text' :
                currentPuzzle.level === 'Advanced' ? 'text-ui-warning-text' : 'text-ui-danger-text'
              }`}>{currentPuzzle.level}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ui-text-3">Target Rating:</span>
              <span className="font-bold text-ui-text">{currentPuzzle.rating}</span>
            </div>
            <p className="text-xs text-ui-text-2 mt-2 bg-ui-fill p-2 rounded-lg italic">
              "{currentPuzzle.description}"
            </p>
          </div>

          <div className="mt-4 pt-4 border-t border-ui-line space-y-3">
            <label className="text-xs font-bold text-ui-text-2 uppercase tracking-wider block">Change Category</label>
            <select
              aria-label="Change category"
              className="w-full bg-ui-inset border border-ui-line rounded-lg p-2 text-sm text-ui-text focus:outline-none focus:border-ui-success-line"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as any)}
            >
              <option value="All">All Categories (Mixed)</option>
              {PRACTICE_CATEGORIES.map(category => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </div>
        </PanelContainer>

      </div>

      {/* Right Column: Board & Feedback */}
      <div className="flex-1 flex flex-col items-center justify-center gap-6 z-10 max-h-full">
        
        {/* Status Banner */}
        <AnimatePresence mode="wait">
          {puzzleState === 'correct' && (
            <motion.div 
              initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }}
              className="w-full max-w-[600px] bg-ui-success-soft border border-ui-success-line rounded-2xl p-4 flex items-center justify-between "
            >
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-ui-success-text" />
                <div>
                  <h3 className="font-black text-ui-success-text">Puzzle Solved!</h3>
                  <p className="text-xs text-ui-success-text">Time: {timeTaken.toFixed(1)}s • Streak: {streak} 🔥</p>
                </div>
              </div>
              <button 
                onClick={loadNextPuzzle}
                className="px-4 py-2 bg-ui-success hover:brightness-110 text-ui-text font-bold rounded-xl shadow-lg transition-colors flex items-center gap-2 text-sm"
              >
                Next Puzzle <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>
          )}
          
          {puzzleState === 'incorrect' && (
            <motion.div 
              initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }}
              className="w-full max-w-[600px] bg-ui-danger-soft border border-ui-danger-line rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 "
            >
              <div className="flex items-center gap-3">
                <XCircle className="w-6 h-6 text-ui-danger-text" />
                <div>
                  <h3 className="font-black text-ui-danger-text">Incorrect Move</h3>
                  <p className="text-xs text-ui-text-2">That was not the best continuation.</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => {
                    setGame(new Chess(currentPuzzle.fen));
                    setMoveStep(0);
                    setPuzzleState('playing');
                  }}
                  className="px-4 py-2 bg-ui-fill hover:bg-ui-fill-2 border border-ui-line text-ui-text font-bold rounded-xl transition-colors flex items-center gap-2 text-sm"
                >
                  <RotateCcw className="w-4 h-4" /> Retry
                </button>
                <button 
                  onClick={loadNextPuzzle}
                  className="px-4 py-2 bg-ui-danger hover:brightness-110 text-ui-text font-bold rounded-xl transition-colors flex items-center gap-2 text-sm"
                >
                  Skip <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* The Board, with the turn badge above it so it never covers a piece */}
        <div className="w-full max-w-[60vh] flex flex-col items-center gap-3">
          <div
            className={`bg-ui-inset backdrop-blur-md px-3 py-1.5 rounded-full border border-ui-line text-xs font-bold flex items-center gap-2 text-ui-success-text shadow-xl ${puzzleState === 'playing' ? '' : 'invisible'}`}
            aria-hidden={puzzleState !== 'playing'}
          >
            Your Turn ({currentPuzzle.playerColor === 'w' ? 'White' : 'Black'})
          </div>
          {/* No fixed aspect ratio here: ChessBoard renders the 2D/3D toggle above the square board,
              and a square wrapper with overflow-hidden clipped the bottom rank. */}
          <div className="w-full shadow-2xl relative rounded-xl overflow-hidden ring-1 ring-ui-line">
            <ChessBoard 
              game={game}
              isFlipped={currentPuzzle.playerColor === 'b'}
              boardTheme={settings.boardTheme}
              pieceTheme={settings.pieceTheme}
              showCoordinates={settings.showCoordinates}
              highlightLastMove={settings.highlightLastMove}
              showLegalMoves={settings.showLegalMoves}
              onMove={handleMove}
              disabled={puzzleState !== 'playing'}
            />
          </div>
        </div>

      </div>
    </div>
  );
};
