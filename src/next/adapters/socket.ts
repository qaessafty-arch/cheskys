import { useEffect, useState } from 'react';
import { socketService } from '../../utils/socket';

export type Connection = 'idle' | 'connecting' | 'connected' | 'lost';

/**
 * The one game-server connection, opened once someone is here to use it. socketService keeps
 * a single socket; this only listens, and removes its own listeners when it is done.
 */
export function useConnection(uid: string | null): Connection {
  const [state, setState] = useState<Connection>('idle');
  useEffect(() => {
    if (!uid) return;
    const socket = socketService.connect(uid);
    const up = () => setState('connected');
    const down = () => setState('lost');
    socket.on('connect', up);
    socket.on('disconnect', down);
    socket.on('connect_error', down);
    setState(socket.connected ? 'connected' : 'connecting');
    return () => {
      socket.off('connect', up);
      socket.off('disconnect', down);
      socket.off('connect_error', down);
      setState('idle');
    };
  }, [uid]);
  return state;
}
