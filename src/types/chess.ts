export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceColor = 'w' | 'b';

export type BoardThemeId = 'cobalt' | 'obsidian-blue' | 'obsidian' | 'one-piece' | 'aot' | 'wall-maria' | 'batman' | 'gotham-city' | 'classic' | 'peshmerga' | 'ukh' | 'emerald' | 'wood' | 'ocean' | 'midnight' | 'marble' | 'custom' | 'premium' | 'brutalist' | 'ivory' | 'apple-midnight' | 'titanium' | 'natural-wood' | 'silver' | 'kurdish';
export type PieceThemeId = 'obsidian' | 'one-piece' | 'aot' | 'batman' | 'classic' | 'peshmerga' | 'ukh' | 'crystal_neon' | 'fide_3d' | 'neo' | 'alpha' | 'vintage' | 'pixel' | 'kurdish';

export type GameMode = 'home' | 'watch' | 'puzzle_practice' | 'puzzle_race' | 'ai' | 'pass_and_play' | 'daily_puzzle' | 'puzzle' | 'analysis' | 'online_match' | 'multiplayer' | 'authoring' | 'logging' | 'database' | 'dev_panel' | 'login' | 'profile_page' | 'leaderboard' | 'tournament' | 'private_room' | 'coach' | 'academy' | 'shop' | 'themes';

export interface AuthoredPuzzle {
  id: string;
  title: string;
  description: string;
  theme: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Master';
  rating: number;
  fen: string;
  playerColor: PieceColor;
  solutionMoves: string[];
  hints?: string[];
  authorUid?: string;
  authorName: string;
  authorBadge?: string;
  createdAt: string;
  likesCount?: number;
  solvesCount?: number;
  isPublished?: boolean;
}

export interface MatchLogRecord {
  id: string;
  date: string;
  mode: GameMode;
  opponentName: string;
  opponentAvatar?: string;
  opponentElo?: number;
  playerColor: PieceColor;
  result: 'win' | 'loss' | 'draw' | 'executed' | 'mercied';
  reason: string;
  movesCount: number;
  timeControlName: string;
  pgn: string;
  finalFen: string;
  respectChange: number;
  eloChange: number;
  /** A game against the computer: eloChange is the practice rating's, not the main rating's. */
  practice?: boolean;
  accuracy?: number;
}

export type UserRole = 'super_admin' | 'owner' | 'developer' | 'admin' | 'grandmaster' | 'moderator' | 'player' | 'member' | 'vip';

export interface UserPermissions {
  canCustomizeAboutUs?: boolean;
  canModerateChat?: boolean;
  canManageTournaments?: boolean;
  canGrantBadges?: boolean;
  canAccessDevTelemetry?: boolean;
}

export interface AboutUsConfig {
  appName: string;
  tagline: string;
  founderNote: string;
  visionParagraphs: string;
  socialLinks: {
    discord?: string;
    github?: string;
    twitter?: string;
    telegram?: string;
    youtube?: string;
  };
  credits: string;
  announcementBanner?: string;
  lastUpdated?: any;
}

export interface SystemConfig {
  maintenanceMode: boolean;
  aboutUs?: AboutUsConfig;
}

export interface DailyPuzzleProgress {
  dateKey: string; // "YYYY-MM-DD"
  solved: boolean;
  streak: number;
  lastSolvedDate: string;
  totalDailySolved: number;
  solvedDates?: string[];
}

export interface FriendUser {
  uid: string;
  displayName: string;
  username?: string;
  photoURL?: string;
  elo: number;
  respectPoints: number;
  honorRank: string;
  rankBadge: string;
  role?: UserRole;
  badgeNumber?: number;
  isPublic?: boolean;
  isOnline?: boolean;
  lastSeen?: string;
}

