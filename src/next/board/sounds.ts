import { useEffect, useRef } from 'react';
import { Chess } from 'chess.js';
import { chessSound, type FxSoundId } from '../../fx/sound';
import { useBoardView } from '../arena/settings';
import { worldById } from '../arena/worlds';

const TAKEN: Record<string, FxSoundId> = { p: 'capture_pawn', n: 'capture_knight', b: 'capture_bishop', r: 'capture_rook', q: 'capture_queen' };

/** What a move sounds like: the most important thing about it. */
export function soundOf(before: string, san: string): FxSoundId {
  try {
    const game = new Chess(before), m = game.move(san);
    if (game.isCheckmate()) return 'checkmate';
    if (game.isDraw()) return 'draw';
    if (game.inCheck()) return 'check';
    if (m.promotion) return 'promotion';
    if (m.flags.includes('e')) return 'en_passant';
    if (m.captured) return TAKEN[m.captured];
    if (/[kq]/.test(m.flags)) return 'castling';
  } catch { /* a move from elsewhere in the game: a plain sound */ }
  return 'move';
}

/** Plays a move's sound, in the voice of the world on show, as it arrives. Not for moves already there. */
export function useMoveSounds(fen: string, moves: string[], ready = true) {
  const { mode, world } = useBoardView();
  const heard = useRef<{ fen: string; count: number } | null>(null);
  useEffect(() => { chessSound.setPack(mode === '3d' ? worldById(world).sound : 'standard'); }, [mode, world]);
  useEffect(() => {
    if (!ready) return;
    const before = heard.current;
    if (before && moves.length === before.count + 1) chessSound.play(soundOf(before.fen, moves[moves.length - 1]));
    heard.current = { fen, count: moves.length };
  }, [fen, moves, ready]);
}
