import { useCallback, useEffect, useRef, useState } from 'react';
import { listenToOnlineMatchSession } from '../../services/onlineMatchService';
import { socketService } from '../../utils/socket';
import { resolveSeat, type Seat } from '../../utils/seat';
import { START, applyMove, fromClock, fromJoined, fromMoveMade, fromRecord, isLive, turnOf, type MatchState } from './matchState';

export interface RatingResult { white: { ratingDelta: number; newRating: number }; black: { ratingDelta: number; newRating: number } }

/** How long the record may take before the page says the game was not found. */
const FIND_MS = 8000;

/**
 * One online game. The saved record says who plays and how it stands; the game server sends moves
 * and clocks. Every request goes to the server, which decides; this never writes a result.
 */
export function useMatch(matchId: string, uid: string, watching: boolean) {
  const [state, setState] = useState<MatchState>(START);
  const [missing, setMissing] = useState(false);
  const [opponentHere, setOpponentHere] = useState(true);
  const [rating, setRating] = useState<RatingResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    setState(START); setMissing(false); setOpponentHere(true); setRating(null); setNotice(null);
    const socket = socketService.connect(uid);
    const join = () => socket.emit('join_match', { matchId, uid, ...(latest.current.record ? { session: latest.current.record } : {}) });
    const mine = (d: any) => !d?.matchId || d.matchId === matchId;
    let seats = '';

    const on: Record<string, (d?: any) => void> = {
      connect: join,
      match_joined: d => { if (mine(d)) setState(s => fromJoined(s, d, Date.now())); },
      move_made: d => { if (mine(d)) { setNotice(null); setState(s => fromMoveMade(s, d, Date.now())); } },
      clock_sync: d => setState(s => fromClock(s, d, Date.now())),
      // The board showed the move before the server checked it: ask for the real position.
      move_rejected: () => { setNotice('That move was not accepted.'); join(); },
      draw_declined: () => setNotice('Your draw offer was declined.'),
      rematch_declined: () => setNotice('Your rematch offer was declined.'),
      rematch_started: () => { setRating(null); setNotice(null); },
      opponentDisconnected: () => setOpponentHere(false),
      opponentReconnected: () => setOpponentHere(true),
      rating_saved: d => { if (d?.matchId === matchId && d.white && d.black) setRating({ white: d.white, black: d.black }); },
    };
    for (const [event, fn] of Object.entries(on)) socket.on(event, fn);

    const timer = setTimeout(() => { if (!latest.current.record) setMissing(true); }, FIND_MS);
    const stop = listenToOnlineMatchSession(matchId, record => {
      if (!record) return;
      setMissing(false);
      setState(s => fromRecord(s, record, Date.now()));
      // Join once the game is known, and again when someone takes a seat.
      const now = `${record.whiteId || record.whitePlayer?.uid}/${record.blackId || record.blackPlayer?.uid}/${isLive(record)}`;
      if (now !== seats) { seats = now; socket.emit('join_match', { matchId, uid, session: record }); }
    });
    return () => {
      clearTimeout(timer);
      stop();
      for (const [event, fn] of Object.entries(on)) socket.off(event, fn);
    };
  }, [matchId, uid]);

  const seat: Seat | null = watching ? null : resolveSeat(state.record, uid);
  const myTurn = !!seat && isLive(state.record) && !state.waiting && turnOf(state.fen) === seat;
  const send = useCallback((event: string, extra: object = {}) => {
    socketService.getSocket()?.emit(event, { matchId, gameId: matchId, ...extra });
  }, [matchId]);

  const move = useCallback((from: string, to: string, promotion = 'q') => {
    const s = latest.current;
    const socket = socketService.getSocket();
    // Never kept for later: a move sent after a reconnect could be played in a different position.
    if (!socket?.connected) { setNotice('No connection. Your move was not sent.'); return; }
    const next = applyMove(s, from, to, promotion);
    if (!next) return;
    setNotice(null);
    setState(next);
    socket.emit('make_move', { matchId, gameId: matchId, from, to, promotion, fromFen: s.fen, clientTimestamp: Date.now() });
  }, [matchId]);

  return { state, seat, myTurn, missing, opponentHere, rating, notice, setNotice, move, send };
}