export interface FriendRequestItem {
  id: string;
  fromUserId: string;
  fromUserName: string;
  fromUsername?: string;
  fromUserAvatar?: string;
  fromUserElo: number;
  fromUserHonorRank: string;
  toUserId: string;
  toUsername?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface DirectMessageItem {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  senderBadge?: string;
  text: string;
  challengeData?: {
    matchId: string;
    timeControlName: string;
    timeControlSeconds: number;
    challengerColor: 'w' | 'b' | 'random';
    status: 'pending' | 'accepted' | 'declined' | 'expired';
  };
  createdAt: string;
}

export interface OnlineMatchPlayer {
  uid: string;
  displayName: string;
  username?: string;
  photoURL?: string;
  avatar?: string;
  elo: number;
  respectPoints?: number;
  honorRank?: string;
  rankBadge?: string;
  country?: string;
  flag?: string;
  isBot?: boolean;
  botId?: string;
}

export type OnlineMatchStatus = 'waiting' | 'ready' | 'in_progress' | 'active' | 'checkmate' | 'resigned' | 'draw' | 'timeout' | 'aborted' | 'completed' | 'abandoned' | 'awaiting_fate';

export interface OnlineMatchClock {
  whiteMs: number;
  blackMs: number;
  incrementMs: number;
  turnStartedAt: number;
  running: boolean;
}

export interface OnlineMatchSession {
  /** "private" rooms are joined by code only and kept out of Open Games and Watch Live. */
  visibility?: 'public' | 'private';
  id: string;
  code?: string;
  hostId: string;
  guestId?: string;
  colorPreference?: 'white' | 'black' | 'random';
  whiteId?: string;
  blackId?: string;
  whitePlayer: OnlineMatchPlayer | null;
  blackPlayer: OnlineMatchPlayer | null;
  fen: string;
  startFen?: string;
  pgn: string;
  moves?: string[];
  ucis?: string[];
  moveCount?: number;
  turn: 'w' | 'b';
  status: OnlineMatchStatus;
  winner: 'w' | 'b' | 'draw' | null;
  reason?: string;
  timeControl: TimeControl;
  clock?: OnlineMatchClock;
  clocks?: {
    white: number;
    black: number;
    lastMoveTimestamp?: number;
  };
  vsBot?: boolean;
  isRated?: boolean;
  drawDeclinedAt?: number | null;
  rematchMatchId?: string | null;
  lastMoveBy?: string | null;
  lastMoveSan?: string | null;
  whiteSeenAt?: number;
  blackSeenAt?: number;
  endedAt?: number | null;
  whiteSecondsRemaining: number;
  blackSecondsRemaining: number;
  lastMoveTimestamp?: number;
  lastMoveFrom?: string;
  lastMoveTo?: string;
  drawOfferFrom?: string | null;
  rematchOfferFrom?: string | null;
  createdAt: string;
  updatedAt?: string;
  tournamentId?: string;
  tournamentMatchId?: string;
}

export interface RespectProfile {
  elo: number | string;
  respectPoints: number | string;
  executions: number | string;
  merciesGranted: number | string;
  gamesPlayed: number;
  wins: number;
  honorRank: string;
  rankBadge: string;
  role?: UserRole;
  badgeNumber?: number;
  isPublic?: boolean;
  customBadge?: string;
  isOwner?: boolean;
  isAdmin?: boolean;
  isImmortal?: boolean;
}

export interface RespectLeaderboardEntry {
  id: string;
  rank: number | string;
  username: string;
  title?: string;
  country: string;
  flag: string;
  respectPoints: number | string;
  elo: number | string;
  executions: number | string;
  mercies: number | string;
  avatar: string;
  isCurrentUser?: boolean;
  isImmortal?: boolean;
  role?: UserRole;
  badgeNumber?: number;
  isPublic?: boolean;
  badgeTag?: string;
  /** The owner or Sky account, pinned to the top of the boards. */
  pinned?: 'owner' | 'sky';
}

export interface UserFeedback {
  id: string;
  userId?: string;
  userEmail?: string;
  userName: string;
  userBadge?: string;
  category: 'feature' | 'bug' | 'chess_engine' | 'theme_lore' | 'general';
  rating: number;
  title: string;
  message: string;
  status: 'pending' | 'reviewed' | 'resolved';
  developerNote?: string;
  createdAt?: any;
}

export interface TournamentPlayer {
  uid: string;
  displayName: string;
  elo: number;
  avatar?: string;
  rankBadge?: string;
}

export interface TournamentMatchNode {
  id: string;
  round: number;
  player1: TournamentPlayer | null;
  player2: TournamentPlayer | null;
  winnerId: string | null;
  matchSessionId: string | null;
  nextMatchId: string | null;
  status: 'pending' | 'ready' | 'in_progress' | 'completed';
}

export interface Tournament {
  id: string;
  name: string;
  creatorId: string;
  creatorName: string;
  status: 'registration' | 'in_progress' | 'completed';
  maxPlayers: number;
  players: TournamentPlayer[];
  timeControl: TimeControl;
  matches: TournamentMatchNode[];
  winnerId?: string;
  createdAt: string;
}

export interface TimeControl {
  id: string;
  name: string;
  initialSeconds: number;
  incrementSeconds: number;
  category: 'bullet' | 'blitz' | 'rapid' | 'classical' | 'unlimited';
}

export interface BotProfile {
  id: string;
  name: string;
  title: string;
  elo: number;
  avatar: string;
  description: string;
  depth: number;
  randomness: number;
  style: string;
  badgeColor: string;
}

export type MoveClassification = 'brilliant' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'book';

export interface MoveLog {
  san: string;
  from: string;
  to: string;
  piece: PieceType;
  color: PieceColor;
  captured?: PieceType;
  promotion?: PieceType;
  fen: string;
  evaluation?: number;
  classification?: MoveClassification;
  timeSpent?: number;
}

export interface Puzzle {
  id: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Master';
  rating: number;
  fen: string;
  solutionMoves: string[]; // e.g. ["Qxf7#"] or ["Nf6+", "Kh8", "Qxh7#"]
  theme: string;
  description: string;
  playerColor: PieceColor;
}

export interface GameResult {
  winner: 'w' | 'b' | 'draw' | null;
  reason: string;
}

export type BackgroundMode = 'system' | 'dark' | 'high_contrast' | 'color' | 'gradient' | 'image';

export interface CustomBackgroundConfig {
  mode: BackgroundMode;
  color?: string;
  gradientStart?: string;
  gradientEnd?: string;
  gradientAngle?: number;
  imageUrl?: string;
  imageOpacity?: number;
  blur?: number;
}

export interface AppSettings {
  sound: boolean;
  volume: number;
  showLegalMoves: boolean;
  autoQueen: boolean;
  flipBoard: boolean;
  whiteBottom?: boolean;
  premoveEnabled?: boolean;
  boardTheme: BoardThemeId;
  /** Set once these settings have moved onto the current default board and pieces (2: Cobalt). */
  brandMigrated?: number;
  uiThemeId?: string;
  /** When the theme was last changed on any device (ms). The newest choice wins across devices. */
  uiThemeAt?: number;
  customBackground?: CustomBackgroundConfig;
  pieceTheme: PieceThemeId;
  /** '3d' shows the Spatial Chess board in local games; '2d' (the default) is the competitive board. */
  boardView?: '2d' | '3d';
  /** How much decoration the interface adds: background wash, blur, board watermarks and textures. Default 'subtle'. */
  fxIntensity?: 'subtle' | 'balanced' | 'expressive';
  /** Where the 3D board stands: one of the arena's worlds, or a quiet room. */
  spatialRoom?: 'arena' | 'circuit' | 'frost' | 'ember' | 'salon' | 'library' | 'hall' | 'terrace' | 'studio';
  /** In a world: the player's own board and pieces (the default), or the ones made for it. */
  spatialSet?: 'mine' | 'world';
  /** Light in the 3D room: follows the app's light or dark mode, or is fixed. */
  spatialLight?: 'auto' | 'day' | 'night';
  /** 3D render quality: 'auto' picks from the device and only steps down if frames are slow. */
  spatialQuality?: 'auto' | 'low' | 'medium' | 'high';
  /** Decorative 3D effects (capture pulse). Off removes them entirely. */
  spatialEffects?: boolean;
  /** Board animations for chess events (check, captures, promotions, outcomes). Default on. */
  fxAnimations?: boolean;
  /** Cinematic outcomes (darkening, the king's reaction, title cards). Off keeps only the title. Default on. */
  fxCinematic?: boolean;
  /** A different removal for each captured piece. Default on. */
  fxCaptures?: boolean;
  /** The winner's pieces light up and the loser's dim at the end. Default on. */
  fxVictory?: boolean;
  /** Each theme's own colours, motion and sound pack. Off uses the standard look. Default on. */
  fxThemeEffects?: boolean;
  /** How strong the board animations are (movement, particles, light). Default 'balanced'. */
  fxAnimIntensity?: 'subtle' | 'balanced' | 'expressive';
  /** How a checkmate is shown when nobody chose Execute or Spare. Default 'random'. */
  checkmateStyle?: 'execution' | 'mercy' | 'random' | 'classic';
  /** Per-event sound levels (0 to 1) by event id; missing events use their defaults. */
  fxEventVolumes?: Partial<Record<string, number>>;
  /** Confetti when a game is won. Default off. */
  celebrationConfetti?: boolean;
  whitePieceTheme?: PieceThemeId;
  blackPieceTheme?: PieceThemeId;
  crossoverEnabled?: boolean;
  showCoordinates: boolean;
  highlightLastMove: boolean;
  showEvalBar: boolean;
  showMoveArrows: boolean;
  /** Bot games only: the coach stops the game after a costly move. */
  coachWarnings?: boolean;
  showTerritory: boolean;
  showWeather: boolean;
}

export interface OpeningInfo {
  eco: string;
  name: string;
  variation?: string;
}

export type NotificationType = 'challenge' | 'friend_request' | 'achievement' | 'system' | 'room_join' | 'room_invite' | 'chat_message' | 'room_nudge';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  link?: string;
  actionData?: {
    roomCode?: string;
    matchId?: string;
    challengerId?: string;
    challengerName?: string;
    challengerAvatar?: string;
    timeControlName?: string;
    timeControlSeconds?: number;
    status?: 'pending' | 'accepted' | 'declined' | 'expired';
    expiresAt?: number;
  };
}
