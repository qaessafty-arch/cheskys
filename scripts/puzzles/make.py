#!/usr/bin/env python3
"""Makes tactics puzzles for the app and checks each one with Stockfish.

Two careless players (an engine that often picks a lesser move) play each other from random openings. After every mistake the position is
examined: it becomes a puzzle only if exactly one move wins, for every move the solver has to
find. A second, much deeper look then has to agree, or the puzzle is thrown away.

    pip install chess && apt-get install stockfish
    python3 scripts/puzzles/make.py out.jsonl --seconds 600 --seed 1
"""
import argparse, json, random, shutil, time
import chess, chess.engine

VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 100}
GLANCE, FAST, DEEP = chess.engine.Limit(depth=7), chess.engine.Limit(depth=12), chess.engine.Limit(depth=20, time=4)


def top_two(engine, board, limit):
    info = engine.analyse(board, limit, multipv=2)
    best = info[0]
    second = info[1]["score"].pov(board.turn) if len(info) > 1 else None
    return best["pv"], best["score"].pov(board.turn), second


def only_winner(best, second):
    """Whether the best move wins and nothing else comes close."""
    if best.is_mate() and best.mate() > 0:
        if second is None:
            return True
        # The player is told to mate, so only another forced mate would be a second right answer.
        return best.mate() <= 4 and not (second.is_mate() and second.mate() > 0)
    b = best.score(mate_score=100000)
    s = -100000 if second is None else second.score(mate_score=100000)
    return b >= 300 and s < 120 and b - s >= 250


def solve(engine, board, limit):
    """The forced line from here, ending on the solver's last only move, or None."""
    b, line = board.copy(), []
    for _ in range(5):
        if len(list(b.legal_moves)) < 2:
            break
        pv, best, second = top_two(engine, b, limit)
        if not only_winner(best, second) or len(pv) == 0:
            break
        mate_in = best.mate() if best.is_mate() else None
        line.append((pv[0], mate_in, best.score(mate_score=100000)))
        b.push(pv[0])
        if b.is_game_over() or len(pv) < 2:
            break
        line.append((pv[1], None, None))
        b.push(pv[1])
    if line and line[-1][2] is None:
        line.pop()  # end on the solver's move
    return line


def material(board, side):
    return sum(VALUE[p.piece_type] * (1 if p.color == side else -1) for p in board.piece_map().values() if p.piece_type != chess.KING)


def kind(board, moves):
    side, end = board.turn, board.copy()
    for m in moves:
        end.push(m)
    solver_moves = (len(moves) + 1) // 2
    if end.is_checkmate():
        return f"Mate in {solver_moves}"
    first, after = moves[0], board.copy()
    mover = board.piece_at(first.from_square).piece_type
    captured = board.piece_at(first.to_square)
    after.push(first)
    if first.promotion or len(board.piece_map()) <= 10:
        return "Endgame"
    if captured and not board.is_attacked_by(not side, first.to_square):
        return "Hanging Piece"
    if len(moves) >= 3 and VALUE[mover] >= 3 and VALUE[mover] - (VALUE[captured.piece_type] if captured else 0) >= 2 and moves[1].to_square == first.to_square:
        return "Sacrifice"
    if after.is_check() and first.to_square not in after.checkers():
        return "Discovered Attack"
    targets = [s for s in after.attacks(first.to_square) if (p := after.piece_at(s)) and p.color != side and (VALUE[p.piece_type] > VALUE[mover] or not after.is_attacked_by(not side, s) or p.piece_type == chess.KING) and p.piece_type != chess.PAWN]
    if len(targets) >= 2 and len(moves) >= 3 and moves[2].from_square == first.to_square and moves[2].to_square in targets:
        return "Fork"
    return "Winning Move"


