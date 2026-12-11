import React, { useMemo } from 'react';
import { Chess, type Square } from 'chess.js';
import { ChessBoard } from '../ChessBoard';
import type { AppSettings } from '../../types/chess';

interface AcademyBoardProps {
  fen: string;
  settings: AppSettings;
  /** Called with a move in UCI; return whether it was accepted. Omit for a board to look at. */
  onMove?: (uci: string) => boolean;
  lastMove?: { from: string; to: string } | null;
  marks?: string[];
  flipped?: boolean;
  /** The colour of hints and highlights (an equipped board ink). */
  ink: string;
  label: string;
}

/**
 * The learning board: the app's own board (2D, or 3D with its switch above the board), showing
 * the learner's chosen board and pieces. Pawns reaching the last rank become queens.
 */
export const AcademyBoard: React.FC<AcademyBoardProps> = ({ fen, settings, onMove, lastMove = null, marks, flipped = false, ink, label }) => {
  const game = useMemo(() => new Chess(fen), [fen]);
  const handleMove = (from: Square, to: Square) => {
    if (!onMove) return false;
    const piece = game.get(from);
    const promotes = piece?.type === 'p' && (to[1] === '8' || to[1] === '1');
    return onMove(`${from}${to}${promotes ? 'q' : ''}`);
  };
  return (
    <section aria-label={label} className="w-full" style={{ ['--ds-focus' as string]: ink } as React.CSSProperties}>
      <ChessBoard
        game={game}
        isFlipped={flipped}
        boardTheme={settings.boardTheme}
        pieceTheme={settings.pieceTheme}
        whitePieceTheme={settings.whitePieceTheme}
        blackPieceTheme={settings.blackPieceTheme}
        showCoordinates
        highlightLastMove
        showLegalMoves={settings.showLegalMoves}
        lastMove={lastMove}
        onMove={handleMove}
        disabled={!onMove}
        hintSquares={marks && marks.length ? marks : undefined}
      />
    </section>
  );
};
