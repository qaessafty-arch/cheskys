import type { RacePuzzle } from '../puzzles/race';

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
1Q6/2r2pk1/P3p3/1B2Pn1p/7P/1R3pP1/R4P2/5K2 b - - 1 48|Rc1#|Mate in 1|700
1R6/6R1/1p2kn1p/1P2p3/4Pr2/1p6/4r3/6K1 w - - 3 55|Rxb6#|Mate in 1|700
1k1r2r1/nppb4/p4pp1/1P1p2np/3P4/N1PBPP2/PBR2P2/2K1Q2q b - - 4 31|Qxe1#|Mate in 1|700
1k4nr/bpp4p/6p1/4p3/P3P2P/1N1r1pP1/5P2/3R1K2 b - - 0 32|Rxd1#|Mate in 1|700
1nkrr3/1p3ppp/p1pP2bn/2PP4/N3p1P1/5q1P/PP3P2/2RQ1K1R w - - 0 20|Nb6#|Mate in 1|700
1nr3k1/1p3ppp/R7/1P6/1q1N2n1/1p1P4/4PPPP/Q2K1B1R b - - 6 24|Nxf2#|Mate in 1|700
1r1qkb1r/1b2np2/p2p4/1pp1p1pp/2P1N1P1/1P2P2P/P1QPNPB1/R1B1K2R w KQk - 0 14|Nf6#|Mate in 1|700
1r6/8/6pk/2P1P1Rp/3K3P/5rp1/8/R7 b - - 0 56|Rb4+|Winning Move|700
2k5/2p3p1/1pP1R1p1/pP1p4/7r/5p2/PN3P2/6K1 w - - 0 44|Re8#|Mate in 1|700
2n5/1b1n1k1p/1p4p1/2p1RNQ1/7P/3B4/p4P2/6K1 b - - 1 40|a1=Q+|Endgame|700
2r1k1nr/pp1b1p1p/4p1p1/3p3P/P7/5NP1/3NPP2/n1B1KB1R b k - 0 17|Rxc1#|Mate in 1|700
2r3R1/8/8/p2p1R1p/8/P4P1k/1K6/5r2 w - - 3 70|Rxh5#|Mate in 1|700
2r5/1p1k1p1p/p2q2pb/2P5/PP1Q2P1/8/N2n2P1/4R1K1 w - - 5 29|Qxd6#|Mate in 1|700
2r5/1p1k2pp/p2q4/4p3/PQ2PpP1/3p3P/3P1P2/4KBNR b - - 0 22|Rc1#|Mate in 1|700
2r5/5k2/1p2p3/pP2R2p/P4PPP/K7/2r5/8 b - - 5 44|R8c3#|Mate in 1|700
3Q4/8/1p4pk/1p3p1p/p4P1P/P3q1P1/7K/8 w - - 3 64|Qh8#|Mate in 1|700
3R2nk/2B1R2p/2p5/p1P1bpp1/P1r2PP1/1P6/5KP1/8 w - - 0 44|Bxe5#|Mate in 1|700
3r1k2/2R4R/1P6/3p1pn1/8/3r3P/8/7K w - - 0 46|Rh8#|Mate in 1|700
3rr1k1/p4p2/1p1p4/1Q1P3p/PPp2P1p/6bR/6P1/4R2K b - - 0 33|Rxe1#|Mate in 1|700
4N3/6R1/2p4k/2Pp3r/PP6/1P6/4P3/5RK1 w - - 9 52|Rf6#|Mate in 1|700
4R3/p1p2p2/p2p1Ppk/3q1b2/Q4P1p/P1P4P/2r3P1/6K1 w - - 0 34|Rh8#|Mate in 1|700
4Rr1k/3q2pP/2p3b1/pp4N1/2pP2n1/P7/1P1B1PPQ/6K1 w - - 1 33|Rxf8#|Mate in 1|700
4k1nr/2p1bppp/4p3/2P5/PP6/8/2P1p2P/R1B2R1K b k - 0 21|exf1=Q#|Mate in 1|700
4k3/1b6/1P2n2K/8/5nP1/5r2/7P/4R3 b - - 0 54|Rh3#|Mate in 1|700
4k3/1p1n1p1p/2p5/4p1Rp/3pP2P/3P1N2/rb1K1P2/2r5 b - - 1 41|Ba3#|Mate in 1|700
4k3/1p2p1Bp/p4ppb/4n3/P3p3/7P/2Qq1PP1/5RK1 w - - 0 21|Qc8+|Winning Move|700
4k3/3R4/pN1p4/P4p2/2p1r3/5p2/3K2R1/8 w - - 2 55|Rg8#|Mate in 1|700
4r2k/6p1/6Pp/8/P7/1P6/1P2R2P/1K6 w - - 0 45|Rxe8#|Mate in 1|700
4r3/3k4/p1pb1p1p/B7/P6P/4P3/1r6/3RKR2 b - - 0 28|Rxe3#|Mate in 1|700
5k2/1pR3p1/4p2p/7r/2p5/8/P4PKn/3R4 w - - 0 34|Rd8#|Mate in 1|700
5k2/1r1qb1pQ/4R3/B2n2N1/P2P3P/2p5/5PP1/6K1 w - - 3 44|Qh8#|Mate in 1|700
5r1k/7p/6pb/4q3/1p3n1P/8/3R1P1Q/1N1B2K1 b - - 2 44|Qe1#|Mate in 1|700
5r2/1ppk1P2/r5pp/5R1B/8/6NP/PP3PPK/8 w - - 0 31|Rd5+|Winning Move|700
6B1/5R2/6Rp/pr1k4/3b1p2/1P3K1P/p7/8 w - - 0 50|Rf5#|Mate in 1|700
6k1/5ppb/7p/p2p3n/NB1P3P/P3P1PB/qr2NP2/2R3K1 w - - 4 32|Rc8#|Mate in 1|700
6k1/5q2/1p6/p6R/n1P2Np1/4P3/3K1R2/8 w - - 1 53|Rg5+|Winning Move|700
6k1/8/4p3/2P4p/6pP/5pP1/7R/3qB2K b - - 0 44|Qxe1#|Mate in 1|700
6k1/8/p3p2p/P2p2pP/5P2/6P1/3r4/2r1R2K b - - 0 58|Rxe1#|Mate in 1|700
7k/P2r3p/1p5N/4b1p1/8/1p5P/1P6/5K2 w - - 1 50|a8=Q+|Endgame|700
8/1Q1p4/p2qpkpp/r4p2/1P6/7P/5PP1/R6K b - - 24 48|Rxa1#|Mate in 1|700
8/1kpr3p/ppq1p1r1/5p2/P1bP1B2/1nP2p2/1PQ2P2/3RK1R1 b - - 1 33|Rxg1#|Mate in 1|700
8/1p3Q1p/2p2q1k/5p1p/p1P2P2/P5P1/1P3P1r/6K1 w - - 0 38|Qxf6#|Mate in 1|700
8/1pq2k1r/4bBp1/pB2ppQ1/P1Pp3P/8/1PN2P1R/4n1K1 b - - 1 38|Nf3+|Winning Move|700
8/2R5/8/pPQb1k1q/P6P/3P2P1/5P2/5K2 b - - 4 42|Qd1#|Mate in 1|700
8/3b3k/2pP1b1P/8/1P3Pr1/p2p4/P6R/1K6 b - - 1 44|Rg1#|Mate in 1|700
8/4kP1p/1p2N3/4NB2/8/2r4P/5K2/8 w - - 1 51|f8=Q#|Mate in 1|700
8/5p1k/p3P3/8/1R4pP/8/3p1P2/5K2 b - - 1 46|d1=Q+|Endgame|700
8/5pk1/1p5p/p3P3/P3n3/1P3PP1/r2bb2P/RK4R1 b - - 10 36|Nc3#|Mate in 1|700
8/5pkp/pp4p1/8/1P2nPP1/8/5qBN/7K b - - 2 59|Ng3#|Mate in 1|700
8/7b/3B2R1/3R1B1p/k4P2/2b5/5K1P/8 w - - 1 55|Bc2#|Mate in 1|700
8/8/2p5/6P1/p7/Pk1r4/8/1K6 b - - 4 53|Rd1#|Mate in 1|700
8/Np1r3p/1r1p1kp1/p1n2p1P/P4N2/1P6/3R1K2/1R6 w - - 7 47|Nd5+|Winning Move|700
8/p1k1p3/2p5/4n1R1/1p5p/2r4P/B2K4/4r3 b - - 4 52|Nf3#|Mate in 1|700
8/rp1R1p2/5b1p/4k3/4ppB1/8/1qR2PPK/8 w - - 8 50|Rc5#|Mate in 1|700
R7/r7/4p3/3pP3/k7/1R6/2P1BPK1/8 w - - 27 61|Rxa7#|Mate in 1|700
k2r4/5p2/pR6/P5p1/6p1/5bP1/1P2r3/1N3K2 b - - 9 40|Rd1#|Mate in 1|700
r1b1kb1r/1ppqnp1p/p5p1/4n3/1PP1N3/P3Q2P/5KP1/R1B2B1R w kq - 0 14|Nf6+|Winning Move|700
r1bk4/1p3p2/p2p2qB/2n5/3Q4/P1N2P2/1P4P1/2KR1B1R b - - 2 20|Nb3#|Mate in 1|700
r1nqkb1r/ppp2p1p/5Bp1/2n1p3/4P3/5B2/PP3PPP/RN1Q1RK1 w kq - 2 12|Qxd8#|Mate in 1|700
r1r3k1/4pp2/6p1/p2R3p/P3Bn1P/4Np1q/5P2/3R2K1 b - - 0 35|Ne2#|Mate in 1|700
r2k4/8/P7/1r1P4/5R1P/1p1N1P2/7K/8 w - - 4 63|Rf8+|Winning Move|700
r2nkq2/1pR1n1b1/p3p1p1/6Pr/4N1Rp/3Q3P/PP1B1P2/3K4 w q - 1 26|Nd6#|Mate in 1|700
r2q1n1r/1p5p/p1p1k1n1/2Qp1N2/P7/4P1PB/1B3P1P/1R3K1R w - - 1 29|Nh6#|Mate in 1|700
r3kb1r/1p2np2/1Bb1p1pp/nN1pP3/p4P2/P2B4/1PP3PP/R2K2NR w kq - 5 16|Nc7+|Winning Move|700
r3rbk1/p2n2p1/2b2P1p/Ppp2P1Q/2pq4/7P/1PPN2PK/R1B2R2 w - - 3 21|f7+|Winning Move|700
r4b1r/4pkp1/5p2/p2P4/R3bP1P/8/7R/3qB1K1 b - - 6 43|Qxe1#|Mate in 1|700
r4r1k/3R4/3p1pPp/8/2p5/6P1/PB1P4/6K1 w - - 3 39|g7+|Winning Move|700
r5k1/1p3pp1/p4b1p/8/P1N1r3/2Pb3P/5PPQ/R1B3KR b - - 2 22|Re1#|Mate in 1|700
r7/4k3/1P4Rn/3pP3/1PpPn1P1/4P2p/2P4P/6K1 b - - 0 37|Ra1#|Mate in 1|700
rn1qkbnr/2p2ppp/pp2p3/3p4/5P1P/N6P/PPPPP3/R1BQKBN1 b Qkq - 0 6|Qxh4#|Mate in 1|700
rnb1k2r/ppp3p1/4ppnp/2b5/6P1/2NB4/PP2q2P/R1BR3K b kq - 0 14|Qf3#|Mate in 1|700
1B6/1p6/1Pk5/1p6/1P6/2K2P2/3R4/6b1 w - - 0 58|Rd6#|Mate in 1|850
1N3k2/4nbr1/4q3/1Q1pPp2/1P5p/2B1PB1P/2P5/5K2 w - - 1 39|Nd7+|Winning Move|850
1k3b1r/2pr1p1p/pn2p1p1/6B1/2pP4/P4Q1P/1P3P1P/R3K1RB w Q - 8 26|Qb7#|Mate in 1|850
1r2k2r/pp4p1/2pb3n/P2P3p/QP2p1P1/4P2P/3NBKPq/1RB2R2 b k - 6 23|Bg3#|Mate in 1|850
1r6/1k2r3/2p1P2p/p6P/P7/KPp5/1R2q3/3R2R1 b - - 7 66|Qxb2#|Mate in 1|850
2N3R1/3k4/bB1p2P1/3P4/4Pp2/5P2/2PK4/6q1 w - - 0 47|Rd8#|Mate in 1|850
2b1k2r/4b3/2p2p1p/qpP1pp1P/8/1Q2P3/r2N1PP1/1R2KB1R b Kk - 0 25|Qxd2#|Mate in 1|850
2b1kbnr/r1p2p2/p2p4/4P2p/3nP2P/4NqP1/PPP2PB1/R3K2R b KQk - 0 13|Qe2#|Mate in 1|850
2b1q1k1/1Q6/p3Nn2/6pp/2P4P/P2P1N2/3B1PP1/1R2KB1R w K - 1 25|Qg7#|Mate in 1|850
2b3k1/4r2p/3p2p1/2p3P1/P1P2QPP/1P2p3/5R2/4NK2 w - - 0 43|Qf8#|Mate in 1|850
2kr1bn1/3pq1p1/1R5r/2pPp3/p4p1P/1Q4P1/PP2P3/2K2BR1 w - - 0 22|Rb8+|Winning Move|850
2nkr3/8/3PB2p/p7/1P2N2q/P2K1p2/8/2R5 w - - 0 41|Rxc8#|Mate in 1|850
2q3k1/4n1b1/b3ppQP/p7/p1PP1P2/Pr6/5BBP/3R1RK1 w - - 3 35|Qxg7#|Mate in 1|850
2r2k2/pp2pp1p/3p3b/q2P3p/P7/5B2/R1P1PP2/3K2R1 b - - 0 26|Qd2#|Mate in 1|850
2r3k1/6b1/p5Q1/1p3p2/8/P3Pp1p/q4PP1/B4RK1 w - - 0 39|Qxg7#|Mate in 1|850
2r4k/p5r1/6Q1/8/1P2pb2/P7/2q2P1P/4K1R1 w - - 0 43|Qxg7#|Mate in 1|850
2rkr3/1b1q2p1/3p4/p3ppN1/PpP4Q/3PN1P1/1P1K1P1R/R7 w - - 6 29|Ne6#|Mate in 1|850
3k4/2q5/7p/8/3P1P1p/1R6/1R2K3/8 w - - 11 53|Rb8+|Endgame|850
3q1r1k/2p2pp1/1b3N1p/rp2PQ2/p2p3n/P2P3P/1PP3P1/R2K3R w - - 0 26|Qh7#|Mate in 1|850
3qk3/pp2bn2/n1p1Qp2/P3P2P/N3pP1R/8/1P1BKP2/R5r1 b - - 6 33|Qd3#|Mate in 1|850
3r1b1k/2pq2pp/1p3N2/p7/P3Q2P/1P6/1B3PK1/2RrN3 w - - 1 34|Qxh7#|Mate in 1|850
3r1rk1/1bp1bpp1/p1n5/1p1q1P2/4p1Qp/P1BPPR2/1P2B1PP/2R1K3 w - - 2 26|Qxg7#|Mate in 1|850
3r4/1N4k1/6p1/1pR1pR2/4B2P/p2rP2p/4K3/8 b - - 0 39|Rd2+|Winning Move|850
4R3/5p2/1pBk3p/1Pp3pP/2p2r2/2B5/8/3KN3 w - - 26 51|Be5#|Mate in 1|850
4k1r1/1pqnppbp/2p3p1/r5P1/p1PP2P1/P7/1BP1QPB1/2K1R2R w - - 3 21|Qxe7#|Mate in 1|850
4k2r/1B4p1/1p2PpP1/1p6/p1b5/P1P4P/4q3/K5QR b k - 0 34|Qa2#|Mate in 1|850
4k2r/4bpp1/8/2pq3p/Pp1P4/5N1P/4QPP1/3RR1K1 w k - 0 25|Qxe7#|Mate in 1|850
4k3/1p2pp2/5n1b/3r1B1p/p1n5/P4QP1/1P2KP2/3r3R b - - 1 35|R5d2#|Mate in 1|850
4q2r/p7/kpB2n2/8/1Q2r1p1/P5Pp/1P3P1P/2R3K1 w - - 2 43|Qb5#|Mate in 1|850
4r1k1/3b1p2/p5p1/5PPp/3qN3/1P1P1B1P/1PrQ4/1KR4R b - - 3 33|Qxb2#|Mate in 1|850
4r2k/5Qp1/7p/p2n4/3N3P/2P3PB/q3PP2/3R1K1b b - - 0 28|Ne3+|Winning Move|850
4r3/5p1k/q2n1Pp1/p2P3p/p4R1Q/1P6/4NPP1/3RK3 b - - 1 40|Qxe2#|Mate in 1|850
4rk1r/1pqbnppp/p2b4/3Q2N1/1P2p3/P5PP/2P1PPB1/1RB1K2R w K - 2 20|Qxf7#|Mate in 1|850
5b2/2R2Q2/3q2pk/1p2rp1p/1p5P/3PP3/4KPP1/8 w - - 5 41|Qh7#|Mate in 1|850
5k2/7Q/4pb2/2p1N3/PPnr1P2/6PP/1P6/RR2B1K1 w - - 2 50|Qf7#|Mate in 1|850
5rk1/2pqnpp1/1b5p/1P1pP2N/1P3P2/6QP/r1P3PK/2B2R2 w - - 4 24|Qxg7#|Mate in 1|850
6k1/4B2p/r6P/5R2/6P1/1ppp1N2/5PK1/8 w - - 1 44|Rf8#|Mate in 1|850
7Q/1N2kp2/4p2p/1P6/2n5/8/1p6/1K6 w - - 5 57|Qd8#|Mate in 1|850
7r/4R1QP/r7/2p2k2/3p1p2/P3p3/6K1/1q6 w - - 8 47|Re5#|Mate in 1|850
8/1bR5/pk3p2/np6/1K6/5r2/8/3N4 b - - 3 56|Rb3#|Mate in 1|850
8/1p1k1p2/1b4r1/1P1p3R/3PP2B/3QPp2/q6P/5R1K b - - 0 43|Qg2#|Mate in 1|850
8/1p5k/3p1p2/4p1p1/2r4B/7K/4n1P1/8 b - - 0 60|Rxh4#|Mate in 1|850
8/5k2/2p1p3/5p2/5r1p/p4n1q/1P5R/3Q3K b - - 1 60|Qxh2#|Mate in 1|850
8/8/p1R3pk/Pp1p4/1P1P3p/5bbK/r7/8 b - - 11 68|Rh2#|Mate in 1|850
N2q1b1r/1p2p1k1/2p3pp/p3p2n/2BP4/5Q2/PPb2PPP/R1B1K2R w KQ - 0 15|Qf7#|Mate in 1|850
r1b1k2r/2q1b1pp/p1n1p3/1ppp4/6nP/PPP5/R1BN1PPN/2BQ1RK1 b kq - 3 16|Qxh2#|Mate in 1|850
r1b1k2r/ppp1bppp/1nN2n2/2Q5/8/P5P1/1P2PPBP/RNB1K2R w KQkq - 1 13|Qxe7#|Mate in 1|850
r1b2Q2/1p6/pkn5/6N1/P2p1B1p/7P/1q4P1/2RR3K w - - 1 39|Qc5#|Mate in 1|850
r1b2b1r/p1kp1p2/5np1/7p/2PPp2q/P2nPP1B/1PQ3PP/R1B2KNR b - - 0 14|Qe1#|Mate in 1|850
r1b2rk1/pp3pp1/2n4p/2ppb3/P4Pnq/1P1BP2P/2PQN1P1/1RB2KNR b - - 2 15|Qf2#|Mate in 1|850
r1b3k1/ppp4p/8/3pN2B/1P1P1q2/P1P1n1p1/6PP/R1Q1K1R1 b - - 1 26|Qf2#|Mate in 1|850
r1bqkb1r/ppp2p2/2R5/1B1pp1pp/P2Pn3/4P3/1PP2PPP/1NBQK1NR w Kkq - 1 8|Re6#|Mate in 1|850
r2q1k1r/1p4p1/3bn2p/p1pbN2Q/2P4P/P1B5/1P3PP1/1K1R1B1R w - - 3 22|Qf7#|Mate in 1|850
r3k1r1/1p3p1p/2p1bQ1p/p1P2N2/5b2/P1NP2PP/1P6/R2K1B1R w - - 0 21|Qe7#|Mate in 1|850
r3k2r/1qpp2b1/4p3/8/P2P4/B3P1Pp/1P5P/1NRQ1RK1 b kq - 0 23|Qg2#|Mate in 1|850
r3k2r/pp1bbp2/n2p2pp/1qpP1p2/2P5/2NB1N2/PP2QPPP/4RRK1 w kq - 2 16|Qxe7#|Mate in 1|850
r4B1k/6p1/7p/qP1n1P2/2Bp4/1p1Q3P/1K4P1/3R3R b - - 0 30|Qa2+|Winning Move|850
r7/4P2k/2pK2bq/1pPp2Rp/pP1P3P/P4Q1P/8/8 b - - 8 56|Be4+|Discovered Attack|850
r7/8/3Np1kb/BR6/p2Pp2p/4P2r/1PP1QPqn/4KR2 w - - 2 33|Qh5+|Winning Move|850
rn2k2r/1p3ppp/2p5/p1N1Pb2/2P3Pq/3R4/PP1PB3/R1Bn1KN1 b kq - 0 17|Qf2#|Mate in 1|850
rn6/6p1/pp1n1r2/3p1p2/4k3/PP4R1/3KN2R/3B4 w - - 4 47|Re3#|Mate in 1|850
rnb2knr/1pp2Ppp/p2b4/8/7q/P5P1/1PPPQP1P/RNB1KBNR w KQ - 1 8|Qe8#|Mate in 1|850
rnbqkb1r/2p2pp1/p2p1n2/1p4Np/4P2P/1Q6/PPPBBPP1/RN2K2R w KQkq - 2 13|Qxf7#|Mate in 1|850
rnbqkbnr/pp1p1pp1/8/2p4p/2BpP3/5Q2/PPP2PPP/RNB1K1NR w KQkq - 0 5|Qxf7#|Mate in 1|850
rr4k1/p4pp1/b1pb4/p3q2p/1PP1p3/P1B4P/1Q2NPP1/RN1R2Kn b - - 9 24|Qh2+|Winning Move|850
1k1r3b/p5R1/1p6/3b2p1/6P1/1P4Bp/2K4P/8 b - - 3 38|Ka8|Winning Move|875
1r1q2kr/p1npbp2/bp1Npn1p/4Q1pN/P3P3/3BR3/5PPP/R1B3K1 w - - 10 18|Bb2|Winning Move|875
1r2rbk1/p2n1p2/5p1p/Pb1B1N2/1P1pN3/6P1/3BPP1P/R5K1 b - - 1 26|Re5|Winning Move|875
1r4k1/5p1p/p2p2r1/p2bp3/P2n1P1Q/7P/1P3RP1/4R2K b - - 4 33|Nf5|Winning Move|875
1rbqkb1r/p2npppp/1p3n2/1BPp4/1P6/P3P3/2P2PPP/RNBQK1NR w KQk - 0 7|c6|Winning Move|875
2R1r3/q3pp1k/2Q3bp/6p1/6P1/3P1n1P/5P2/4RB1K b - - 3 29|Qxf2 Qxf3 Qxf3+|Hanging Piece|875
2bqkbr1/1r6/1pp2n1p/P1p3pP/Q1B1P3/4B3/1P3PP1/2R1K2R b K - 1 24|b5|Winning Move|875
2k5/1pp2p2/8/8/1PP1P2q/8/1PQB4/R3NK1r w - - 3 30|Ke2|Winning Move|875
2qr1kn1/1p2Rpp1/p2P4/8/1P4Pr/7p/P3QP1P/4R1K1 w - - 1 31|d7|Winning Move|875
2r5/1p1B1pk1/1Q2b1Pp/4P3/P2B1P2/1Pr3P1/KR6/3q4 b - - 2 57|Rc1|Winning Move|875
2r5/4bkp1/bn2p1n1/5p2/P3pP1p/1PN4P/1KP3PR/2BR2N1 b - - 2 32|Bf6|Winning Move|875
2r5/5p1p/1p3P2/4k1Qp/pPn5/P1q1P2P/8/1K1R4 b - - 0 32|Ke6|Winning Move|875
2r5/6kp/n3R1p1/3p4/1n4P1/pB1N2KP/P4P2/8 b - - 6 62|Rc3|Winning Move|875
2r5/8/1B6/3k3p/2N1p2P/PpKn2P1/8/6R1 b - - 1 46|b2|Winning Move|875
3r1rk1/p1p3p1/2n3p1/2b1P2p/4PK1P/P7/1PP1Q1P1/R4B1R w - - 3 20|Kg3|Winning Move|875
4rk2/p4pp1/7p/B1r5/2Np2P1/8/P3PPBP/1b2K2R w - - 0 27|Bb4|Winning Move|875
5R1R/6r1/2P5/p2p2kp/5p2/P4P2/3K4/6r1 w - - 8 64|c7|Winning Move|875
5b2/5pkp/pN3rp1/8/1p1Q2b1/8/P6P/4K3 w - - 10 48|Nd5|Winning Move|875
5k2/2K5/8/1N1P4/5P2/2P1P2n/2r5/8 w - - 1 52|d6|Endgame|875
5r2/p5kp/3p3n/2P4P/N1P1P1p1/3Nqp1Q/R7/3K3R w - - 0 32|Qf1|Winning Move|875
6k1/p4r1p/1p3q2/1P2n1p1/P3Qp2/2P1N2P/bB3R2/6K1 w - - 2 37|c4|Winning Move|875
7r/1pP4p/p2P2pP/PP2k3/4p3/1KR5/B5q1/8 w - - 1 52|d7|Winning Move|875
8/1k6/3p4/8/p1R5/P1P3q1/KP6/8 b - - 0 68|Qg8|Endgame|875
8/1p2k1B1/4n2P/8/b5p1/4P3/3P1K2/8 w - - 4 41|h7|Endgame|875
8/2P3k1/1p5p/8/P3p3/1r2P1K1/1p1N4/8 w - - 2 58|c8=Q|Endgame|875
8/2P5/6pk/p3rp1p/PbK1P3/1P5P/8/1R6 w - - 0 44|c8=Q|Endgame|875
8/4b3/4P1p1/8/1p1p1PPn/pR6/1k3K2/3B4 b - - 1 52|Kc1|Winning Move|875
8/4k2N/pp6/8/4r1p1/3K1p2/PP6/5R2 b - - 1 48|Re5|Winning Move|875
8/8/1P6/6k1/2P1p3/1K3bpp/1P6/R7 w - - 1 61|b7|Endgame|875
8/8/4P3/3P2Kp/1k5P/8/1p6/8 b - - 0 54|b1=Q|Endgame|875
8/8/8/5P2/p1p4p/P7/3K1k2/8 w - - 2 56|f6|Endgame|875
8/8/p7/1p4k1/1R4p1/3K4/1P3p2/8 w - - 0 55|Ke2|Endgame|875
8/p4N2/1p1Rbk2/nPr4p/7p/P3RP1P/2r1BK2/8 w - - 3 34|Nd8|Winning Move|875
8/ppk3p1/3bQ2n/P1pb1rNB/8/2P1B3/8/4K3 w - - 6 33|Qg6|Winning Move|875
N2k2nr/pQ5p/1p3p2/4n3/7P/2P5/P5P1/RNBK2q1 w - - 5 29|Kc2|Winning Move|875
R1b1q1kr/8/4p1pp/3n4/2Q2N2/5P2/1KP3PP/8 b - - 1 28|Nb6|Winning Move|875
bnq3k1/p3np1p/1b4N1/2p1p3/PP6/4P1PP/5PB1/3RK2R w K - 0 26|Nxe7+ Kg7 Nxc8|Hanging Piece|875
r1b1k2r/2pp1ppp/1p4q1/p1b1N2n/2PnP3/1P1P4/PQ1B1PPP/RN2KB1R b KQq - 0 13|Qf6|Winning Move|875
r1b5/1p1kb1p1/1np2p2/Pp5P/1P1P4/2PpB3/3K1PP1/R6R w - - 4 26|axb6 Rxa1 Rxa1|Hanging Piece|875
r1bq1k1r/ppb2p2/8/2pn3p/2N3p1/3Q4/PP2BPP1/RNBR3K w - - 0 18|Kg1|Winning Move|875
r1bqk2r/3n1pp1/p3pn1p/1p6/1b1BN3/5QNP/PPP2PP1/R3KB1R w KQkq - 2 12|c3|Winning Move|875
r1bqkb1r/5p2/ppn3pp/2pnp3/2P5/PP1PPB1P/2QB1PPN/R3K2R b KQkq - 1 14|Nde7|Winning Move|875
r1bqkb1r/pp3pp1/n1pp1n1p/8/4P3/2NQ2P1/PPPBNP1P/R3KB1R b KQkq - 3 8|Nb4|Winning Move|875
r1br4/2p2pk1/6p1/1Np5/p7/2PP1RqP/PPQ1B3/1R5K b - - 2 21|Bb7|Winning Move|875
r1k5/1p1np1Br/2p1p2p/N2p3p/5P2/P3P3/2P3PP/R4R1K w - - 1 23|Bc3|Winning Move|875
r2q1k1r/pp6/n2p1ppn/2pbp2p/4P2N/P2P2P1/1PPQBP1P/2R1K2R b K - 1 15|Bf7|Winning Move|875
r2qk1nr/3bb1pp/p1n1p3/1p1p1p2/3P1B2/1QN2NP1/PPP1PPBP/R4RK1 b kq - 7 11|Na5|Winning Move|875
r2qkb1r/pp1b2pp/B3p2B/7Q/8/7P/PpP2PP1/R3K1NR b KQkq - 1 11|g6|Winning Move|875
r3k2r/1p4p1/1q2b3/p3pp1p/Pn6/NP1PnN2/2P2RPP/R1QB2K1 b - - 1 19|Ng4|Winning Move|875
r3k2r/1pp2p1p/n3p1p1/p7/3P1Bq1/2P1P3/PPQK2b1/R4B1R w kq - 0 20|Rg1|Winning Move|875
r3kbnr/ppp2ppp/n2q4/3pp3/3P2b1/P1P1PN2/1P2KPPP/RNBQ1B1R b kq - 0 6|e4|Winning Move|875
rn1q1rk1/1b2bpp1/3ppn1p/1pp5/1P6/P1NBPP1P/1BQPN1P1/R3K2R b KQ - 0 13|c4|Winning Move|875
rn2kb1r/ppq1pppp/2p5/3pNb2/1P1Pn1P1/P7/2PNPPBP/R1BQK2R b KQkq - 0 9|Nc3|Winning Move|875
rn2nr2/7p/2N2kp1/p7/B1b4P/P1P2P2/1P4P1/3RK2R w K - 1 24|Rd8|Winning Move|875
rnb1kb1r/pppp1pp1/4pn2/7p/2PPP1Pq/2N5/PP2BP1P/R1BQK1NR w KQkq - 1 8|Nf3|Winning Move|875
rnbq1rk1/4bppp/4p3/pPpp4/3Pn3/1P4P1/2PNPPBP/R1BQK1NR b KQ - 1 12|Nc3|Winning Move|875
rnbq1rk1/ppp2ppp/3bpn2/3p4/4P3/2PP1NP1/PP3PBP/RNBQ1RK1 w - - 1 8|e5|Winning Move|875
rnbqk1nr/1pp2pb1/p5pp/3pp3/2P5/1P1P1NP1/P2NPP1P/R1BQKB1R b KQkq - 0 7|e4|Winning Move|875
rnbqk1nr/ppp2ppp/1b6/3p4/1PPp4/P4N2/4PPPP/RNBQKB1R w KQkq - 1 6|c5|Winning Move|875
rnbqk2r/pp3ppp/3bpn2/8/2PN4/PP6/2QP1PPP/RNB1KB1R b KQkq - 0 8|Be5|Winning Move|875
rnbqkb1r/ppp2p2/5n1p/3pp1p1/2PP4/2NBPQ2/PP3PPP/R1B1K1NR b KQkq - 1 6|e4|Winning Move|875
rr4k1/4b1pp/nP3p2/p2p4/R1PP2P1/4B3/4PP1P/3K2NR w - - 1 25|c5|Winning Move|875
rr4k1/pQ4p1/1p2p2p/2q4P/2Pn1P2/3B4/3N2P1/1R2K2R w K - 1 29|Qe4|Winning Move|875
1n5r/3b1kpp/3p4/bP2p3/4Pn2/5N2/1PP2PPP/2Q2RK1 b - - 1 20|Ne2+ Kh1 Nxc1|Fork|1025
2r3k1/p4p2/q4R1p/1b2p3/4P1p1/2P2Q2/1P1N2P1/2KR4 b - - 0 31|Qa1+ Nb1 gxf3|Winning Move|1025
3q4/p2r1pk1/4p2p/1p2P3/1P1RQBP1/P5K1/5r1P/2R5 b - - 1 36|Rxd4 Bxh6+ Kxh6|Winning Move|1025
5k2/4q1p1/3Q2B1/1p1p4/p2P3p/P3Pr2/1P3b2/2KN4 w - - 5 36|Qb8+ Qe8 Qxe8#|Mate in 2|1025
5k2/5p2/2p1P3/6RP/2p4P/2n5/5K2/3b4 b - - 0 47|Ne4+ Ke3 Nxg5|Fork|1025
6k1/2r4p/3R4/p2n4/1n3P2/6PB/1P2PK2/8 w - - 3 41|Be6+ Kf8 Bxd5|Winning Move|1025
6k1/p4p2/5p2/6p1/3p4/B2KP3/br3PBP/2r5 b - - 3 36|Bb1+ Kxd4 Rd2#|Mate in 2|1025
7k/5p1p/3pb2P/p3n3/5q2/2P5/P2N4/1R2K3 w - - 2 42|Rb8+ Bc8 Rxc8#|Mate in 2|1025
8/1p2qpk1/3p4/2nPp1Pp/rR6/4BPP1/P5K1/1Q6 w - - 0 35|Bxc5 Rxb4 Bxb4|Winning Move|1025
8/5k2/pp3n2/3r4/Pb4pR/5p2/R4P2/7K b - - 1 46|Rd1+ Kh2 Bd6#|Mate in 2|1025
8/8/kp1N1p2/1n3P2/7R/2b5/4r3/1K6 b - - 11 62|Na3+ Kc1 Re1#|Mate in 2|1025
R7/5k1P/2p1p3/7P/3qb3/8/8/2K5 b - - 2 60|Qc3+ Kd1 Bf3#|Mate in 2|1025
r1bq1rk1/1pn3bp/2p1n1P1/4N3/1P1P4/p2BB3/P4PP1/1Q2RK1R w - - 3 26|gxh7+ Kh8 Ng6#|Mate in 2|1025
r2q2nr/1p3pk1/p2N4/2PPp2p/4P1b1/7p/P4PPP/2R1KBR1 b - - 0 21|Qa5+ Rc3 Qxc3#|Mate in 2|1025
r2r2k1/ppqb1ppp/3bpn2/1N6/1np5/2N1P2P/PPQBBPP1/2R2RK1 w - - 3 15|Nxc7 Nxc2 Nxa8|Winning Move|1025
r3r1k1/3qbppp/npN2n2/p7/2PBP2P/P1NP4/1PQ1bPP1/R3K1R1 w Q - 1 17|Nxe7+ Rxe7 Nxe2|Winning Move|1025
r6r/1k3p1n/pqb1p3/4N3/5B1p/P2BQ1PP/1PP2P2/2K4R b - - 0 25|Qxe3+ Bxe3 Bxh1|Winning Move|1025
r7/1p3kpp/4p3/p7/bnK2B1P/1P1r2PB/4R3/2R5 b - - 0 33|Rc8+ Bc7 Rxc7#|Mate in 2|1025
rnbqk1nr/ppp2p1p/6pb/3pp3/P4B2/3P4/1PP1PPPP/RNQ1KBNR w KQkq - 0 5|Bxh6 Nxh6 Qxh6|Winning Move|1025
rnbqkb1r/1p3ppp/p3p3/3p4/6n1/1Q1PPN2/PP2BPPP/RNB1K2R w KQkq - 0 8|Qa4+ Nc6 Qxg4|Fork|1025
rnr2b2/p2q1kp1/bp2pn1p/2p5/2NP4/1P2Q1N1/P1PB1PPP/R2K3R w - - 2 20|Ne5+ Kg8 Nxd7|Fork|1025
rqb1kb1r/1p4p1/1np1p2p/p2pNp2/P2P3B/2P5/1P1N1PPP/R2QRBK1 w kq - 4 18|Qh5+ g6 Qxg6#|Mate in 2|1025
1k2r3/b7/8/8/R7/2B2KP1/8/8 w - - 1 68|Bd4|Endgame|1050
1r3r2/pp1b1B2/4Nb1k/2pP4/2p1q1Q1/6P1/PP3R1P/5KR1 b - - 0 34|Qxg4 Rxf6+ Kh7|Hanging Piece|1050
1rb2rk1/p4pbp/Pp4p1/2pp4/3Pp2q/1PP1P3/5P1N/R1BBRQK1 b - - 5 23|Bh3|Winning Move|1050
2r5/7p/5pP1/1P6/1R3P2/2K3k1/8/8 w - - 1 53|Rc4|Endgame|1050
3qk2r/5p2/p3p1pp/1pp1b3/BP6/P1p1QP1P/3r1NP1/2R1R2K b - - 1 36|Bd4|Winning Move|1050
3r1k1r/1q2p1b1/2RP1p2/1p2n2p/1P2Bp2/P1P2P2/R2Q2KP/8 w - - 1 30|Rc7|Winning Move|1050
3r2k1/1p3p2/p1bp1npq/P1p1n3/4Pb1P/1PN2PP1/R1P2Q2/4RBKN b - - 0 34|Bd2|Winning Move|1050
4k2r/rb1pbppp/p3p3/q3P3/2PpB3/3P1N2/P2Q2PP/RN2K2R b k - 3 18|Bb4|Winning Move|1050
5k2/1r3r2/p2p3p/b1p1p1p1/1nP5/B1NPP1Nb/P4P2/1Q2K1R1 b - - 5 34|Nd5|Winning Move|1050
8/2P1k3/5R2/pK4p1/Pp1p1pP1/5P2/2r5/8 w - - 1 57|Rc6|Winning Move|1050
8/4k1Qp/3pq1p1/6nr/p1p2R1P/P7/1PP2P2/2K5 b - - 3 42|Nf7|Winning Move|1050
8/4k3/2r3pp/p1nB2q1/p1P3P1/2b5/5Q1P/1R5K b - - 1 40|Qf6|Winning Move|1050
8/pp2bpk1/2n5/2p3P1/2p2r1q/P1N1B3/1PP3Q1/R3R1K1 b - - 1 35|Rg4|Winning Move|1050
8/pp4k1/n2B1p2/2P3p1/2PR2b1/P7/1KB1rPP1/8 b - - 4 36|Bf5|Winning Move|1050
q2r2k1/5pp1/1p2p2B/nNp1P2P/P6R/2P3P1/1P2QPb1/4K3 b - - 2 29|Bf3|Winning Move|1050
r1b2r1k/pp1n3p/P1p5/2Pp4/3q1BQP/1PN5/R5P1/5BKR w - - 0 21|Rf2|Winning Move|1050
r6r/2p1kp2/1pb2npp/p2p4/3N4/1PP5/P2N1PPP/1R3RK1 w - - 0 23|Nxc6+ Kd6 Nd4|Hanging Piece|1050
rnb1kbnr/pp1qpppp/3p4/2pP4/Q7/2P1P3/PP3PPP/RNB1KBNR w KQkq - 3 6|Bb5|Winning Move|1050
rq3r1k/p5pp/bp3b2/1N1QnP2/1P2P3/P5P1/1B1N3P/R4RK1 b - - 0 22|Rd8|Winning Move|1050
rr6/2kq1nQ1/8/pP2p2p/2Np4/2bP3P/7P/1RB2RK1 b - - 0 29|Rg8|Winning Move|1050
1k1r1b1r/pp1q1n2/2pP3p/4p1p1/Q7/2N1B1P1/bP3PBP/R3R1K1 w - - 0 20|Qxa7+ Kc8 Qa8#|Mate in 2|1175
1n2q1k1/2pr2p1/1p6/4p3/1RPr4/4NP1Q/6PP/7K b - - 0 38|Rd1+ Nxd1 Rxd1#|Mate in 2|1175
1n3Q2/b2b1R1p/2k1p2P/4q3/8/8/2r1BPP1/r2R1KN1 b - - 4 38|Qxe2+ Nxe2 Rxd1#|Mate in 2|1175
1rb1k2r/3n2p1/p1N2p1p/1qpB1P1P/6P1/2P1P3/7R/2KRB3 b - - 1 32|Qb1+ Kd2 Rb2#|Mate in 2|1175
1rb2k1r/7p/pqN1Q1p1/1pn1p3/1b3P2/2NPP3/PP2B1PP/R1B1K2R w KQ - 1 19|Qf6+ Ke8 Qe7#|Mate in 2|1175
2b1k3/2Q5/p3p3/2Pp4/8/RKPB1n2/5q2/8 w - - 4 41|Bg6+ Kf8 Qf7#|Mate in 2|1175
2r3k1/1pQb1ppp/rP2p3/p2p4/4n3/P5PP/1P2NP2/2R1KB1R w K - 5 24|Qxc8+ Bxc8 Rxc8#|Mate in 2|1175
3bk3/2p2b2/r1n2pB1/1NB1p3/p5PN/P6P/1P1R1P2/K2R4 w - - 2 35|Rxd8+ Nxd8 Nxc7#|Mate in 2|1175
3k4/3r4/4Rpp1/2P1bn2/pB5p/P7/8/1K6 b - - 0 64|Rd1+ Ka2 Ra1#|Mate in 2|1175
3qkb1Q/pr2np2/1p4p1/1P6/P1p5/7P/1B2rPP1/3R2K1 w - - 0 36|Qxf8+ Kxf8 Rxd8#|Mate in 2|1175
3r1k2/3pqpp1/2p1p1n1/2PnP1PQ/3P4/P5P1/5PK1/1rB2R1R w - - 9 35|Qh8+ Nxh8 Rxh8#|Mate in 2|1175
3rkb2/3q1pp1/ppp2n2/4pP2/7Q/4B1N1/PnP1NPB1/R3K1R1 b Q - 1 20|Qd1+ Rxd1 Rxd1#|Mate in 2|1175
4kb1r/r1Qn1ppp/4pn2/2Pp4/qP3B2/2PBP3/P3KP1P/RN4NR w k - 3 16|Qc8+ Ke7 Bd6#|Mate in 2|1175
5b2/1pk5/p1p2p2/3r3p/P3Q3/2BnPBR1/1Pq5/R5K1 b - - 3 39|Qf2+ Kh1 Qxg3|Fork|1175
5k2/2n1Npp1/2Q5/1nB5/1Nb1P3/2q5/1p4PP/3K3R w - - 2 38|Ned5+ Kg8 Nxc3|Discovered Attack|1175
5knr/2pp1p2/6pp/1Q1br3/8/P5P1/R1P2P2/5K1B b - - 0 25|Bg2+ Bxg2 Rxb5|Sacrifice|1175
6k1/2q2pp1/7p/3pP1nP/3P4/6P1/2B5/2Q4K w - - 2 54|Bh7+ Kxh7 Qxc7|Sacrifice|1175
7k/3r3p/1R3P2/1R2q3/2p5/P1P2B1P/3r2P1/7K b - - 0 37|Rd1+ Bxd1 Rxd1#|Mate in 2|1175
8/5k2/1b5p/4P2R/p2r4/P3KPP1/1P2B3/8 b - - 4 41|Rh4+ Kd3 Rxh5|Discovered Attack|1175
8/5pkp/8/6P1/5P2/p4r2/5nRK/5R2 b - - 4 51|Ng4+ Rxg4 Rxf1|Sacrifice|1175
n3r3/5pk1/3Q1p2/6p1/pP5p/P1RB1q2/4N3/3K4 b - - 0 40|Rxe2 Bxe2 Qxc3|Sacrifice|1175
r1b1r2k/1p1qn1b1/1P3p2/p3p2p/N2pP2p/B2B1N2/P3QPP1/5RK1 w - - 2 24|Nxe5 Qg4 Nxg4|Winning Move|1175
r1bq3r/1p1k1p1p/n1p2npb/3p4/p2P4/2PB1NBP/PPQ2PP1/RN2R1K1 w - - 3 17|Bf5+ gxf5 Qxf5#|Mate in 2|1175
r2qk2r/3bnppp/pp1Q4/2p1p3/P3P3/2P2P1P/1P2K1PR/R1B3N1 b kq - 0 17|Bb5+ axb5 Qxd6|Sacrifice|1175
r3kb1r/2p2pp1/pn2p3/7p/2pqpPnP/P5P1/1PQNB3/R1B1K2R b KQkq - 1 14|Qf2+ Kd1 Ne3#|Mate in 2|1175
r5k1/p2bpr1p/3p1b2/3P2p1/1pPq4/1P1BQ2P/5PPB/3RR1K1 w - - 3 32|Bxh7+ Rxh7 Rxd4|Sacrifice|1175
rn1r3k/p5p1/1p2p2p/4pp2/1pP1b2q/PKPQP3/1B2B3/R2R4 w - - 0 25|Qxd8+ Qxd8 Rxd8+|Sacrifice|1175
rn2k2r/1pQ2p1p/p1b1p1p1/8/2PbNP2/8/PP4PP/R1B1KB1R w KQkq - 0 15|Nd6+ Kf8 Qxf7#|Mate in 2|1175
rn2k2r/ppp2p1p/4Bn1p/bq2N3/P2Pp3/2P5/3B1PPP/2R1K1NR w Kkq - 1 16|Bxf7+ Ke7 axb5|Winning Move|1175
rnbqk2r/1pppp1bp/p4p2/4N3/3PnB2/2P1P1PP/PP4P1/RN1QKB1R w KQkq - 1 9|Qh5+ Kf8 Qf7#|Mate in 2|1175
1r2k1nr/ppp2p2/2Pp1qp1/4p2p/4P2P/P1NQ1bP1/1PP2P2/2R1KB1R w Kk - 0 12|Nd5 Bxh1 Nxf6+|Winning Move|1200
1rb1k2r/1pqn1ppp/p2bpn2/2p5/B1P5/PP2PN1P/5PP1/RNBQ1RK1 b k - 1 13|b5 Bxb5 axb5|Winning Move|1200
2r2k2/5pb1/8/p4QP1/3p1P2/1Pq3N1/2P3P1/1K1R4 b - - 4 36|d3 Qxc8+ Qxc8|Winning Move|1200
4r3/2bp2pk/n3p2p/pR2P3/P4BP1/5N1P/5P2/6K1 b - - 0 47|Rf8 Be3 Rxf3|Winning Move|1200
rn1qkbnr/pbp2ppp/4p3/8/Pp2B3/2P3P1/1PQP1P1P/RNB1K1NR b KQkq - 0 7|b3 Qd3 Qxd3|Winning Move|1200
rn2k2r/1p1nbpp1/7p/pBp5/8/1PP3Pb/PB1N3P/R3K1NR b KQkq - 6 21|Bg2 Ngf3 Bxh1|Winning Move|1200
rn2kb1r/pp2pppp/2pp1n2/q4b2/3P4/2NBP3/PPPQ1PPP/R1B1K1NR w KQkq - 3 6|b4 Qxb4 Bxf5|Winning Move|1200
1n1k4/1p3Q2/r3p1p1/p3P1N1/2q5/P1nr4/P2B1PPP/2R1K2R b K - 2 21|Re3+ fxe3 Qe2#|Mate in 2|1350
1r3bn1/3R2p1/8/2q1p3/7P/2p1k1P1/PP6/2K2Q2 w - - 0 36|Rd3+ Ke4 Qf3#|Mate in 2|1350
1r5r/2Q2p2/3ppkp1/p3n2p/1bP1b2P/1P6/P3BPP1/1R1R2K1 b - - 4 27|Rb7 Qxb7 Bxb7|Sacrifice|1350
1rbk4/3q2b1/1p4pp/p1p1p2n/P1PpP2P/NP1P2P1/4Br1N/R2QB1RK b - - 2 28|Rxh2+ Kxh2 Qh3#|Mate in 2|1350
2B3k1/p6p/8/4q1p1/P5Pn/Rb5P/1P2N3/1K6 b - - 0 37|Qe4+ Ka1 Qh1+ Nc1 Qxc1#|Mate in 3|1350
2k1N2R/3p4/1p6/1P1K4/1b6/8/8/8 w - - 10 57|Nd6+ Kc7 Rc8#|Mate in 2|1350
2kr3q/1ppnnp2/8/1N3b2/p1P2P2/PN2BB2/6Q1/2KR4 w - - 0 39|Bxb7+ Kb8 Ba7#|Mate in 2|1350
2kr4/pp1q4/4pQ2/2b2p2/2B2B2/2N1PP2/PPP3P1/R3K2n b Q - 2 24|Qd2+ Kf1 Qf2#|Mate in 2|1350
2r1k1nr/1p1bpp2/1q4pb/p1PpP2p/Pn1P1B2/2N4P/1KPQ1PP1/3RNB1R b k - 0 18|Nd3+ Ka1 Qb2#|Mate in 2|1350
3r1r1k/7p/p1Pb4/P2B2p1/4p2P/2p1PP1R/1P1B1P2/4K1N1 w - - 0 31|Bxc3+ Be5 Bxe5+ Rf6 Bxf6#|Mate in 3|1350
5k2/1p3B1Q/3b1q1p/5bp1/2P5/4P2P/5P2/6K1 w - - 1 40|Qg8+ Ke7 Qe8#|Mate in 2|1350
5k2/5p1p/5P1b/p1p1B3/1nB2P1N/6R1/2b1K2P/3r4 w - - 0 38|Nf5 Bxf5 Kxd1|Sacrifice|1350
8/7n/3Q2k1/p1p3p1/2P5/P2P2P1/2p1KP2/5r2 b - - 0 41|Nf6 Kxf1 c1=Q+|Winning Move|1350
b7/8/8/2r2r1p/P4Qpk/1PP2P2/7K/6R1 w - - 1 56|Rxg4+ hxg4 Qxg4#|Mate in 2|1350
r2k4/p2bb1pp/1pn1P3/3Q4/3p1q2/P2B2p1/1P6/RN4K1 b - - 0 27|Qf2+ Kh1 Qh2#|Mate in 2|1350
r3k1r1/3b1p2/2p5/p3q3/Nb5R/1Q4P1/PP2P1B1/R4K2 w q - 0 22|Re4 Qxe4 Bxe4|Sacrifice|1350
r3k2r/1bpp1ppp/pp2p3/6q1/P2P1P2/1Qn1P2P/1P2N1P1/RNB2K1R b kq - 0 14|Qxg2+ Ke1 Qxe2#|Mate in 2|1350
r3kb1r/3q1pp1/p1p1p2p/Q2nB3/P1pP3P/1p2PB2/1P1N1P2/R3K2R b KQkq - 0 21|Bb4 Qxb4 Nxb4|Sacrifice|1350
rn1qkb1r/pp2ppp1/2p4n/3p1b2/3PPP1p/6PN/PPPN2BP/R1BQK2R b KQkq - 0 7|Bg4 Bf3 Bxh3|Winning Move|1350
rnb1k1nr/2p1bppp/pp2p3/3q4/8/3B3P/PPPPQPP1/RNB1K1NR w KQkq - 0 8|Be4 Qd7 Bxa8|Winning Move|1350
rnb1kb1r/pp2np2/2p1p2p/3p4/4Pp2/3PqN2/PPPNB1PP/R1BQK2R w kq - 0 10|Nc4 dxc4 Bxe3|Sacrifice|1350
1r1qk2r/1b1n1pp1/2Q1p2p/p2pP3/NB6/4P3/P3BPPP/1R3RK1 w - - 1 19|Qxe6+ fxe6 Bh5+ g6 Bxg6#|Mate in 3|1500
2b4r/4qpnk/8/1p4R1/1Pp1PP2/P2p3P/3P3K/4Q3 w - - 1 45|Qh4+ Kg8 Rxg7+ Kxg7 Qxe7|Winning Move|1500
2k5/ppp5/3r2pR/4p3/P1BbP1P1/3R4/2P2rP1/4K3 w - - 6 27|Rxd4 Rxd4 Be6+ Kd8 Kxf2|Sacrifice|1500
2r3r1/3k4/pp3p2/1N1q1n1p/7P/5P2/PP3K2/1R1QB2R b - - 3 37|Rg2+ Kxg2 Ne3+ Kh2 Nxd1|Sacrifice|1500
3r4/4b1pp/2k5/1pp1P3/4N2P/1P2Pb2/2R5/R1B1K3 b - - 0 29|Bxh4+ Ng3 Bxg3+ Rf2 Rd1#|Mate in 3|1500
8/Q4p2/2k2N2/p2p1P2/7p/6r1/r7/4K3 b - - 1 46|Rg1+ Qxg1 Ra1+ Kf2 Rxg1|Sacrifice|1500
B5k1/4Q3/4p3/2P3Bp/2q3pP/2n2pP1/5P1R/6K1 b - - 7 37|Ne2+ Kh1 Nxg3+ fxg3 Qf1#|Mate in 3|1500
r2r2k1/6b1/3qNpp1/p2N3p/P2Q1PnP/1P2R3/6P1/3R2K1 b - - 5 34|Qxd5 Qxd5 Rxd5 Rxd5 Nxe3|Sacrifice|1500
r3kbnr/1p3p1p/2p1b1p1/pB6/4N2q/P1Q5/1P3PPP/R3K1NR w KQkq - 3 14|Bxc6+ bxc6 Qxc6+ Bd7 Qxa8+|Sacrifice|1500
r3q3/1p1b2r1/2ppNk2/4p3/n1PPPp2/N6P/PP4Q1/R1B1K2R w - - 2 26|Qxg7+ Kxe6 d5+ cxd5 cxd5#|Mate in 3|1500
r5k1/2pq1p2/p5n1/P6n/1PPNN3/3P3r/3BQP2/4R1K1 w - - 5 31|Qxh5 Rxh5 Nf6+ Kg7 Nxd7|Sacrifice|1500
rnb1k2r/1pp1qppp/3b3n/pN1p4/3P4/3K4/PPP2PPP/R2Q1BNR b kq - 3 8|Bf5+ Kc3 Bb4+ Kb3 a4#|Mate in 3|1500
rnb1k2r/pp1p1ppp/3b3n/q1p1P3/3P1p2/2P2N2/PP2QPPP/RN2KB1R w KQkq - 1 9|exd6+ Kf8 Qe7+ Kg8 Qe8#|Mate in 3|1500
1q6/7k/8/8/8/p5R1/7K/R7 w - - 13 69|Rh1 Qb7 Kg1+ Qxh1+ Kxh1|Endgame|1525
r1b1k2r/ppq1npp1/1n2p2p/B1bpP3/5P2/P2B1N2/1PP1Q1PP/RN2K2R w KQkq - 3 14|b4 Nc6 bxc5 Nxa5 cxb6|Winning Move|1525
rnb1kb1r/pppqpp2/5n1p/1B4B1/Q2Pp3/2P5/PP3PPP/RN2K1NR b KQkq - 3 7|c6 Bxf6 cxb5 Qc2 exf6|Winning Move|1525
2kr4/1pp5/p7/4Qp2/1P6/P5P1/2P2K1P/3r4 b - - 11 39|R8d2+ Kf3 Rf1+ Ke3 Re1+ Kxd2 Rxe5|Winning Move|1650
3N2k1/p2R4/P4B1p/5p2/8/3p2K1/1pqP1P2/8 w - - 0 50|Rg7+ Kf8 Ne6+ Ke8 Re7#|Mate in 3|1650
8/8/2rq4/2pp3P/8/1pk3p1/R7/3Q3K w - - 0 61|Qd2+ Kc4 Ra4+ Kb5 Qa5#|Mate in 3|1650
r3k2r/1pp3p1/2n2n2/P5Np/2Q5/qP2P1N1/3BbPPP/5RK1 w - - 0 26|Qf7+ Kd8 Ne6+ Kc8 Qxc7#|Mate in 3|1650
k7/8/2N5/6P1/1P2P1K1/1P5P/8/qb1R4 w - - 2 59|Rd7 Bxe4 Ra7+ Qxa7 Nxa7|Winning Move|1675
r4k2/1p1R1P2/p4b2/2Q4p/1P6/P5Pb/4q2P/5RK1 b - - 2 44|Be7 Qxe7+ Qxe7 Rxe7 Kxe7|Sacrifice|1675
4k3/p4pp1/2pr4/1p6/1P1Bp3/2PnN2q/P3NP2/1R1Q2K1 b - - 3 27|Rh6 Ng3 Qh2+ Kf1 Qxf2#|Mate in 3|1850
8/1P2kp2/2B3p1/4P3/7p/2n4P/8/7K w - - 2 46|b8=Q Ke6 Qd6+ Kf5 Qf6#|Mate in 3|1850
`;

export const RACE_PUZZLES: RacePuzzle[] = LINES.trim().split('\n').map(line => {
  const [fen, moves, kind, rating] = line.split('|');
  return { fen, moves: moves.split(' '), kind, rating: Number(rating) };
});