def rating(board, moves, cat, found_at):
    """A starting guess at how hard it is, from length, how early the engine sees it, and how loud the moves are."""
    r = 700 + 320 * ((len(moves) - 1) // 2) + 45 * max(0, found_at - 3)
    b = board.copy()
    for i, m in enumerate(moves):
        if i % 2 == 0:
            quiet = not b.is_capture(m) and not b.gives_check(m)
            r += 180 if quiet else 0
            p, c = b.piece_at(m.from_square), b.piece_at(m.to_square)
            if b.is_attacked_by(not b.turn, m.to_square) and VALUE[p.piece_type] - (VALUE[c.piece_type] if c else 0) >= 2 and p.piece_type != chess.KING:
                r += 160  # gives something up
        b.push(m)
    if cat == "Hanging Piece":
        r -= 150
    return max(500, min(2500, int(round(r / 25) * 25)))


def seen_from(engine, board, move):
    """The first search depth from which the engine always prefers the right move."""
    first = None
    with engine.analysis(board, chess.engine.Limit(depth=14)) as a:
        for info in a:
            if "pv" in info and "depth" in info and info.get("multipv", 1) == 1 and not info.get("upperbound") and not info.get("lowerbound"):
                if info["pv"][0] == move:
                    first = first or info["depth"]
                else:
                    first = None
    return first or 14


def worth(board, line):
    """The moves of a line that makes a good puzzle, or an empty list."""
    if not line:
        return []
    moves, end = [m for m, _, _ in line], board.copy()
    for m in moves:
        end.push(m)
    if line[0][1]:  # a mate has to be shown to the end
        return moves if end.is_checkmate() and len(moves) <= 7 else []
    if board.move_stack and board.move_stack[-1].to_square == moves[0].to_square:
        return []  # simply taking back
    gain = material(end, board.turn) - material(board, board.turn)
    # anything else has to have won something by its end, or be one quiet move that decides
    return moves if (gain >= 2 if len(moves) >= 3 else not board.is_capture(moves[0])) else []


def human_move(engine, board, rng):
    """Mostly sensible, sometimes careless: a move from the engine's quick list, now and then a poor one."""
    if rng.random() < 0.05:
        return rng.choice(list(board.legal_moves))
    info = engine.analyse(board, chess.engine.Limit(depth=4), multipv=7)
    best = info[0]["score"].pov(board.turn).score(mate_score=2000)
    slack = rng.choice([15, 40, 80, 150, 350])
    near = [i["pv"][0] for i in info if best - i["score"].pov(board.turn).score(mate_score=2000) <= slack]
    return rng.choice(near)


def play(engine, judge, rng, out, seen, stop):
    board = chess.Board()
    for _ in range(rng.randint(4, 9)):
        ms = [m for m in board.legal_moves]
        if not ms:
            return
        board.push(rng.choice(ms) if rng.random() < 0.15 else human_move(engine, board, rng))
    before, lost, quiet_until = None, 0, 0
    while not board.is_game_over(claim_draw=True) and board.fullmove_number < 70 and time.time() < stop:
        board.push(human_move(engine, board, rng))
        if board.is_game_over():
            break
        best = judge.analyse(board, GLANCE)["score"].pov(board.turn)
        now = best.score(mate_score=100000)
        was_level, before = before is None or -before < 200, now
        if abs(now) > 1500 and not best.is_mate():
            lost += 1
            if lost > 6:
                break
        # Only where the last move threw the game, or where there is a mate to find.
        if now < 250 or not (was_level or best.is_mate()) or board.ply() < quiet_until:
            continue
        pv, best, second = top_two(judge, board, FAST)
        if only_winner(best, second):
            key = " ".join(board.fen().split()[:4])
            moves = [] if key in seen else worth(board, solve(judge, board, FAST))
            seen.add(key)
            # the same line has to come out of the deep look, move for move
            if moves and worth(board, solve(judge, board, DEEP)) == moves:
                quiet_until = board.ply() + 7  # not the same idea twice
                cat = kind(board, moves)
                b, sans = board.copy(), []
                for m in moves:
                    sans.append(b.san(m))
                    b.push(m)
                out.write(json.dumps({"fen": board.fen(), "moves": sans, "cat": cat, "rating": rating(board, moves, cat, seen_from(judge, board, moves[0]))}) + "\n")
                out.flush()


def main():
    a = argparse.ArgumentParser()
    a.add_argument("out"); a.add_argument("--seconds", type=int, default=600); a.add_argument("--seed", type=int, default=1)
    o = a.parse_args()
    path = shutil.which("stockfish") or "/usr/games/stockfish"
    rng, seen, stop = random.Random(o.seed), set(), time.time() + o.seconds
    with chess.engine.SimpleEngine.popen_uci(path) as engine, chess.engine.SimpleEngine.popen_uci(path) as judge, open(o.out, "a") as out:
        for e in (engine, judge):
            e.configure({"Threads": 1, "Hash": 64})
        while time.time() < stop:
            play(engine, judge, rng, out, seen, stop)


if __name__ == "__main__":
    main()
