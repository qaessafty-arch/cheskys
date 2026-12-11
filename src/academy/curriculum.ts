/**
 * The Academy curriculum: eleven levels, from the board itself (level 0) to master patterns
 * (level 10). Every position and move here is replayed by curriculum.test.ts with chess.js, so a
 * demo never shows an illegal move and a practice task always has the solution it claims.
 */
import { VERIFIED_PUZZLES } from '../data/verifiedPuzzles';
import type { Level, Lesson, PracticeTask } from './types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** A practice task built from a verified puzzle: same position and line. */
function fromPuzzle(id: string, prompt: string, hint: string, why: string): PracticeTask {
  const p = VERIFIED_PUZZLES.find(x => x.id === id);
  if (!p) throw new Error(`curriculum: unknown puzzle ${id}`);
  return { id: `pz-${id}`, prompt, fen: p.fen, goal: 'exact', line: p.solutionMoves, hint, why };
}

type LessonDraft = Omit<Lesson, 'level'>;
const L = (lesson: LessonDraft, level: number): Lesson => ({ ...lesson, level });

const level0: LessonDraft[] = [
  {
    id: 'board-coordinates',
    title: 'The board and its names',
    summary: 'Sixty-four squares, each with a name: a file letter and a rank number.',
    objectives: ['Set the board up the right way round', 'Name any square by file and rank', 'Read a move such as e2 to e4'],
    explain: [
      'The board has eight files, a to h from White\'s left, and eight ranks, 1 to 8 from White\'s side. Every square is named by its file then its rank: e4 is the e-file, fourth rank.',
      'The bottom-right square is always light. If the corner by your right hand is dark, turn the board.',
      'White\'s pieces start on ranks 1 and 2, Black\'s on ranks 7 and 8. White always moves first.',
    ],
    demo: {
      fen: START,
      intro: 'Watch the names: each move goes from one named square to another.',
      mark: ['h1', 'a1'],
      steps: [
        { san: 'e4', say: 'The pawn on e2 moves to e4: the e-file, fourth rank.', mark: ['e4'] },
        { san: 'e5', say: 'Black answers from e7 to e5.', mark: ['e5'] },
        { san: 'Nf3', say: 'The knight from g1 lands on f3.', mark: ['f3'] },
      ],
    },
    practice: [
      { id: 'p-d4', prompt: 'Move the pawn from d2 to d4.', fen: START, goal: 'exact', line: ['d4'], hint: 'Find the d-file, then count up to the fourth rank.', why: 'd4: file d, rank 4.' },
      { id: 'p-nf3', prompt: 'Move the knight on g1 to f3.', fen: START, goal: 'exact', line: ['Nf3'], hint: 'The knight is beside the bishop, near the right corner.', why: 'Nf3 is written with N for knight and the square it lands on.' },
    ],
    mistakes: ['Setting the board with a dark square in the right-hand corner.', 'Reading the rank before the file: the letter always comes first.'],
    checkpoint: 'A square is a file letter and a rank number, in that order.',
  },
  {
    id: 'line-pieces',
    title: 'Rook, bishop and queen',
    summary: 'The long-range pieces slide along lines until something blocks them.',
    objectives: ['Move the rook along ranks and files', 'Move the bishop along diagonals', 'Combine both in the queen'],
    explain: [
      'The rook moves any distance along its rank or file. The bishop moves any distance diagonally, so it stays on squares of one colour for the whole game.',
      'The queen moves like a rook and a bishop together. None of these pieces can jump: the first piece in the way stops them, and an enemy piece there can be captured.',
    ],
    demo: {
      fen: '7k/8/8/r7/8/8/8/4Q1K1 w - - 0 1',
      intro: 'The queen on e1 sees the rook on a5 along the diagonal e1–a5.',
      mark: ['e1', 'a5'],
      steps: [{ san: 'Qxa5', say: 'Nothing blocks the diagonal, so the queen captures.', mark: ['a5'] }],
    },
    practice: [
      { id: 'p-rook', prompt: 'Capture the knight with the rook.', fen: '4k3/n7/8/8/8/8/8/R3K3 w - - 0 1', goal: 'exact', line: ['Rxa7'], hint: 'The rook and the knight share the a-file.', why: 'The a-file is open from a1 to a7.' },
      { id: 'p-bishop', prompt: 'Capture the pawn with the bishop.', fen: '4k3/7p/8/8/8/8/2B5/4K3 w - - 0 1', goal: 'exact', line: ['Bxh7'], hint: 'Follow the diagonal from c2 up to the right.', why: 'c2, d3, e4, f5, g6, h7: one unbroken diagonal.' },
      { id: 'p-queen', prompt: 'Capture the rook with the queen.', fen: '7k/8/8/r7/8/8/8/4Q1K1 w - - 0 1', goal: 'exact', line: ['Qxa5'], hint: 'The queen can also move like a bishop.', why: 'The queen uses the diagonal e1–a5.' },
    ],
    mistakes: ['Moving a bishop onto a square of the other colour.', 'Sliding through a piece: long-range pieces cannot jump.'],
    checkpoint: 'Rooks: lines. Bishops: diagonals. Queen: both. None of them jump.',
  },
  {
    id: 'knight-king-pawn',
    title: 'Knight, king and pawn',
    summary: 'The knight jumps, the king steps, the pawn marches forward and captures diagonally.',
    objectives: ['Move the knight in an L and jump over pieces', 'Step the king one square in any direction', 'Push and capture with pawns'],
    explain: [
      'The knight moves two squares in one direction and one to the side, an L shape, and it is the only piece that jumps over others.',
      'The king moves one square in any direction. Pawns move straight forward, one square (two from their starting rank), but capture one square diagonally forward.',
    ],
    demo: {
      fen: '4k3/8/8/8/3n4/4P3/8/4K3 w - - 0 1',
      intro: 'The pawn on e3 cannot move onto d4 straight ahead of it, but it can capture there diagonally.',
      mark: ['e3', 'd4'],
      steps: [{ san: 'exd4', say: 'Pawns capture diagonally forward.', mark: ['d4'] }],
    },
    practice: [
      { id: 'p-knight', prompt: 'Capture the rook with the knight.', fen: '4k3/8/5r2/8/4N3/8/8/4K3 w - - 0 1', goal: 'exact', line: ['Nxf6+'], hint: 'Two squares up, one to the right.', why: 'e4 to f6 is an L jump; it even checks the king.' },
      { id: 'p-pawn', prompt: 'Capture the knight with the pawn.', fen: '4k3/8/8/8/3n4/4P3/8/4K3 w - - 0 1', goal: 'exact', line: ['exd4'], hint: 'Pawns capture diagonally.', why: 'e3 takes on d4.' },
      { id: 'p-king', prompt: 'The pawn is checking your king. Capture it with the king.', fen: '4k3/8/8/8/8/8/3p4/4K3 w - - 0 1', goal: 'exact', line: ['Kxd2'], hint: 'The king can capture any unprotected piece next to it.', why: 'Nothing defends d2, so the king takes it.' },
    ],
    mistakes: ['Moving a pawn backwards or capturing straight ahead.', 'Walking the king next to the enemy king.'],
    checkpoint: 'Only the knight jumps; pawns capture diagonally.',
  },
];

