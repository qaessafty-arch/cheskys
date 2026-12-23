import { io, Socket } from 'socket.io-client';
import { auth } from './firebase';
import { currentGameServerOrigin } from '../config/gameServer';
import { ensureGuestSession } from '../services/guestSession';

class SocketService {
  private socket: Socket | null = null;
  private uid: string | null = null;
  private readonly createdListeners = new Set<(socket: Socket) => void>();

  /** Calls `cb` with the socket now if it exists, and each time a new one is opened. */
  public onSocket(cb: (socket: Socket) => void): () => void {
    this.createdListeners.add(cb);
    if (this.socket) cb(this.socket);
    return () => { this.createdListeners.delete(cb); };
  }

  public connect(uid?: string) {
    if (uid) this.uid = uid;

    if (!this.socket) {
      // On cheskys.online the server lives on Render (see config/gameServer.ts);
      // elsewhere it is the origin that serves this page.
      this.socket = io(currentGameServerOrigin(), {
        // Called on every connection attempt, so a reconnect sends a fresh token.
        // A signed-in player sends a Firebase ID token, which the server checks;
        // the session cookie is not sent to Render from cheskys.online.
        auth: (cb) => {
          const user = auth.currentUser;
          const uidNow = this.uid;
          // A guest proves its guest id with the token the server signed.
          if (!user) {
            ensureGuestSession()
              .then(g => cb(g ? { uid: g.uid, guestToken: g.token } : { uid: uidNow }))
              .catch(() => cb({ uid: uidNow }));
            return;
          }
          user.getIdToken()
            .then(idToken => cb({ uid: uidNow, idToken }))
            .catch(() => cb({ uid: uidNow }));
        },
        autoConnect: true,
        reconnection: true,
        // Never give up: after a long tunnel or a slow release the game must come back by itself.
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        transports: ['polling', 'websocket'],
      });
      const created = this.socket;
      this.createdListeners.forEach(cb => cb(created));
    }
    return this.socket;
  }

  public getSocket(): Socket | null {
    return this.socket;
  }

  public setUid(uid: string) {
    this.uid = uid;
  }

  public joinQueue(params: {
    uid: string;
    rating: number;
    rd?: number;
    pool: string;
    rated: boolean;
    recentColors?: ('w' | 'b')[];
  }) {
    if (!this.socket) this.connect();
    // Simulate ping calculation for matchmaking
    const pingStart = Date.now();
    this.socket?.emit('ping', () => {
      const ping = Date.now() - pingStart;
      this.socket?.emit('join_queue', {
        ...params,
        ping
      });
    });
  }

  public leaveQueue(uid: string) {
    this.socket?.emit('leave_queue', { uid });
  }

  public emitTabBlur(matchId: string, uid: string) {
    this.socket?.emit('tab_blur', { matchId, uid });
  }

  public disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}

export const socketService = new SocketService();
