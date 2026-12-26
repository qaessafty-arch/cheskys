#!/usr/bin/env python3
"""Packs the puzzles from make.py into src/data/racePuzzles.ts.   python3 scripts/puzzles/pack.py out1.jsonl out2.jsonl ..."""
import json, pathlib, re, sys

rows, seen = [], set()
for f in sys.argv[1:]:
    for line in open(f):
        p = json.loads(line)
        key = " ".join(p["fen"].split()[:4])
        # the race always promotes to a queen, and a king that is all alone is no puzzle
        if key in seen or any(re.search(r"=[RBN]", m) for m in p["moves"]):
            continue
        seen.add(key)
        rows.append(p)
rows.sort(key=lambda p: (p["rating"], p["fen"]))
body = "\n".join(f"{p['fen']}|{' '.join(p['moves'])}|{p['cat']}|{p['rating']}" for p in rows)
pathlib.Path("src/data/racePuzzles.ts").write_text(f"""import type {{ RacePuzzle }} from '../puzzles/race';

/**
 * Puzzles for the race and the tactics trainer: position | solution | what to find | difficulty.
 *
 * Made by scripts/puzzles/make.py, which has two careless players play each other and keeps the
 * positions where exactly one move wins. Stockfish 16 agreed on every solver move twice, the second
 * time at depth 20 or after four seconds. The difficulty is an estimate from how long and how quiet
 * the solution is and how deep the engine had to look, not a rating from real players.
 * Checked again by src/puzzles/race.test.ts.
 */
const LINES = `
{body}
`;

export const RACE_PUZZLES: RacePuzzle[] = LINES.trim().split('\\n').map(line => {{
  const [fen, moves, kind, rating] = line.split('|');
  return {{ fen, moves: moves.split(' '), kind, rating: Number(rating) }};
}});
""")
print(len(rows), "puzzles")
