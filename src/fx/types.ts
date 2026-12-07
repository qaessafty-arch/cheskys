// Chess events the board reacts to. Every event comes from the engine (a move chess.js accepted,
// or a result the game recorded): nothing here decides the game, it only describes what happened.

export type Side = 'w' | 'b';
export type PieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface PlacedPiece {
  square: string;
  type: PieceKind;
  color: Side;
}

/** Events produced by a single legal move. */
export type MoveEventType =
  | 'move'
  | 'capture'
  | 'en_passant'
  | 'castling'
  | 'promotion'
  | 'check';

/** Events that end the game. */
export type OutcomeEventType =
  | 'checkmate'
  | 'stalemate'
  | 'threefold'
  | 'insufficient'
  | 'fifty_move'
  | 'resignation'
  | 'timeout'
  | 'draw_agreed'
  | 'abandoned'
  | 'draw';

/** Connection changes during a live game; never an outcome. */
export type ConnectionEventType = 'disconnect' | 'reconnect';

export type ChessEventType = MoveEventType | OutcomeEventType | ConnectionEventType;

/** How a checkmate is shown. The result is the same whichever is used. */
export type CheckmateVariant = 'execution' | 'mercy' | 'classic';
export type CheckmateStyle = CheckmateVariant | 'random';

export interface MoveInfo {
  from: string;
  to: string;
  san: string;
  piece: PieceKind;
  color: Side;
  captured?: PieceKind;
  promotion?: PieceKind;
  /** Square of the captured piece: the target square, except en passant. */
  capturedSquare?: string;
  /** Rook's path when castling. */
  rookFrom?: string;
  rookTo?: string;
}

interface EventBase {
  /** Position after the event (FEN). Boards play an event only while they show this position. */
  fen: string;
  /** Number of half-moves played when the event happened. */
  ply: number;
}

export interface MoveEvent extends EventBase {
  type: MoveEventType;
  move: MoveInfo;
  /** For check: the king in check and the pieces giving it. */
  kingSquare?: string;
  checkers?: string[];
}

export interface OutcomeEvent extends EventBase {
  type: OutcomeEventType;
  /** 'w' or 'b' for a decisive result, 'draw' otherwise. */
  winner: Side | 'draw';
  /** The side the outcome happened to: the mated, resigning, flagged or disconnected side. */
  loser?: Side;
  /** Checkmate only: how it is shown. */
  variant?: CheckmateVariant;
  /** Whether the variant was chosen by a player (Execute or Spare) rather than by the settings. */
  variantChosen?: boolean;
  /** Squares the animation needs. */
  kingSquares?: Partial<Record<Side, string>>;
  /** Pieces giving the final check (checkmate). */
  checkers?: string[];
  /** Threefold repetition: pieces as they stood in the positions that repeated. */
  echoes?: PlacedPiece[];
  /** Fifty-move rule: half-moves since the last capture or pawn move. */
  halfmoves?: number;
  /** Text shown with the result. */
  reason: string;
}

export interface ConnectionEvent extends EventBase {
  type: ConnectionEventType;
  side: Side;
}

export type ChessEvent = MoveEvent | OutcomeEvent | ConnectionEvent;

export const isOutcome = (e: ChessEvent): e is OutcomeEvent =>
  ['checkmate', 'stalemate', 'threefold', 'insufficient', 'fifty_move', 'resignation', 'timeout', 'draw_agreed', 'abandoned', 'draw'].includes(e.type);
export const isConnection = (e: ChessEvent): e is ConnectionEvent => e.type === 'disconnect' || e.type === 'reconnect';
export const isMoveEvent = (e: ChessEvent): e is MoveEvent => !isOutcome(e) && !isConnection(e);
