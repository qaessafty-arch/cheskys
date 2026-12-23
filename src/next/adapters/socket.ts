import { useEffect, useState } from 'react';
import { socketService } from '../../utils/socket';

export type Connection = 'idle' | 'connecting' | 'connected' | 'lost';

/**
 * The one game-server connection, opened for someone signed in, or by a game that needs it.
 * socketService keeps a single socket; this only listens, and removes its own listeners.
 */
export function useConnection(uid: string | null): Connection {
  const [state, setState] = useState<Connection>('idle');
  useEffect(() => {
    let off = () => {};
    const stop = socketService.onSocket(socket => {
      off();
      const up = () => setState('connected');
      const down = () => setState('lost');
      socket.on('connect', up);
      socket.on('disconnect', down);
      socket.on('connect_error', down);
      setState(socket.connected ? 'connected' : 'connecting');
      off = () => { socket.off('connect', up); socket.off('disconnect', down); socket.off('connect_error', down); };
    });
    return () => { stop(); off(); };
  }, []);
  useEffect(() => { if (uid) socketService.connect(uid); }, [uid]);
  return state;
}
