import { useEffect, useMemo, useRef, useState } from 'react';
import { reviewGame, type ReviewedMistake } from '../../coach/review';
import { recordMistakes } from '../../coach/mistakeLog';
import { engine } from '../../engine/client';
import { logCompletedGame } from '../../services/loggingService';
import { botById, type Bot } from './cast';
import { START_FEN, boardOf, logOf, momentOf, newGame, outcomeOf, savedBotGame, takeBack, uciOf, type BotGame } from './game';

/** Enough to see a lost piece or a short mate, without a wait after every move. */
const COACH = { depth: 9, timeMs: 350 };

export function useBotGame(userId: string | undefined, memory: string) {
  const [g, setG] = useState<BotGame | null>(() => savedBotGame.get());
  const [warning, setWarning] = useState<ReviewedMistake | null>(null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState('');
  /** The move the coach has already looked at: a game that is opened again is not judged twice. */
  const judged = useRef(g ? g.uci.join() : '');
  const wasOver = useRef(!!g && !!outcomeOf(g));
  const board = useMemo(() => (g ? boardOf(g) : null), [g]);
  const end = g && board ? outcomeOf(g, board) : null;
  const bot: Bot | null = g ? botById(g.bot) : null;
  const mine = !!g && !!board && !end && board.turn() === g.side;

  useEffect(() => { if (g) savedBotGame.set(g); }, [g]);
  useEffect(() => {
    if (!g || !bot || !board) return;
    const m = momentOf(g, board);
    if (m) setSaid(bot.says[m]);
  }, [g, bot, board]);

  // The coach looks at the move first, then the bot answers. Both use the engine, one after the other.
  useEffect(() => {
    if (!g || !board || !bot || end || mine || warning) return;
    let here = true;
    const answer = async () => {
      const key = g.uci.join(), last = board.history({ verbose: true }).at(-1);
      if (g.coach && last && last.color === g.side && judged.current !== key) {
        setChecking(true);
        const found = await reviewGame(last.before, [last.san], g.side, fen => engine.search({ fen }, COACH)).catch(() => []);
        if (!here) return;
        setChecking(false); judged.current = key;
        if (found.length) { recordMistakes(memory, found, bot.name); setWarning(found[0]); return; }
      }
      const started = performance.now(), r = await engine.botMove({ fen: START_FEN, moves: g.uci }, g.bot);
      // An answer that comes at once feels like a machine; a short pause also lets the last move be seen.
      await new Promise(done => setTimeout(done, Math.max(0, 650 - (performance.now() - started))));
      if (here && r.bestMove) setG(now => (now === g ? { ...g, uci: [...g.uci, r.bestMove!] } : now));
    };
    setFailed(false);
    answer().catch(() => { if (here) { setChecking(false); setFailed(true); } });
    return () => { here = false; setChecking(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, warning]);

  // Added to the history once, when it ends here.
  useEffect(() => {
    if (!g || !bot || !end || wasOver.current) return;
    wasOver.current = true;
    if (g.uci.length > 1) void logCompletedGame({ ...logOf(g, bot, end), userId });
  }, [end, g, bot, userId]);

  return {
    game: g, bot, board, end, mine, said, checking, warning, failed,
    move(from: string, to: string, promotion?: string) { if (!g || !board || !mine) return; try { const m = board.move({ from, to, promotion }); board.undo(); setG({ ...g, uci: [...g.uci, uciOf(m)] }); } catch { /* not legal: the board does not offer it */ } },
    takeBack() { if (g && !end) { judged.current = ''; setWarning(null); setG(takeBack(g)); } },
    playOn() { setWarning(null); },
    resign() { if (g && !end) { setWarning(null); setG({ ...g, resigned: true }); } },
    again() { if (g) { wasOver.current = false; judged.current = ''; setWarning(null); setG(newGame(g.bot, g.side === 'w' ? 'b' : 'w', g.coach)); } },
    setCoach(coach: boolean) { if (g) { if (!coach) setWarning(null); setG({ ...g, coach }); } },
    helped() { setG(now => now && { ...now, help: now.help + 1 }); },
    retry() { if (g) setG({ ...g }); },
  };
}