const level1: LessonDraft[] = [
  {
    id: 'check',
    title: 'Check and how to escape it',
    summary: 'A king under attack is in check, and check must be answered at once.',
    objectives: ['Recognise check', 'Escape check three ways: move, block, capture', 'Give check'],
    explain: [
      'When a piece attacks the king, the king is in check. The player in check must get out of it on the very next move.',
      'There are three ways out: move the king, block the line of attack, or capture the checking piece. A knight\'s check cannot be blocked.',
    ],
    demo: {
      fen: '4r1k1/8/8/8/8/8/3B4/4K3 w - - 0 1',
      intro: 'The rook on e8 checks the king on e1 down the e-file.',
      mark: ['e8', 'e1'],
      steps: [{ san: 'Be3', say: 'The bishop steps into the line and blocks the check.', mark: ['e3'] }],
    },
    practice: [
      { id: 'p-block', prompt: 'You are in check. Block it with the bishop.', fen: '4r1k1/8/8/8/8/8/3B4/4K3 w - - 0 1', goal: 'exact', line: ['Be3'], hint: 'Put the bishop between the rook and the king.', why: 'Be3 closes the e-file.' },
      { id: 'p-give-check', prompt: 'Give check with the rook.', fen: '6k1/8/8/8/8/8/8/R3K3 w - - 0 1', goal: 'check', line: [], hint: 'The rook must reach the king\'s rank or file.', why: 'Ra8+ attacks the king along the eighth rank.' },
    ],
    mistakes: ['Ignoring a check: a move that leaves your king in check is illegal.', 'Trying to block a knight\'s check.'],
    checkpoint: 'Out of check: move, block or capture.',
  },
  {
    id: 'mate-and-stalemate',
    title: 'Checkmate and stalemate',
    summary: 'Checkmate wins the game; stalemate, with no legal move and no check, is a draw.',
    objectives: ['Tell checkmate from check', 'Recognise stalemate', 'Mate without stalemating'],
    explain: [
      'Checkmate is check with no way out: the game ends and the side giving mate wins.',
      'Stalemate is when the player to move is not in check but has no legal move. The game is a draw, so when you are far ahead, always leave the enemy king a move until you can mate.',
    ],
    demo: {
      fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
      intro: 'Black\'s king is shut in by its own pawns.',
      mark: ['f7', 'g7', 'h7'],
      steps: [{ san: 'Ra8#', say: 'Check along the back rank, and no square to run to: checkmate.', mark: ['a8', 'g8'] }],
    },
    practice: [
      { id: 'p-back-rank', prompt: 'Checkmate in one move.', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', goal: 'mate', line: [], hint: 'The king\'s own pawns trap it on the back rank.', why: 'Ra8# — the back-rank mate.' },
      { id: 'p-not-stalemate', prompt: 'Mate in one — careful, several queen moves are stalemate.', fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', goal: 'mate', line: [], hint: 'Your king guards g7.', why: 'Qg7# is protected by the king; Qg6 would leave Black no move and no check: stalemate.' },
    ],
    mistakes: ['Taking every free piece and stalemating a lone king.', 'Calling check "mate" before checking all three escapes.'],
    checkpoint: 'Mate: check with no escape. Stalemate: no move and no check — a draw.',
  },
  {
    id: 'special-moves',
    title: 'Castling, en passant and promotion',
    summary: 'Three special rules every player must know.',
    objectives: ['Castle on either side', 'Capture en passant', 'Promote a pawn'],
    explain: [
      'Castling moves the king two squares toward a rook and puts the rook on the other side of it. Neither may have moved, the squares between must be empty, and the king may not castle out of, through or into check.',
      'A pawn that moves two squares and lands beside an enemy pawn can be captured as if it had moved one: en passant. It is only allowed on the very next move.',
      'A pawn that reaches the last rank becomes a queen, rook, bishop or knight — almost always a queen.',
    ],
    demo: {
      fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
      intro: 'Black has just played d7–d5, landing beside White\'s pawn on e5.',
      mark: ['d5', 'e5'],
      steps: [{ san: 'exd6', say: 'En passant: the e5 pawn captures as if Black had stopped on d6.', mark: ['d6'] }],
    },
    practice: [
      { id: 'p-castle', prompt: 'Castle kingside.', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', goal: 'exact', line: ['O-O'], hint: 'Move the king two squares toward the h-rook.', why: 'O-O: king to g1, rook to f1.' },
      { id: 'p-en-passant', prompt: 'Capture the d-pawn en passant.', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', goal: 'exact', line: ['exd6'], hint: 'Capture diagonally onto the square the pawn skipped.', why: 'exd6 e.p. — only possible right now.' },
      { id: 'p-promote', prompt: 'Promote the pawn to a queen.', fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', goal: 'exact', line: ['a8=Q+'], hint: 'Push the pawn to the last rank.', why: 'a8=Q, and the new queen checks at once.' },
    ],
    mistakes: ['Castling out of check or through an attacked square.', 'Waiting a move and then trying en passant.'],
    checkpoint: 'Castle for safety, capture en passant at once, promote to a queen.',
  },
];

const level2: LessonDraft[] = [
  {
    id: 'piece-values',
    title: 'What the pieces are worth',
    summary: 'Pawn 1, knight 3, bishop 3, rook 5, queen 9: the arithmetic of trades.',
    objectives: ['Know the point values', 'Pick the most valuable capture', 'Judge a trade'],
    explain: [
      'A common guide: pawn 1, knight 3, bishop 3, rook 5, queen 9. The king is beyond value — losing it loses the game.',
      'Before capturing, compare what you take with what you may lose. Taking a defended piece with a more valuable one can lose material.',
    ],
    demo: {
      fen: '4k3/8/3q4/6p1/4N3/8/8/4K3 w - - 0 1',
      intro: 'The knight can take a pawn on g5 or the queen on d6.',
      mark: ['g5', 'd6'],
      steps: [{ san: 'Nxd6+', say: 'Nine points instead of one — and with check.', mark: ['d6'] }],
    },
    practice: [
      { id: 'p-biggest', prompt: 'Make the most valuable capture.', fen: '4k3/8/3q4/6p1/4N3/8/8/4K3 w - - 0 1', goal: 'exact', line: ['Nxd6+'], hint: 'Count the points of each target.', why: 'The queen is worth nine pawns.' },
      { id: 'p-free-rook', prompt: 'Win material safely.', fen: '4k3/8/4p3/3b4/r7/8/8/3QK3 w - - 0 1', goal: 'exact', line: ['Qxa4+'], hint: 'One target is defended by a pawn; the other is not.', why: 'Qxa4+ wins a free rook; Qxd5 would lose the queen to exd5.' },
    ],
    mistakes: ['Grabbing a defended piece with the queen.', 'Counting the pieces but not the defenders.'],
    checkpoint: 'Before you capture, count: what do you win, and what can be taken back?',
  },
  {
    id: 'hanging-pieces',
    title: 'Hanging pieces',
    summary: 'An attacked piece with no defender is "hanging": save yours, take theirs.',
    objectives: ['Spot your own attacked pieces', 'Defend or move them', 'Capture undefended enemy pieces'],
    explain: [
      'After every move your opponent makes, ask: what does it attack? A piece that is attacked and not defended will be lost unless you act.',
      'You can move it, defend it, or block the attack. The same question works in reverse: look for their pieces nobody protects.',
    ],
    demo: {
      fen: '4k3/8/8/7n/8/8/8/3QK3 w - - 0 1',
      intro: 'Nobody guards the knight on h5.',
      mark: ['h5'],
      steps: [{ san: 'Qxh5+', say: 'A free piece, taken with check.', mark: ['h5'] }],
    },
    practice: [
      { id: 'p-defend', prompt: 'Your knight is attacked by the pawn. Defend it with a pawn.', fen: '4k3/8/8/3p4/4N3/8/3P4/4K3 w - - 0 1', goal: 'exact', line: ['d3'], hint: 'A pawn defends the squares diagonally in front of it.', why: 'd3 protects e4: if dxe4, dxe4 wins the pawn back.' },
      { id: 'p-take-free', prompt: 'Take the piece nobody defends.', fen: '4k3/8/8/7n/8/8/8/3QK3 w - - 0 1', goal: 'exact', line: ['Qxh5+'], hint: 'Look along the queen\'s diagonals.', why: 'd1–h5 is open and the knight has no defender.' },
    ],
    mistakes: ['Answering a threat with a threat of your own that is smaller.', 'Moving a piece away and leaving another undefended.'],
    checkpoint: 'Every move: what is attacked, and what is undefended?',
  },
  {
    id: 'notation',
    title: 'Writing moves down',
    summary: 'Algebraic notation: piece letter, square, and a few symbols.',
    objectives: ['Read and write moves', 'Use x, +, # and =', 'Read castling as O-O and O-O-O'],
    explain: [
      'A move is the piece letter (K, Q, R, B, N; nothing for a pawn) and the square it goes to: Nf3, e4. A capture adds x: Bxc6. A pawn capture starts with its file: exd5.',
      '+ marks check, # mate, = promotion (e8=Q). O-O is kingside castling, O-O-O queenside.',
    ],
    demo: {
      fen: START,
      intro: 'Three moves, three ways of writing them.',
      steps: [
        { san: 'e4', say: 'A pawn move: just the square, e4.' },
        { san: 'd5', say: 'Black: d5.' },
        { san: 'exd5', say: 'A pawn capture: its file, x, the square — exd5.', mark: ['d5'] },
      ],
    },
    practice: [
      { id: 'p-nf3-notation', prompt: 'Play Nf3.', fen: START, goal: 'exact', line: ['Nf3'], hint: 'N is the knight; f3 is where it lands.', why: 'Nf3.' },
      { id: 'p-exd5', prompt: 'Play exd5.', fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2', goal: 'exact', line: ['exd5'], hint: 'The e-pawn captures on d5.', why: 'exd5: e-file pawn takes on d5.' },
    ],
    mistakes: ['Writing the starting square instead of the landing square.', 'Forgetting the file letter on a pawn capture.'],
    checkpoint: 'Piece letter, x for a capture, landing square, then + or #.',
  },
];

const level3: LessonDraft[] = [
  {
    id: 'back-rank',
    title: 'Back-rank mates',
    summary: 'A king behind its own pawns can be mated by one rook or queen.',
    objectives: ['Spot a weak back rank', 'Mate with a rook or queen on it', 'Make luft for your own king'],
    explain: [
      'A castled king behind three unmoved pawns has no squares forward. A rook or queen reaching the back rank, with nothing to block, mates.',
      'Defend against it by giving your king a square ("luft"), for example with h3, before trouble arrives.',
    ],
    demo: {
      fen: '6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1',
      intro: 'Black\'s back rank has no defender.',
      steps: [{ san: 'Rd8#', say: 'The rook reaches the eighth rank: mate.', mark: ['d8'] }],
    },
    practice: [
      { id: 'p-rd8', prompt: 'Mate in one.', fen: '6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1', goal: 'mate', line: [], hint: 'Use the open d-file.', why: 'Rd8#.' },
      { id: 'p-two-rooks', prompt: 'Mate in one with the two rooks.', fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1', goal: 'mate', line: [], hint: 'One rook already holds the seventh rank.', why: 'Rb8#: one rook guards the seventh rank, the other checks on the eighth.' },
      fromPuzzle('pattern-back-rank', 'Mate in one.', 'Which rook reaches the back rank?', 'The back rank is undefended.'),
    ],
    mistakes: ['Never giving your own king luft.', 'Checking on the back rank where a piece can block or capture.'],
    checkpoint: 'Pawns in front of a king are shelter — and a cage.',
  },
  {
    id: 'queen-mate',
    title: 'Mate with king and queen',
    summary: 'Push the lone king to the edge, bring your king, and mate.',
    objectives: ['Box the king in with the queen', 'Bring your own king close', 'Deliver mate on the edge'],
    explain: [
      'The queen alone cannot mate: it needs the king\'s help. Use the queen to shrink the enemy king\'s box, a knight\'s move away, then walk your king up.',
      'When the king is on the edge, mate it with the queen on the edge line, protected by your king or far away. Watch for stalemate every move.',
    ],
    demo: {
      fen: '4k3/8/4K3/8/8/8/8/Q7 w - - 0 1',
      intro: 'The kings face each other; the queen is free to check on the back rank.',
      steps: [{ san: 'Qa8#', say: 'The king covers d7, e7 and f7; the queen covers the whole eighth rank.', mark: ['a8'] }],
    },
    practice: [
      { id: 'p-qa8', prompt: 'Mate in one.', fen: '4k3/8/4K3/8/8/8/8/Q7 w - - 0 1', goal: 'mate', line: [], hint: 'Your king guards the seventh rank.', why: 'Qa8#.' },
      { id: 'p-qh8', prompt: 'Mate in one in the corner.', fen: 'k7/8/1K6/8/8/8/7Q/8 w - - 0 1', goal: 'mate', line: [], hint: 'Check along the rank, not the file.', why: 'Qh8#: Qa1+ would let the king out to b8.' },
      fromPuzzle('pattern-queen-king', 'Mate in one.', 'Your king protects the queen.', 'King and queen together.'),
    ],
    mistakes: ['Checking endlessly instead of shrinking the box.', 'Stalemating when the king has one square left.'],
    checkpoint: 'Box, approach, mate — and check for stalemate before every queen move.',
  },
  {
    id: 'rook-mate',
    title: 'Mate with king and rook',
    summary: 'The rook cuts the king off; your king takes the opposition; the rook mates.',
    objectives: ['Cut the king off with the rook', 'Face the kings (opposition)', 'Mate on the edge'],
    explain: [
      'The rook builds a wall the king cannot cross. Shrink it rank by rank, bringing your king up.',
      'When your king stands directly opposite the enemy king on the edge, a rook check along the edge is mate.',
    ],
    demo: {
      fen: '4k3/8/4K3/8/8/8/8/R7 w - - 0 1',
      intro: 'The kings stand in opposition.',
      steps: [{ san: 'Ra8#', say: 'The rook checks along the edge; the king covers the escape squares.', mark: ['a8'] }],
    },
    practice: [
      { id: 'p-ra8', prompt: 'Mate in one.', fen: '4k3/8/4K3/8/8/8/8/R7 w - - 0 1', goal: 'mate', line: [], hint: 'Kings opposite each other: check along the edge.', why: 'Ra8#.' },
      { id: 'p-rh8', prompt: 'Mate in one in the corner.', fen: 'k7/8/1K6/8/8/8/8/7R w - - 0 1', goal: 'mate', line: [], hint: 'Use the eighth rank.', why: 'Rh8#.' },
      fromPuzzle('pattern-rook-ladder', 'Mate in two with the rook ladder.', 'Check, push, then mate on the next rank.', 'The rooks take turns.'),
    ],
    mistakes: ['Letting your rook be attacked by the king.', 'Checking from close up where the king can take the rook.'],
    checkpoint: 'Wall, opposition, edge check.',
  },
];

const level4: LessonDraft[] = [
  {
    id: 'center',
    title: 'Fight for the center',
    summary: 'Pieces in the middle reach more squares; pawns on e4 and d4 claim it.',
    objectives: ['Occupy the center with pawns', 'Attack the opponent\'s center', 'Develop toward the center'],
    explain: [
      'The four central squares, d4, e4, d5 and e5, are the most valuable. A knight in the center reaches eight squares; in a corner, two.',
      'Open with a central pawn, then develop pieces that support and attack the center.',
    ],
    demo: {
      fen: START,
      intro: 'A classical start.',
      steps: [
        { san: 'e4', say: 'White claims e4 and opens lines for the queen and bishop.', mark: ['e4'] },
        { san: 'e5', say: 'Black replies symmetrically.', mark: ['e5'] },
        { san: 'Nf3', say: 'The knight develops and attacks e5.', mark: ['e5'] },
        { san: 'Nc6', say: 'Black defends.' },
      ],
    },
    practice: [
      { id: 'p-e4', prompt: 'Open by taking the center with the e-pawn, two squares.', fen: START, goal: 'exact', line: ['e4'], alsoAccept: ['d4'], hint: 'Push a center pawn two squares.', why: 'e4 claims the center and frees two pieces.' },
      { id: 'p-nf3-attack', prompt: 'Develop a knight that attacks Black\'s center pawn.', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2', goal: 'exact', line: ['Nf3'], hint: 'Which knight jump reaches e5?', why: 'Nf3 develops with a threat on e5.' },
    ],
    mistakes: ['Opening with edge pawns (a4, h4).', 'Moving the same piece many times.'],
    checkpoint: 'Center pawns first, then pieces toward the center.',
  },
  {
    id: 'development',
    title: 'Develop your pieces',
    summary: 'Get knights and bishops off the back rank before starting an attack.',
    objectives: ['Develop knights before bishops', 'Aim bishops at useful diagonals', 'Avoid early queen trips'],
    explain: [
      'Every piece still on its starting square is not playing. Bring out knights and bishops, then castle, then connect the rooks.',
      'An early queen sortie often loses time: the opponent develops while chasing it.',
    ],
    demo: {
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
      intro: 'The Italian Game begins.',
      steps: [{ san: 'Bc4', say: 'The bishop eyes f7, the weakest square near Black\'s king.', mark: ['f7'] }],
    },
    practice: [
      { id: 'p-bc4', prompt: 'Develop the bishop toward f7.', fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', goal: 'exact', line: ['Bc4'], alsoAccept: ['Bb5'], hint: 'The light-squared bishop has two good diagonals.', why: 'Bc4 (the Italian) or Bb5 (the Ruy Lopez) both develop with purpose.' },
      { id: 'p-bf4', prompt: 'Develop the dark-squared bishop outside the pawn chain.', fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq d6 0 2', goal: 'exact', line: ['Bf4'], hint: 'Bring it out before playing e3.', why: 'Bf4: the London setup — the bishop is not shut in by e3.' },
    ],
    mistakes: ['Bringing the queen out early.', 'Leaving a bishop locked behind its own pawns.'],
    checkpoint: 'Knights, bishops, castle — then plan.',
  },
  {
    id: 'king-safety',
    title: 'King safety',
    summary: 'Castle early and keep the pawns in front of your king.',
    objectives: ['Castle in the opening', 'Defend against early attacks on f7/f2', 'Keep the king\'s pawn shield'],
    explain: [
      'In the center the king is exposed to open files. Castling tucks it away and brings a rook toward the middle.',
      'The squares f7 and f2 are guarded only by the king at the start: many quick mates hit them.',
    ],
    demo: {
      fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      intro: 'Both sides have developed; White can castle now.',
      steps: [{ san: 'O-O', say: 'The king is safe and the rook joins the game.', mark: ['g1', 'f1'] }],
    },
    practice: [
      { id: 'p-castle-italian', prompt: 'Make your king safe.', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', goal: 'exact', line: ['O-O'], hint: 'The squares between king and rook are empty.', why: 'O-O.' },
      { id: 'p-stop-scholar', prompt: 'Black to move: the queen threatens Qxf7#. Stop it with a gain of time.', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', goal: 'exact', line: ['g6'], hint: 'Attack the queen and cover the f7 threat.', why: 'g6 attacks the queen and closes the diagonal from h5 to f7.' },
    ],
    mistakes: ['Delaying castling to grab pawns.', 'Pushing the pawns in front of the castled king without reason.'],
    checkpoint: 'Castle early; guard f7 and f2.',
  },
];

const level5: LessonDraft[] = [
  {
    id: 'forks',
    title: 'Forks',
    summary: 'One piece attacks two targets at once; only one can be saved.',
    objectives: ['Find knight forks', 'Use pawn forks', 'Fork with check'],
    explain: [
      'A fork is one piece attacking two at the same time. Knights are the classic forkers because their attack cannot be blocked.',
      'The strongest forks include check: the opponent must answer the check, and you take the other piece.',
    ],
    demo: {
      fen: '4k3/8/q7/1N6/8/8/8/4K3 w - - 0 1',
      intro: 'The knight can reach a square that hits both king and queen.',
      mark: ['c7'],
      steps: [
        { san: 'Nc7+', say: 'Check — and the queen is attacked too.', mark: ['e8', 'a6'] },
        { san: 'Kd7', say: 'The king must move.' },
        { san: 'Nxa6', say: 'The queen falls.', mark: ['a6'] },
      ],
    },
    practice: [
      { id: 'p-royal-fork', prompt: 'Win the queen with a fork.', fen: '4k3/8/q7/1N6/8/8/8/4K3 w - - 0 1', goal: 'exact', line: ['Nc7+', 'Kd7', 'Nxa6'], hint: 'Find a check that also attacks a6.', why: 'Nc7+ forks king and queen.' },
      { id: 'p-pawn-fork', prompt: 'Fork two pieces with a pawn.', fen: '4k3/8/8/2n1b3/8/3P4/8/4K3 w - - 0 1', goal: 'exact', line: ['d4'], hint: 'A pawn attacks the two squares diagonally ahead.', why: 'd4 hits c5 and e5 at once.' },
      fromPuzzle('pattern-knight-fork', 'Find the fork.', 'A knight check wins material.', 'King and rook are on knight-fork squares.'),
    ],
    mistakes: ['Forking two pieces when one of them can take the forker.', 'Missing the opponent\'s fork squares near your king and queen.'],
    checkpoint: 'Two targets, one attacker — best with check.',
  },
  {
    id: 'pins',
    title: 'Pins',
    summary: 'A pinned piece cannot move without exposing something more valuable behind it.',
    objectives: ['Pin a piece to the king', 'Attack a pinned piece again', 'Tell absolute pins from relative ones'],
    explain: [
      'A bishop, rook or queen pins when it attacks a piece that shields a more valuable one behind. Pinned to the king, the piece cannot legally move at all.',
      'Pile up on a pinned piece: it cannot run, so attack it again with a pawn or another piece.',
    ],
    demo: {
      fen: '4k3/8/2n5/8/3P4/8/8/4KB2 w - - 0 1',
      intro: 'The knight on c6 stands on the diagonal to e8.',
      steps: [
        { san: 'Bb5', say: 'The knight is pinned to its king.', mark: ['b5', 'c6', 'e8'] },
        { san: 'Kd8', say: 'Black unpins too late — the knight is still hit.' },
        { san: 'd5', say: 'Attack it again with a pawn.', mark: ['c6'] },
      ],
    },
    practice: [
      { id: 'p-pin', prompt: 'Pin the knight to the king.', fen: '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', goal: 'exact', line: ['Bb5'], hint: 'Put the bishop on the diagonal through c6 and e8.', why: 'Bb5 pins: the knight may not move.' },
      { id: 'p-pile-on', prompt: 'The knight is pinned. Attack it again.', fen: '4k3/8/2n5/1B6/3P4/8/8/4K3 w - - 0 1', goal: 'exact', line: ['d5'], hint: 'A pawn attack on a pinned piece is deadly.', why: 'd5: the pinned knight cannot escape.' },
      fromPuzzle('pattern-pin-queen', 'Win material with a pin.', 'Line up the queen with the king.', 'A pin on the queen.'),
    ],
    mistakes: ['Moving a piece pinned to the queen and losing the queen.', 'Pinning a piece that is defended twice.'],
    checkpoint: 'Pin it, then attack it again.',
  },
  {
    id: 'skewers',
    title: 'Skewers',
    summary: 'A reversed pin: attack the valuable piece in front, take the one behind.',
    objectives: ['Skewer king and queen', 'Skewer along ranks and files', 'Check before capturing'],
    explain: [
      'In a skewer the more valuable piece is in front. When it moves out of the attack, the piece behind it is taken.',
      'Checks make the best skewers: the king must move and the piece behind falls.',
    ],
    demo: {
      fen: '6q1/8/8/3k4/8/8/8/3B3K w - - 0 1',
      intro: 'King on d5, queen on g8: the same diagonal.',
      steps: [
        { san: 'Bb3+', say: 'Check along the diagonal.', mark: ['b3', 'd5', 'g8'] },
        { san: 'Ke5', say: 'The king steps aside.' },
        { san: 'Bxg8', say: 'The queen behind it falls.' },
      ],
    },
    practice: [
      { id: 'p-bishop-skewer', prompt: 'Win the queen with a skewer.', fen: '6q1/8/8/3k4/8/8/8/3B3K w - - 0 1', goal: 'exact', line: ['Bb3+', 'Ke5', 'Bxg8'], hint: 'Check along the diagonal shared by king and queen.', why: 'Bb3+ skewers king and queen.' },
      { id: 'p-rook-skewer', prompt: 'Win the queen with a rook skewer.', fen: '8/8/3k3q/8/8/8/8/R5K1 w - - 0 1', goal: 'exact', line: ['Ra6+', 'Ke5', 'Rxh6'], hint: 'King and queen share the sixth rank.', why: 'Ra6+ and Rxh6.' },
      fromPuzzle('pattern-skewer-rook', 'Find the skewer.', 'Check first.', 'King in front, rook behind.'),
    ],
    mistakes: ['Skewering from a square where the front piece can capture you.'],
    checkpoint: 'Valuable piece in front: check it, take what is behind.',
  },
];

const level6: LessonDraft[] = [
  {
    id: 'discovered-attacks',
    title: 'Discovered attacks',
    summary: 'Move one piece out of the way and the piece behind it attacks.',
    objectives: ['Line up a piece behind another', 'Move the front piece with a threat', 'Win material with two threats'],
    explain: [
      'When a piece moves off a line, the rook, bishop or queen behind it suddenly attacks. If the moving piece makes its own threat — best of all a check — the opponent cannot meet both.',
    ],
    demo: {
      fen: '4q3/7k/8/8/8/8/4B3/4R1K1 w - - 0 1',
      intro: 'The bishop on e2 blocks the rook from the queen on e8.',
      steps: [
        { san: 'Bd3+', say: 'The bishop checks the king and uncovers the rook.', mark: ['d3', 'e8'] },
        { san: 'Kh8', say: 'Black must answer the check.' },
        { san: 'Rxe8+', say: 'The rook takes the queen.' },
      ],
    },
    practice: [
      { id: 'p-discovery', prompt: 'Win the queen with a discovered attack.', fen: '4q3/7k/8/8/8/8/4B3/4R1K1 w - - 0 1', goal: 'exact', line: ['Bd3+', 'Kh8', 'Rxe8+'], hint: 'Move the bishop with check.', why: 'Bd3+ uncovers Re1 against the queen.' },
      fromPuzzle('pattern-discovered-check', 'Use the discovered check.', 'Move the front piece with check.', 'The rook behind does the damage.'),
    ],
    mistakes: ['Moving the front piece to a square where it is simply lost.'],
    checkpoint: 'Front piece moves with a threat; back piece strikes.',
  },
  {
    id: 'double-check',
    title: 'Double check',
    summary: 'Two pieces give check at once: only a king move can answer it.',
    objectives: ['Recognise double check', 'Deliver it from a discovery', 'Mate with it'],
    explain: [
      'If the piece that moves gives check and also uncovers a second check, it is double check. Blocking or capturing one checker leaves the other, so the king must move.',
      'If the king has no square, double check is mate, even when the checking pieces are attackable.',
    ],
    demo: {
      fen: '3qkb2/3p1p2/8/8/4N3/8/8/4R1K1 w - - 0 1',
      intro: 'Rook on e1, knight on e4, king on e8.',
      steps: [{ san: 'Nf6#', say: 'Knight and rook check together; the king is boxed in: mate.', mark: ['f6', 'e1', 'e8'] }],
    },
    practice: [
      { id: 'p-double', prompt: 'Give double check.', fen: '4k3/3p1p2/8/8/4N3/8/8/4R1K1 w - - 0 1', goal: 'double-check', line: [], hint: 'Move the knight with check, opening the e-file.', why: 'Nd6 or Nf6: two checks at once.' },
      { id: 'p-double-mate', prompt: 'Mate in one with a double check.', fen: '3qkb2/3p1p2/8/8/4N3/8/8/4R1K1 w - - 0 1', goal: 'mate', line: [], hint: 'Two checks, and every escape square is blocked.', why: 'Nf6# (or Nd6#): no single move stops both checks.' },
    ],
    mistakes: ['Answering double check with a block or capture: it is illegal.'],
    checkpoint: 'Double check: the king must move.',
  },
  {
    id: 'removing-defender',
    title: 'Removing the defender',
    summary: 'Capture or chase away the piece that guards a key square.',
    objectives: ['Find what a defender guards', 'Remove it by capture or deflection', 'Follow up on the unguarded square'],
    explain: [
      'Often a single piece is all that stops a mate or saves material. Remove it — trade it off, capture it, or force it away — and the target falls.',
    ],
    demo: {
      fen: '5rk1/p4ppp/5n2/6B1/8/3Q4/2B2PPP/6K1 w - - 0 1',
      intro: 'The knight on f6 is the only guard of h7.',
      mark: ['f6', 'h7'],
      steps: [
        { san: 'Bxf6', say: 'Remove the defender.', mark: ['f6'] },
        { san: 'gxf6', say: 'Black takes back.' },
        { san: 'Qxh7#', say: 'h7 has no guard: mate.', mark: ['h7'] },
      ],
    },
    practice: [
      { id: 'p-remove', prompt: 'Remove the defender, then mate.', fen: '5rk1/p4ppp/5n2/6B1/8/3Q4/2B2PPP/6K1 w - - 0 1', goal: 'exact', line: ['Bxf6', 'gxf6', 'Qxh7#'], hint: 'What guards h7?', why: 'Bxf6 removes the knight; Qxh7# follows.' },
      fromPuzzle('pattern-overload', 'Exploit the overloaded defender.', 'One piece cannot guard two things.', 'An overloaded piece gives way.'),
    ],
    mistakes: ['Removing the defender with a piece that is then simply lost, with no follow-up.'],
    checkpoint: 'Ask what each defender guards — and take it away.',
  },
];

const level7: LessonDraft[] = [
  {
    id: 'pawn-structure',
    title: 'Pawn structure',
    summary: 'Passed, isolated and doubled pawns shape the whole game.',
    objectives: ['Create and push passed pawns', 'Attack isolated pawns', 'Understand weak squares'],
    explain: [
      'A passed pawn has no enemy pawn in front of it or on the files beside: it can run to promotion and must be watched.',
      'An isolated pawn has no friendly pawns beside it. It must be defended by pieces, and the square in front of it is a fine home for an enemy piece.',
    ],
    demo: {
      fen: '4k3/pp3ppp/8/3p4/8/8/PP3PPP/2R3K1 w - - 0 1',
      intro: 'Black\'s d-pawn is isolated.',
      mark: ['d5'],
      steps: [{ san: 'Rd1', say: 'The rook attacks it down the open file.', mark: ['d5'] }],
    },
    practice: [
      { id: 'p-isolani', prompt: 'Attack the isolated pawn.', fen: '4k3/pp3ppp/8/3p4/8/8/PP3PPP/2R3K1 w - - 0 1', goal: 'exact', line: ['Rd1'], hint: 'Use the open file.', why: 'Rd1 hits d5, which no pawn can defend.' },
      { id: 'p-passer', prompt: 'Push the passed pawn.', fen: '4k3/p7/8/3P4/8/8/8/4K3 w - - 0 1', goal: 'exact', line: ['d6'], hint: 'No black pawn can stop it.', why: 'Passed pawns must be pushed.' },
      fromPuzzle('pattern-breakthrough', 'Break through with the pawns.', 'Sacrifice pawns to make one passer.', 'Three against three, and one gets through.'),
    ],
    mistakes: ['Creating weaknesses with needless pawn moves.', 'Letting an enemy passed pawn run unwatched.'],
    checkpoint: 'Passed pawns must be pushed; isolated pawns must be attacked.',
  },
  {
    id: 'files-outposts',
    title: 'Open files and outposts',
    summary: 'Rooks love open files; knights love protected squares the enemy pawns cannot hit.',
    objectives: ['Put rooks on open files', 'Find outposts', 'Plant a knight on one'],
    explain: [
      'An open file has no pawns on it. A rook there reaches deep into the enemy camp.',
      'An outpost is a square your pawn protects and no enemy pawn can attack. A knight there is often as strong as a rook.',
    ],
    demo: {
      fen: '4k3/pp3ppp/3p4/8/4P3/2N5/PP3PPP/4K3 w - - 0 1',
      intro: 'd5 is protected by e4 and no black pawn can challenge it.',
      mark: ['d5'],
      steps: [{ san: 'Nd5', say: 'The knight takes up its outpost.', mark: ['d5'] }],
    },
    practice: [
      { id: 'p-outpost', prompt: 'Plant the knight on the outpost.', fen: '4k3/pp3ppp/3p4/8/4P3/2N5/PP3PPP/4K3 w - - 0 1', goal: 'exact', line: ['Nd5'], hint: 'Look for the square e4 protects.', why: 'Nd5: protected, and no pawn can chase it.' },
      { id: 'p-open-file', prompt: 'Put a rook on an open file.', fen: 'r4rk1/ppp2ppp/8/8/8/8/PPP2PPP/R4RK1 w - - 0 1', goal: 'exact', line: ['Rad1'], alsoAccept: ['Rae1', 'Rfd1', 'Rfe1'], hint: 'The d- and e-files have no pawns.', why: 'A rook on an open file controls it.' },
    ],
    mistakes: ['Putting a knight where a pawn can kick it.', 'Leaving rooks behind closed files.'],
    checkpoint: 'Rooks to open files, knights to outposts.',
  },
  {
    id: 'piece-activity',
    title: 'Piece activity',
    summary: 'Improve your worst piece; in the endgame, the king is a fighter.',
    objectives: ['Find your worst piece', 'Bring it into play', 'Activate the king in the endgame'],
    explain: [
      'When there is no tactic, ask which of your pieces does the least, and give it a better square.',
      'With the queens off, the king is safe enough to walk to the center, where it supports pawns and attacks.',
    ],
    demo: {
      fen: '8/5k2/8/8/8/8/5PPP/6K1 w - - 0 1',
      intro: 'An endgame: the king should head for the center.',
      steps: [{ san: 'Kf1', say: 'Toward the middle of the board.' }],
    },
    practice: [
      { id: 'p-knight-rim', prompt: 'Your knight on a1 does nothing. Bring it toward the center.', fen: '4k3/pp3ppp/8/8/8/8/PP3PPP/N3K3 w - - 0 1', goal: 'exact', line: ['Nb3'], alsoAccept: ['Nc2'], hint: 'A knight on the rim is dim.', why: 'Nb3 or Nc2 heads for d4.' },
      { id: 'p-king-center', prompt: 'Centralise the king.', fen: '8/5k2/8/8/8/8/5PPP/6K1 w - - 0 1', goal: 'exact', line: ['Kf1'], hint: 'In the endgame the king belongs in the center.', why: 'Kf1, heading for e2 and the center.' },
    ],
    mistakes: ['Leaving the king in the corner when the queens are gone.'],
    checkpoint: 'Improve the worst piece.',
  },
];

const level8: LessonDraft[] = [
  {
    id: 'opposition',
    title: 'King and pawn endings',
    summary: 'Opposition decides who gets through.',
    objectives: ['Take the opposition', 'Escort a pawn to promotion', 'Use the rule of the square'],
    explain: [
      'Kings in opposition stand facing each other with one square between. The side that does not have to move holds the opposition and keeps the other king out.',
      'The rule of the square: draw a square from the pawn to its promotion rank. If the defending king can step into it, it catches the pawn.',
    ],
    demo: {
      fen: '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1',
      intro: 'White wants to escort the pawn.',
      steps: [{ san: 'Ke4', say: 'White takes the opposition: Black must give way.', mark: ['e4', 'e6'] }],
    },
    practice: [
      { id: 'p-opposition', prompt: 'Take the opposition.', fen: '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1', goal: 'exact', line: ['Ke4'], hint: 'Face the king with one square between.', why: 'Ke4: now Black must step aside.' },
      { id: 'p-square', prompt: 'The black king is outside the square. Run!', fen: '8/8/8/P7/8/8/7k/K7 w - - 0 1', goal: 'exact', line: ['a6'], hint: 'Count the moves to promotion.', why: 'Three moves to a8; the king needs more.' },
      fromPuzzle('pattern-promotion', 'Promote with check.', 'Reach the last rank.', 'The new queen arrives with check.'),
    ],
    mistakes: ['Pushing the pawn before the king is in front of it.'],
    checkpoint: 'King in front, opposition, then the pawn.',
  },
  {
    id: 'rook-endgames',
    title: 'Rook endgames',
    summary: 'Rooks belong behind passed pawns; the bridge wins the Lucena.',
    objectives: ['Put the rook behind a passed pawn', 'Cut the enemy king off', 'Build a bridge'],
    explain: [
      'A rook behind a passed pawn supports it more as it advances; a rook in front of it blocks it.',
      'In the Lucena position, the attacking king is in front of its pawn. Cut the enemy king off, then bring the rook to the fourth rank to shield your king from checks: "building a bridge".',
    ],
    demo: {
      fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
      intro: 'The Lucena position.',
      steps: [
        { san: 'Rd1+', say: 'Push the black king away.' },
        { san: 'Ke7', say: 'It steps aside.' },
        { san: 'Rd4', say: 'The bridge: the rook will block checks on the fourth rank.', mark: ['d4'] },
      ],
    },
    practice: [
      { id: 'p-behind', prompt: 'Put the rook behind the passed pawn.', fen: '8/5k2/8/P7/8/8/6K1/7R w - - 0 1', goal: 'exact', line: ['Ra1'], hint: 'Behind means on the same file, further back.', why: 'Ra1 supports the a-pawn all the way.' },
      { id: 'p-bridge', prompt: 'Start the Lucena: cut the king off, then build the bridge.', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', goal: 'exact', line: ['Rd1+', 'Ke7', 'Rd4'], hint: 'Check on the d-file first.', why: 'Rd1+ and Rd4.' },
    ],
    mistakes: ['Putting the rook in front of its own passed pawn.'],
    checkpoint: 'Rooks behind passed pawns.',
  },
  {
    id: 'endgame-technique',
    title: 'Converting an advantage',
    summary: 'When ahead, trade pieces, not pawns, and keep it simple.',
    objectives: ['Trade when ahead', 'Avoid counterplay', 'Promote safely'],
    explain: [
      'Each trade makes an extra piece count for more. Trade pieces when you are ahead, keep pawns, and stop the opponent\'s tricks before pressing on.',
    ],
    demo: {
      fen: '4k3/8/8/8/8/8/4P3/R3K2r w Q - 0 1',
      intro: 'White is a pawn up but the black rook is active.',
      steps: [{ san: 'Kf2', say: 'Out of check, and the king heads for the center before the rook can do harm.' }],
    },
    practice: [
      { id: 'p-trade', prompt: 'You are a knight up. Offer the trade of rooks.', fen: '3rk3/8/8/8/8/2N5/8/5RK1 w - - 0 1', goal: 'exact', line: ['Rd1'], hint: 'Challenge the rook on the open file.', why: 'Rd1: with the rooks gone, the extra knight wins easily.' },
    ],
    mistakes: ['Grabbing pawns while the opponent gets counterplay.'],
    checkpoint: 'Ahead in material? Trade pieces.',
  },
];

const level9: LessonDraft[] = [
  {
    id: 'forcing-moves',
    title: 'Checks, captures, threats',
    summary: 'Look at forcing moves first: they limit the opponent\'s replies.',
    objectives: ['List every check and capture', 'Calculate forcing lines to the end', 'Spot mating nets'],
    explain: [
      'Before choosing a move, list every check, every capture and every threat, for both sides. Forcing moves leave the opponent few answers, so you can calculate them to the end.',
    ],
    demo: {
      fen: '3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1',
      intro: 'Doubled rooks on the open e-file.',
      steps: [
        { san: 'Re8+', say: 'Check first.' },
        { san: 'Rxe8', say: 'Forced.' },
        { san: 'Rxe8#', say: 'The second rook mates.' },
      ],
    },
    practice: [
      { id: 'p-doubled', prompt: 'Mate in two.', fen: '3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1', goal: 'exact', line: ['Re8+', 'Rxe8', 'Rxe8#'], hint: 'Start with a check.', why: 'Re8+ Rxe8 Rxe8#.' },
      fromPuzzle('pattern-back-rank-interference', 'Mate in two.', 'A check forces a block; then capture.', 'Forcing moves all the way.'),
      fromPuzzle('pattern-loose-knight', 'Win material with forcing moves.', 'Take, and answer the check.', 'Loose pieces drop off.'),
    ],
    mistakes: ['Playing the first good-looking move without checking forcing replies.'],
    checkpoint: 'Checks, captures, threats — for both sides.',
  },
  {
    id: 'combinations',
    title: 'Combinations',
    summary: 'A sacrifice followed by forcing moves that win more than it gave.',
    objectives: ['Sacrifice to open the king', 'Calculate the whole sequence', 'Recognise when it fails'],
    explain: [
      'A combination gives material for a forced gain. Every move must be forcing enough that the opponent has no time to fix things.',
    ],
    demo: {
      fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16',
      intro: 'Morphy, the Opera Game, 1858.',
      steps: [
        { san: 'Qb8+', say: 'The queen sacrifice.' },
        { san: 'Nxb8', say: 'Forced.' },
        { san: 'Rd8#', say: 'Rook and bishop mate.' },
      ],
    },
    practice: [
      fromPuzzle('game-opera-1858', 'Finish like Morphy.', 'Give up the queen to deflect the knight.', 'The Opera Game.'),
      fromPuzzle('game-legal-1750', 'Legal\'s mate.', 'Check with the bishop first.', 'The pin on the knight was never real.'),
    ],
    mistakes: ['Sacrificing without seeing the end of the line.'],
    checkpoint: 'Every move of a combination must force.',
  },
  {
    id: 'defence',
    title: 'Calculating defence',
    summary: 'Find the opponent\'s threat before you make yours.',
    objectives: ['Name the threat', 'Find the only move', 'Counterattack with tempo'],
    explain: [
      'After each move, ask what your opponent wants to do next. If it is dangerous, deal with it — ideally with a move that also creates a threat.',
    ],
    demo: {
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
      intro: 'White threatens Qxf7#.',
      mark: ['f7'],
      steps: [{ san: 'g6', say: 'Block the threat and attack the queen.' }],
    },
    practice: [
      { id: 'p-defend-f7', prompt: 'Stop the mate on f7 with tempo.', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', goal: 'exact', line: ['g6'], alsoAccept: ['Qe7', 'Qf6'], hint: 'Cover f7 or block the queen\'s path.', why: 'g6 blocks and gains time; Qe7 and Qf6 also defend f7.' },
    ],
    mistakes: ['Continuing your own plan while ignoring a mate threat.'],
    checkpoint: 'What does my opponent want?',
  },
];

const level10: LessonDraft[] = [
  {
    id: 'mating-patterns',
    title: 'Mating patterns',
    summary: 'Smothered, Arabian and other mates every master knows by sight.',
    objectives: ['Smothered mate', 'Arabian mate', 'Epaulette mate'],
    explain: [
      'Strong players recognise mates by their shape. A smothered mate traps the king among its own pieces and a knight delivers it. In the Arabian mate a rook and knight work together in the corner.',
    ],
    demo: {
      fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1',
      intro: 'The king is surrounded by its own pieces.',
      steps: [{ san: 'Nf7#', say: 'Smothered mate.', mark: ['f7', 'h8'] }],
    },
    practice: [
      { id: 'p-smothered', prompt: 'Smothered mate in one.', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', goal: 'mate', line: [], hint: 'The knight is the only piece that can reach a smothered king.', why: 'Nf7#.' },
      { id: 'p-arabian', prompt: 'Arabian mate in one.', fen: '7k/R7/5N2/8/8/8/8/6K1 w - - 0 1', goal: 'mate', line: [], hint: 'The knight guards h7 and g8.', why: 'Rh7#.' },
      fromPuzzle('pattern-epaulette', 'Epaulette mate.', 'The king\'s own rooks block its escape.', 'Like shoulder boards on a uniform.'),
      fromPuzzle('pattern-smothered', 'Smothered mate.', 'Knight checks a boxed-in king.', 'Philidor\'s legacy.'),
    ],
    mistakes: ['Missing a mate because the pattern is mirrored or shifted.'],
    checkpoint: 'Learn mates as pictures.',
  },
  {
    id: 'sacrifices',
    title: 'Attacking sacrifices',
    summary: 'The Greek gift and other sacrifices that open a castled king.',
    objectives: ['Recognise Bxh7+', 'Follow up with Ng5+ and the queen', 'Check the conditions first'],
    explain: [
      'The Greek gift: a bishop takes on h7 with check, the knight jumps to g5, the queen joins on h5. It works when no defender can cover h7 or g5 in time.',
    ],
    demo: {
      fen: 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 7',
      intro: 'All the conditions are there.',
      steps: [
        { san: 'Bxh7+', say: 'The Greek gift.' },
        { san: 'Kxh7', say: 'Accepted.' },
        { san: 'Ng5+', say: 'The knight joins with check; Qh5 comes next.' },
      ],
    },
    practice: [
      { id: 'p-greek-gift', prompt: 'Begin the Greek gift.', fen: 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 7', goal: 'exact', line: ['Bxh7+', 'Kxh7', 'Ng5+'], hint: 'Sacrifice on h7.', why: 'Bxh7+ Kxh7 Ng5+, then Qh5.' },
      fromPuzzle('game-lasker-thomas-1912', 'Edward Lasker\'s king hunt.', 'Sacrifice the queen on h7.', 'The king is dragged across the board.'),
      fromPuzzle('game-immortal-1851', 'The Immortal Game finish.', 'Check with the knight on g7.', 'Anderssen gave up nearly everything.'),
    ],
    mistakes: ['Sacrificing when a defender covers the key squares.'],
    checkpoint: 'Sacrifice only when you can see the attack through.',
  },
  {
    id: 'masterpieces',
    title: 'Masterpieces',
    summary: 'Classic games where every lesson so far comes together.',
    objectives: ['Combine every pattern', 'Calculate long forcing lines', 'Learn from the masters'],
    explain: [
      'The greatest combinations are built from the simple patterns you know: checks, deflections, double checks and back ranks.',
    ],
    demo: {
      fen: VERIFIED_PUZZLES.find(p => p.id === 'game-reti-tartakower-1910')!.fen,
      intro: 'Réti against Tartakower, Vienna 1910.',
      steps: [
        { san: 'Qd8+', say: 'A queen sacrifice with check.' },
        { san: 'Kxd8', say: 'Forced.' },
        { san: 'Bg5+', say: 'Double check.' },
        { san: 'Kc7', say: 'The only square.' },
        { san: 'Bd8#', say: 'Mate.' },
      ],
    },
    practice: [
      fromPuzzle('game-reti-tartakower-1910', 'Réti\'s combination.', 'Give the queen with check.', 'A double check finishes it.'),
      fromPuzzle('game-evergreen-1852', 'The Evergreen Game.', 'Sacrifice the queen on d7.', 'Anderssen again.'),
      fromPuzzle('game-steinitz-bardeleben-1895', 'Steinitz against von Bardeleben.', 'The rook checks on e7 and never stops.', 'The rook cannot be taken.'),
    ],
    mistakes: ['Stopping the calculation one move too early.'],
    checkpoint: 'Every masterpiece is simple patterns, combined.',
  },
];

const LEVEL_META: Array<Omit<Level, 'lessons'>> = [
  { n: 0, title: 'The Board', tagline: 'Squares, names and how every piece moves', difficulty: 'beginner' },
  { n: 1, title: 'The Rules', tagline: 'Check, mate, stalemate and the special moves', difficulty: 'beginner' },
  { n: 2, title: 'Material', tagline: 'Values, safe captures and notation', difficulty: 'novice' },
  { n: 3, title: 'First Mates', tagline: 'Back rank, queen and rook mates', difficulty: 'novice' },
  { n: 4, title: 'Openings', tagline: 'Center, development, king safety', difficulty: 'intermediate' },
  { n: 5, title: 'Tactics I', tagline: 'Forks, pins and skewers', difficulty: 'intermediate' },
  { n: 6, title: 'Tactics II', tagline: 'Discoveries, double check, removing the defender', difficulty: 'advanced' },
  { n: 7, title: 'Strategy', tagline: 'Pawns, files, outposts and activity', difficulty: 'advanced' },
  { n: 8, title: 'Endgames', tagline: 'Opposition, rook endings, technique', difficulty: 'expert' },
  { n: 9, title: 'Calculation', tagline: 'Forcing moves, combinations, defence', difficulty: 'expert' },
  { n: 10, title: 'Mastery', tagline: 'Mating patterns, sacrifices, masterpieces', difficulty: 'master' },
];

const BY_LEVEL = [level0, level1, level2, level3, level4, level5, level6, level7, level8, level9, level10];

export const LEVELS: Level[] = LEVEL_META.map((m, i) => ({ ...m, lessons: BY_LEVEL[i].map(l => L(l, m.n)) }));

export const LESSONS: Lesson[] = LEVELS.flatMap(l => l.lessons);

export const lessonById = (id: string): Lesson | undefined => LESSONS.find(l => l.id === id);
