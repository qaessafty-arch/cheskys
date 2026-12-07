// Connects a game screen to the ChessEventManager: feeds it the real game (each position chess.js
// accepted and each recorded result) and tells the screen when its result panel may appear.
// Nothing here changes the game or delays a move, a clock or a server write: the panel only waits
// for the cinematic to finish (or for Skip), and the result is recorded before it starts.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Chess } from 'chess.js';
import { chessEvents, type GameContext } from './manager';
import type { RecordedResult } from './detect';
import type { AppSettings } from '../types/chess';

/** Applies the player's animation and sound settings to the manager. Mount once, at the app root. */
export function useFxSettingsSync(settings: AppSettings) {
  useEffect(() => {
    chessEvents.configure({
      animations: settings.fxAnimations !== false,
      cinematic: settings.fxCinematic !== false,
      captures: settings.fxCaptures !== false,
      victory: settings.fxVictory !== false,
      themeEffects: settings.fxThemeEffects !== false,
      checkmateStyle: settings.checkmateStyle ?? 'random',
      intensity: settings.fxAnimIntensity ?? 'balanced',
      boardTheme: settings.boardTheme,
      eventVolumes: settings.fxEventVolumes,
    });
  }, [settings.fxAnimations, settings.fxCinematic, settings.fxCaptures, settings.fxVictory, settings.fxThemeEffects,
      settings.checkmateStyle, settings.fxAnimIntensity, settings.boardTheme, settings.fxEventVolumes]);
}

const resultKey = (r: RecordedResult | null | undefined) => r ? `${r.winner ?? ''}|${r.reason ?? ''}|${r.status ?? ''}` : '';

interface FeedOptions {
  /** Off: positions are only recorded (no events), e.g. while another mode uses the same board. */
  enabled: boolean;
  result?: RecordedResult | null;
  /** Read when a result arrives, so it carries the rating change recorded for it. */
  context?: () => GameContext;
}

/**
 * Feeds `game` and `result` to the manager under `feed`. Returns whether the result panel may
 * show: false from the moment a result arrives until its cinematic has finished.
 */
export function useChessEventFeed(feed: string, game: Chess, fen: string, { enabled, result, context }: FeedOptions) {
  const gameRef = useRef(game);
  gameRef.current = game;
  const contextRef = useRef(context);
  contextRef.current = context;

  useEffect(() => {
    if (!enabled) { chessEvents.silence(feed, gameRef.current); return; }
    if (contextRef.current) chessEvents.setGameContext(contextRef.current());
    chessEvents.ingestGame(feed, gameRef.current);
  }, [feed, fen, enabled]);

  const key = resultKey(result);
  const [readyFor, setReadyFor] = useState('');
  useEffect(() => {
    if (!key || !result) return;
    if (enabled) {
      if (contextRef.current) chessEvents.setGameContext(contextRef.current());
      chessEvents.ingestResult(result, gameRef.current);
    }
    if (!chessEvents.busy) { setReadyFor(key); return; }
    const off = chessEvents.subscribeBusy(b => { if (!b) setReadyFor(key); });
    // Settles even if the busy signal was missed (the cinematic ends on a timer anyway).
    if (!chessEvents.busy) setReadyFor(key);
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return !key || readyFor === key;
}

/** Whether a cinematic is playing now. */
export function useFxBusy() {
  return useSyncExternalStore(
    cb => chessEvents.subscribeBusy(cb),
    () => chessEvents.busy,
    () => false,
  );
}
