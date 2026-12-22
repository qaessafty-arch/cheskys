# How many people the site can carry

Measured on 22 December 2026 with `scripts/load/players.cjs` against a production build on one
machine: guests in real games (a move every 2 to 6 seconds each, faster than people play), with others watching the
games list, and 100,000 finished games stored. A Render Starter has about half a processor and a
free Postgres much less than the test machine, so treat these as upper bounds, not promises.

| 400 players + 200 on the lists | Before | After |
|---|---|---|
| A move answered (middle / slowest 1%) | 746 ms / 1,956 ms | 3 ms / 13 ms |
| The games list (slowest 5%) | 22 s | 22 ms |
| Messages sent each second | 1,326 | 283 |

After the changes, 1,000 people playing at once used about a third of one processor core, with
moves answered in 2 ms (13 ms for the slowest 1%). With 2,000 playing and 1,000 more on the lists
the server was close to full: moves took 76 ms, and almost a second for the slowest 1%.

## What stops growth, in the order it is reached

1. **Postgres expires on 2027-01-08** (OWNER-CHECKLIST §4). Nothing else matters if this is missed.
2. **Firestore's free daily limit:** 50,000 reads and 20,000 writes. A signed-in visit costs about
   5 reads, so roughly 10,000 signed-in visits a day use it up; sign-in then fails until midnight
   Pacific time. Moving profiles to Postgres removes this limit (firestore-exit-plan.md).
3. **The server plan.** Starter should carry several hundred people playing at once. Standard (one
   whole processor) should carry around a thousand or more.
4. **One server only.** Games live in the memory of one process, so a second server cannot simply
   be added. Several thousand playing at the same moment needs shared state between servers
   (for example Redis with the Socket.IO adapter) and games assigned to a server.

Ten thousand registered players, or ten thousand visits spread over a day, usually means a few
hundred to a thousand online at the busiest moment. Ten thousand people playing at the very same
moment is a different size of system, and this one does not carry it.
