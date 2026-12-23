import React, { useMemo } from 'react';
import { Chess } from 'chess.js';
import { ChessPiece } from './ChessPiece';
import type { PieceColor, PieceThemeId, PieceType } from '../types/chess';
import '../styles/home.css';

/** A small, static board for the daily puzzle and live game previews. */
export const MiniBoard: React.FC<{ fen: string; theme: PieceThemeId; flipped: boolean }> = ({ fen, theme, flipped }) => {
  const rows = useMemo(() => {
    try { return new Chess(fen).board(); } catch { return null; }
  }, [fen]);
  if (!rows) return <span className="home-mini home-mini--empty" aria-hidden />;
  const ordered = flipped ? [...rows].reverse().map(r => [...r].reverse()) : rows;
  return (
    <span className="home-mini" aria-hidden>
      {ordered.flatMap((row, r) => row.map((sq, c) => (
        <span key={`${r}-${c}`} className={(r + c) % 2 === 0 ? 'is-light' : 'is-dark'}>
          {sq && <ChessPiece type={sq.type as PieceType} color={sq.color as PieceColor} theme={theme} />}
        </span>
      )))}
    </span>
  );
};
