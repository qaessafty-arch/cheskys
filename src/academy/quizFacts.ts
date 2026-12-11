/**
 * Hand-written Academy questions about rules, ideas and terms. Each row:
 * [level, difficulty, topic, prompt, choices, index of the right choice, explanation].
 * True/false questions use the choices ['True', 'False'].
 */
import type { Difficulty } from './types';

export type FactRow = [number, Difficulty, string, string, string[], number, string];

const TF = ['True', 'False'];

export const FACTS: FactRow[] = [
  // Level 0 — the board and the pieces
  [0, 'beginner', 'board', 'How many squares are on a chessboard?', ['32', '48', '64', '81'], 2, 'Eight files times eight ranks: 64.'],
  [0, 'beginner', 'board', 'Which colour square should be in the right-hand corner nearest each player?', ['Light', 'Dark', 'Either', 'It depends on the opening'], 0, '"Light on the right."'],
  [0, 'beginner', 'board', 'Which player moves first?', ['White', 'Black', 'Whoever wins a coin toss', 'The higher-rated player'], 0, 'White always starts.'],
  [0, 'beginner', 'board', 'The vertical columns of the board are called…', ['Ranks', 'Files', 'Diagonals', 'Rows'], 1, 'Files run up and down, a to h.'],
  [0, 'beginner', 'board', 'The horizontal rows of the board are called…', ['Files', 'Ranks', 'Columns', 'Lines'], 1, 'Ranks run across, 1 to 8.'],
  [0, 'beginner', 'board', 'On which square does the white queen start?', ['d1', 'e1', 'd8', 'c1'], 0, 'The queen starts on her own colour: d1 is light.'],
  [0, 'beginner', 'board', 'On which square does the black king start?', ['d8', 'e8', 'e1', 'f8'], 1, 'Both kings start on the e-file.'],
  [0, 'beginner', 'board', 'How many pawns does each side start with?', ['6', '7', '8', '10'], 2, 'A full rank of eight.'],
  [0, 'beginner', 'pieces', 'Which piece can jump over other pieces?', ['Bishop', 'Rook', 'Knight', 'Queen'], 2, 'Only the knight jumps.'],
  [0, 'beginner', 'pieces', 'Which piece always stays on squares of one colour?', ['Rook', 'Bishop', 'Knight', 'King'], 1, 'Diagonal moves never change colour.'],
  [0, 'beginner', 'pieces', 'A pawn captures…', ['Straight ahead', 'Diagonally forward', 'Sideways', 'Backwards'], 1, 'Pawns move straight but capture diagonally.'],
  [0, 'beginner', 'pieces', 'The queen moves like which two pieces combined?', ['Rook and knight', 'Rook and bishop', 'Bishop and knight', 'King and knight'], 1, 'Lines and diagonals.'],
  [0, 'beginner', 'pieces', 'How far can the king move in one turn (not castling)?', ['One square', 'Two squares', 'Any distance', 'Only diagonally'], 0, 'One square in any direction.'],
  [0, 'beginner', 'pieces', 'A knight always lands on a square of the opposite colour.', TF, 0, 'Every L-jump changes colour.'],
  [0, 'beginner', 'pieces', 'A pawn can move two squares forward from its starting square.', TF, 0, 'Only on its first move.'],
  [0, 'beginner', 'pieces', 'A rook can move diagonally.', TF, 1, 'Rooks move along ranks and files only.'],
  [0, 'novice', 'pieces', 'How many squares does a rook attack on an empty board, wherever it stands?', ['12', '14', '16', '8'], 1, 'Seven along the rank plus seven along the file.'],
  [0, 'novice', 'pieces', 'Pawns can move backwards once they have crossed the middle of the board.', TF, 1, 'Pawns never move backwards.'],

  // Level 1 — rules
  [1, 'beginner', 'check', 'What must you do when your king is in check?', ['Anything you like', 'Get out of check on this move', 'Resign', 'Castle'], 1, 'Move, block or capture — at once.'],
  [1, 'beginner', 'check', 'Which of these is NOT a way to escape check?', ['Move the king', 'Block the check', 'Capture the checking piece', 'Give a check back while staying in check'], 3, 'You may never leave your king in check.'],
  [1, 'beginner', 'check', 'A check by a knight can be blocked.', TF, 1, 'Knights jump: nothing can be put in the way.'],
  [1, 'beginner', 'mate', 'What happens when a player is checkmated?', ['The game continues', 'The game is a draw', 'That player loses', 'The king is removed'], 2, 'Checkmate ends the game.'],
  [1, 'beginner', 'mate', 'Stalemate is a win for the side that has more material.', TF, 1, 'Stalemate is always a draw.'],
  [1, 'novice', 'mate', 'Stalemate means the player to move…', ['Is in check with no legal move', 'Is not in check and has no legal move', 'Has only a king', 'Has repeated the position'], 1, 'No check, no move: draw.'],
  [1, 'novice', 'special', 'When castling kingside, the king moves to…', ['f1', 'g1', 'h1', 'e2'], 1, 'Two squares toward the rook; the rook goes to f1.'],
  [1, 'novice', 'special', 'When castling queenside, the white rook ends on…', ['b1', 'c1', 'd1', 'a2'], 2, 'King to c1, rook to d1.'],
  [1, 'novice', 'special', 'You may castle while your king is in check.', TF, 1, 'Never out of check.'],
  [1, 'novice', 'special', 'You may castle if the rook (not the king) passes over an attacked square.', TF, 0, 'Only the king\'s squares must be safe; on the queenside b1 may be attacked.'],
  [1, 'novice', 'special', 'You may castle with a rook that has already moved and come back.', TF, 1, 'A rook that ever moved loses its castling right.'],
  [1, 'intermediate', 'special', 'En passant is only allowed…', ['At any time', 'On the very next move', 'Within three moves', 'Only by the king'], 1, 'The right expires after one move.'],
  [1, 'intermediate', 'special', 'A pawn reaching the last rank may become…', ['Only a queen', 'Any piece but a king', 'Any piece including a king', 'Only a captured piece'], 1, 'Queen, rook, bishop or knight — even a second queen.'],
  [1, 'intermediate', 'special', 'Promoting to a knight is called…', ['Castling', 'Underpromotion', 'En passant', 'Zugzwang'], 1, 'Any promotion to less than a queen.'],
  [1, 'intermediate', 'draws', 'A draw by repetition needs the same position…', ['Twice', 'Three times', 'Five times', 'Ten times'], 1, 'Threefold repetition (same side to move, same rights).'],
  [1, 'intermediate', 'draws', 'The fifty-move rule counts moves without…', ['A check', 'A capture or pawn move', 'A castle', 'A queen move'], 1, 'Fifty moves each with no capture and no pawn move.'],
  [1, 'intermediate', 'draws', 'King and bishop against a lone king is a draw.', TF, 0, 'Not enough material to mate.'],
  [1, 'advanced', 'draws', 'King and two knights against a lone king can be forced to mate.', TF, 1, 'Mate exists but cannot be forced.'],
  [1, 'advanced', 'rules', 'If you touch one of your pieces in a rated over-the-board game, you must…', ['Move it if it has a legal move', 'Do nothing', 'Resign', 'Move any piece'], 0, 'The touch-move rule.'],

  // Level 2 — material and notation
  [2, 'beginner', 'values', 'How many points is a pawn worth?', ['1', '2', '3', '5'], 0, 'The unit of the scale.'],
  [2, 'beginner', 'values', 'How many points is a knight worth?', ['1', '3', '5', '9'], 1, 'About three pawns.'],
  [2, 'beginner', 'values', 'How many points is a rook worth?', ['3', '4', '5', '9'], 2, 'Five.'],
  [2, 'beginner', 'values', 'How many points is a queen worth?', ['5', '8', '9', '12'], 2, 'Nine.'],
  [2, 'novice', 'values', 'Winning a rook for a bishop is called winning…', ['A tempo', 'The exchange', 'The opposition', 'A pawn'], 1, 'Rook (5) for minor piece (3).'],
  [2, 'novice', 'values', 'Two bishops are usually considered slightly stronger than bishop and knight.', TF, 0, 'The bishop pair is an advantage in open positions.'],
  [2, 'novice', 'notation', 'In notation, what does the letter N stand for?', ['King', 'Knight', 'Nothing', 'Queen'], 1, 'K is already the king.'],
  [2, 'novice', 'notation', 'What does # mean after a move?', ['Check', 'Checkmate', 'Capture', 'Good move'], 1, '# is mate; + is check.'],
  [2, 'novice', 'notation', 'What does O-O-O mean?', ['Kingside castling', 'Queenside castling', 'Three checks', 'Draw offer'], 1, 'Three O\'s: the long side.'],
  [2, 'novice', 'notation', 'In "exd5", what does the "e" tell you?', ['The piece is an e-bishop', 'The capturing pawn came from the e-file', 'The move was en passant', 'The move gave check'], 1, 'Pawn captures name the file they leave.'],
  [2, 'intermediate', 'notation', 'What does "!?" mean in annotations?', ['Blunder', 'Brilliant', 'Interesting move', 'Forced move'], 2, '!! brilliant, ! good, !? interesting, ?! dubious, ? mistake, ?? blunder.'],
  [2, 'intermediate', 'notation', 'Why is "Nbd2" written with a b?', ['The knight came from the b-file; another knight could also reach d2', 'It captured on b', 'It is the b-knight\'s first move', 'It is a typo'], 0, 'Extra letters remove ambiguity.'],
  [2, 'intermediate', 'safety', 'A piece that is attacked and not defended is called…', ['Pinned', 'Hanging', 'Passed', 'Isolated'], 1, 'Hanging pieces are free to take.'],

  // Level 3 — first mates
  [3, 'novice', 'mates', 'Why is a castled king with three unmoved pawns vulnerable?', ['To a fork', 'To a back-rank mate', 'To stalemate', 'To en passant'], 1, 'It has no square to escape the back rank.'],
  [3, 'novice', 'mates', 'Making an escape square for your king (for example h3) is called making…', ['Luft', 'Zugzwang', 'A fianchetto', 'An outpost'], 0, 'German for "air".'],
  [3, 'intermediate', 'mates', 'With king and queen against king, where must the lone king be mated?', ['Anywhere', 'On the edge of the board', 'Only in a corner', 'In the center'], 1, 'Edge or corner.'],
  [3, 'intermediate', 'mates', 'King and rook against king: where can mate happen?', ['Only in the center', 'On the edge', 'Never', 'Only after promotion'], 1, 'The rook mates along the edge.'],
  [3, 'intermediate', 'mates', 'The biggest danger when mating with king and queen is…', ['Running out of time', 'Stalemate', 'Losing the king', 'Triple repetition'], 1, 'Leave the king a move until you can mate.'],
  [3, 'advanced', 'mates', 'In the rook mate, the kings should stand in "opposition" before the final check.', TF, 0, 'Face to face, one square apart.'],
  [3, 'advanced', 'mates', 'Two rooks can mate a lone king without help from their own king.', TF, 0, 'The "ladder" or "lawnmower" mate.'],
  [3, 'advanced', 'mates', 'A queen alone, without its king, can force mate against a lone king.', TF, 1, 'The king must help.'],

  // Level 4 — openings
  [4, 'novice', 'openings', 'Which squares make up the center?', ['a1, h1, a8, h8', 'd4, e4, d5, e5', 'c3, f3, c6, f6', 'e1, e8, d1, d8'], 1, 'The four central squares.'],
  [4, 'novice', 'openings', 'Which pieces should usually be developed first?', ['Rooks', 'Queen', 'Knights and bishops', 'King'], 2, 'Minor pieces first.'],
  [4, 'intermediate', 'openings', 'Why is moving the queen early often a mistake?', ['It is illegal', 'It can be chased, losing time', 'The queen is weak', 'It blocks castling forever'], 1, 'Each chase develops an enemy piece.'],
  [4, 'intermediate', 'openings', 'Which square is weakest near Black\'s king at the start?', ['e5', 'f7', 'd7', 'h7'], 1, 'Only the king defends f7.'],
  [4, 'intermediate', 'openings', 'Placing a bishop on g2 or b2 after a knight-pawn move is called a…', ['Gambit', 'Fianchetto', 'Pin', 'Outpost'], 1, 'Italian for "little flank".'],
  [4, 'intermediate', 'openings', 'A gambit offers material in the opening for…', ['Nothing', 'Development or initiative', 'A draw', 'An extra move'], 1, 'Time and activity.'],
  [4, 'advanced', 'openings', 'Connecting the rooks means…', ['Doubling them on a file', 'Clearing the back rank so they see each other', 'Trading them', 'Castling twice'], 1, 'Nothing stands between them.'],
  [4, 'advanced', 'openings', 'The Queen\'s Gambit begins 1.d4 d5 2.c4.', TF, 0, 'White offers the c-pawn.'],
  [4, 'advanced', 'openings', 'Scholar\'s Mate targets f7 with queen and bishop.', TF, 0, 'Qxf7# with the bishop on c4.'],

  // Level 5 — tactics I
  [5, 'intermediate', 'tactics', 'A single piece attacking two enemy pieces at once is a…', ['Pin', 'Fork', 'Skewer', 'Discovery'], 1, 'Two targets, one attacker.'],
  [5, 'intermediate', 'tactics', 'A pin where the piece behind is the king is called…', ['Relative', 'Absolute', 'Partial', 'Open'], 1, 'The pinned piece cannot legally move.'],
  [5, 'intermediate', 'tactics', 'In a skewer, the more valuable piece is…', ['Behind', 'In front', 'Not involved', 'Already captured'], 1, 'It moves away and exposes the piece behind.'],
  [5, 'intermediate', 'tactics', 'Which piece cannot pin?', ['Bishop', 'Rook', 'Queen', 'Knight'], 3, 'Pins need a line; the knight jumps.'],
  [5, 'advanced', 'tactics', 'A piece pinned to its queen (a relative pin) may still legally move.', TF, 0, 'It is legal, just costly.'],
  [5, 'advanced', 'tactics', 'A king can be the forking piece.', TF, 0, 'The king can attack two pieces at once.'],
  [5, 'advanced', 'tactics', 'The best forks usually include…', ['A pawn move', 'Check', 'Castling', 'A trade'], 1, 'Check forces the reply.'],
  [5, 'advanced', 'tactics', 'Which piece makes the classic "family fork" of king, queen and rook?', ['Bishop', 'Knight', 'Rook', 'Pawn'], 1, 'The knight.'],
  [5, 'expert', 'tactics', 'Attacking a pinned piece with a pawn is strong because…', ['Pawns are fast', 'The pinned piece cannot escape', 'It ends the game', 'It is check'], 1, 'Pile up on the pin.'],

  // Level 6 — tactics II
  [6, 'intermediate', 'tactics', 'A discovered attack happens when…', ['A piece moves and uncovers an attack by another', 'Two pieces are exchanged', 'The king castles', 'A pawn promotes'], 0, 'The front piece moves off the line.'],
  [6, 'intermediate', 'tactics', 'The only legal answer to double check is…', ['Blocking', 'Capturing a checker', 'Moving the king', 'Any move'], 2, 'Two checks cannot be stopped by one block or capture.'],
  [6, 'advanced', 'tactics', 'Double check can be mate even when one checking piece is undefended.', TF, 0, 'Capturing one checker leaves the other.'],
  [6, 'advanced', 'tactics', 'Forcing a defender away from what it guards is called…', ['Deflection', 'Decoy', 'Zwischenzug', 'Fianchetto'], 0, 'Deflection pulls a defender off its post.'],
  [6, 'advanced', 'tactics', 'Luring a piece onto a bad square is called a…', ['Deflection', 'Decoy', 'Fork', 'Pin'], 1, 'The decoy brings a piece where you want it.'],
  [6, 'advanced', 'tactics', 'A piece with too many defensive duties is…', ['Pinned', 'Overloaded', 'Trapped', 'Passed'], 1, 'It cannot do everything at once.'],
  [6, 'expert', 'tactics', 'An "in-between move" that changes a sequence is called…', ['Zugzwang', 'Zwischenzug', 'Luft', 'Fianchetto'], 1, 'German for "intermediate move".'],
  [6, 'expert', 'tactics', 'A discovered check is always stronger when the moving piece also creates a threat.', TF, 0, 'Two threats with one move.'],
  [6, 'expert', 'tactics', 'Interference means…', ['Placing a piece between an enemy piece and what it defends', 'Talking during a game', 'Trading queens', 'Castling long'], 0, 'Cutting a line of defence.'],
  [6, 'expert', 'tactics', 'A trapped piece is one that…', ['Is pinned', 'Is attacked and has no safe square', 'Cannot promote', 'Is a pawn'], 1, 'It has nowhere to go.'],

  // Level 7 — strategy
  [7, 'intermediate', 'strategy', 'A pawn with no enemy pawns in front of it or on the files beside it is…', ['Isolated', 'Doubled', 'Passed', 'Backward'], 2, 'Nothing can stop it but pieces.'],
  [7, 'intermediate', 'strategy', 'A pawn with no friendly pawns on the files beside it is…', ['Isolated', 'Passed', 'Doubled', 'Connected'], 0, 'No neighbours to defend it.'],
  [7, 'intermediate', 'strategy', 'Two pawns of the same colour on one file are…', ['Connected', 'Doubled', 'Passed', 'Hanging'], 1, 'Usually a weakness.'],
  [7, 'advanced', 'strategy', 'An outpost is a square…', ['On the edge', 'Protected by your pawn and safe from enemy pawns', 'In front of your king', 'Where a rook stands'], 1, 'Ideal for a knight.'],
  [7, 'advanced', 'strategy', 'Rooks are best placed on…', ['Closed files', 'Open or half-open files', 'The edge', 'Behind their own pawns on a closed file'], 1, 'Open lines for long-range pieces.'],
  [7, 'advanced', 'strategy', 'A "bad bishop" is one…', ['That is pinned', 'Blocked by its own pawns on its colour', 'That has moved twice', 'On the a-file'], 1, 'Its own pawns restrict it.'],
  [7, 'advanced', 'strategy', 'Passed pawns must be pushed.', TF, 0, 'A classic rule of thumb.'],
  [7, 'expert', 'strategy', 'A rook on the seventh rank is often called…', ['A pig', 'A bishop', 'A bridge', 'A fortress'], 0, '"Pigs on the seventh" eat pawns.'],
  [7, 'expert', 'strategy', 'Prophylaxis means…', ['Attacking at once', 'Preventing the opponent\'s plan', 'Trading pieces', 'Promoting'], 1, 'Stopping ideas before they happen.'],
  [7, 'expert', 'strategy', 'A space advantage is most useful when you…', ['Trade all pieces', 'Keep pieces on to use the room', 'Castle twice', 'Push every pawn'], 1, 'The cramped side wants trades.'],

  // Level 8 — endgames
  [8, 'advanced', 'endgames', 'In the endgame the king should usually…', ['Stay in the corner', 'Head for the center', 'Hide behind pawns', 'Avoid moving'], 1, 'The king becomes a strong piece.'],
  [8, 'advanced', 'endgames', 'Taking the opposition means…', ['Capturing a piece', 'Placing your king facing the other with one square between, the opponent to move', 'Offering a draw', 'Promoting'], 1, 'The side not to move holds the opposition.'],
  [8, 'advanced', 'endgames', 'Rooks belong behind passed pawns.', TF, 0, 'Tarrasch\'s rule.'],
  [8, 'expert', 'endgames', 'The Lucena position is won by…', ['Checking forever', 'Building a bridge', 'Stalemate', 'Trading rooks'], 1, 'The rook shields the king.'],
  [8, 'expert', 'endgames', 'The Philidor position is a well-known…', ['Win for the pawn side', 'Drawing method for the defender', 'Opening trap', 'Mate pattern'], 1, 'Rook on the sixth rank, then checks from behind.'],
  [8, 'expert', 'endgames', 'King and pawn against king: a rook pawn (a- or h-pawn) is often a draw.', TF, 0, 'The defending king hides in the corner.'],
  [8, 'expert', 'endgames', 'The rule of the square tells you…', ['Whether a king can catch a passed pawn', 'How many squares a queen attacks', 'When to castle', 'How to mate with two bishops'], 0, 'Step into the square and you catch it.'],
  [8, 'expert', 'endgames', 'Zugzwang is when…', ['Any move worsens your position', 'You are in check', 'You have no pieces', 'Time runs out'], 0, 'Having to move is a disadvantage.'],
  [8, 'master', 'endgames', 'Opposite-coloured bishops with a pawn or two up are often…', ['Easy wins', 'Drawn', 'Lost', 'Illegal'], 1, 'The defender blockades on the other colour.'],
  [8, 'master', 'endgames', 'Triangulation is a king manoeuvre used to…', ['Lose a tempo and hand over the move', 'Castle', 'Promote faster', 'Pin a piece'], 0, 'Reach the same position with the other side to move.'],

  // Level 9 — calculation
  [9, 'advanced', 'calculation', 'Which moves should you look at first when calculating?', ['Quiet moves', 'Checks, captures and threats', 'Pawn moves', 'King moves'], 1, 'Forcing moves narrow the tree.'],
  [9, 'advanced', 'calculation', 'A candidate move is…', ['The move you played', 'A move worth calculating', 'An illegal move', 'Always a capture'], 1, 'List them before choosing.'],
  [9, 'expert', 'calculation', 'A combination is a forcing sequence, often with a sacrifice.', TF, 0, 'Give material to gain more.'],
  [9, 'expert', 'calculation', 'Before playing an attacking move you should also check…', ['Nothing', 'Your opponent\'s best reply', 'The clock only', 'The opening book'], 1, 'Blunder check: what does it allow?'],
  [9, 'expert', 'calculation', 'A "quiet move" in a combination is…', ['A non-forcing move that sets up an unstoppable threat', 'A draw offer', 'A pawn push only', 'An illegal move'], 0, 'No check or capture, but decisive.'],
  [9, 'expert', 'calculation', 'Counting attackers and defenders on a square tells you…', ['Whether a capture there wins material', 'Who moves next', 'The opening name', 'The rating'], 0, 'More attackers than defenders: it can fall.'],
  [9, 'master', 'calculation', 'Visualisation means…', ['Seeing future positions without moving the pieces', 'Watching games', 'Using a 3D board', 'Memorising openings'], 0, 'The core skill of calculation.'],
  [9, 'master', 'calculation', 'A desperado is a piece that…', ['Is doomed and sells itself as dearly as possible', 'Defends the king', 'Never moves', 'Promotes'], 0, 'It will be lost anyway, so it grabs what it can.'],
  [9, 'master', 'calculation', 'In time trouble, the best practical policy is to…', ['Play forcing, safe moves', 'Sacrifice everything', 'Resign', 'Move the king'], 0, 'Reduce the opponent\'s chances.'],

  // Level 10 — mastery
  [10, 'expert', 'patterns', 'A smothered mate is usually delivered by…', ['A queen', 'A knight', 'A bishop', 'A rook'], 1, 'The king is boxed in by its own pieces.'],
  [10, 'expert', 'patterns', 'The Arabian mate uses…', ['Queen and bishop', 'Rook and knight', 'Two bishops', 'King and pawn'], 1, 'Rook beside the king, knight protecting it.'],
  [10, 'expert', 'patterns', 'Anastasia\'s mate uses a knight and a…', ['Rook or queen on the edge file', 'Bishop', 'Pawn', 'King'], 0, 'The knight cuts off escape squares.'],
  [10, 'expert', 'patterns', 'Boden\'s mate is delivered by…', ['Two crossing bishops', 'Two knights', 'Rook and king', 'Queen alone'], 0, 'Bishops on criss-crossing diagonals.'],
  [10, 'expert', 'patterns', 'The epaulette mate is named after the king\'s neighbours looking like…', ['Shoulder boards', 'A crown', 'A wall', 'Stairs'], 0, 'Pieces on both sides block the king.'],
  [10, 'master', 'patterns', 'The "Greek gift" sacrifice is…', ['Bxh7+ (or Bxh2+)', 'Qxf7+', 'Nxe5', 'Rxa7'], 0, 'The bishop sacrifice on the castled king.'],
  [10, 'master', 'patterns', 'Morphy\'s Opera Game (1858) ended with…', ['A queen sacrifice and Rd8#', 'Stalemate', 'A pawn promotion', 'A draw by repetition'], 0, 'Qb8+ Nxb8 Rd8#.'],
  [10, 'master', 'patterns', 'The Immortal Game (1851) was won by…', ['Anderssen', 'Morphy', 'Steinitz', 'Capablanca'], 0, 'Adolf Anderssen against Kieseritzky.'],
  [10, 'master', 'patterns', 'Legal\'s mate begins with a queen sacrifice through a fake pin.', TF, 0, 'The "pinned" knight moves anyway.'],
  [10, 'master', 'patterns', 'A windmill is a repeated discovered check that wins material each time.', TF, 0, 'Torre–Adams and Torre–Lasker are famous examples.'],
  [10, 'master', 'patterns', 'Damiano\'s mate uses a queen supported by a pawn on the…', ['g- or h-file near the king', 'a-file', 'center', 'back rank only'], 0, 'Queen on h7 or g7 backed by a pawn.'],
  [10, 'master', 'patterns', 'Exchanging when you are ahead in material is usually…', ['Good', 'Bad', 'Illegal', 'Irrelevant'], 0, 'Simplify into a won ending.'],
];
