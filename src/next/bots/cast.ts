import { BOT_DEFINITIONS } from '../../engine/bots';
import { WORLDS, type World, type WorldId } from '../arena/worlds';

export type Moment = 'hello' | 'takes' | 'loses' | 'check' | 'won' | 'beaten' | 'draw';

/** A bot as a player meets it: who it is, the piece on its picture, its home world and what it says. */
export interface Bot { id: string; name: string; elo: number; about: string; piece: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; world: World; says: Record<Moment, string> }

const world = (id: WorldId) => WORLDS.find(w => w.id === id)!;
const cast = (id: string, name: string, piece: Bot['piece'], home: WorldId, about: string, [hello, takes, loses, check, won, beaten, draw]: string[]): Bot => ({
  id, name, piece, about, world: world(home), elo: BOT_DEFINITIONS.find(b => b.id === id)!.elo, says: { hello, takes, loses, check, won, beaten, draw },
});

/** From the easiest to the hardest. Strength comes from the engine's own list. */
export const BOTS: Bot[] = [
  cast('bot-pawn', 'Cadet', 'p', 'salon', 'New to the game. Grabs what is near and often leaves pieces open.',
    ['My first big game! Go easy on me.', 'I got one! I actually got one!', 'Oh. Was that one guarded?', 'Check! Is that how you say it?', 'I won? I won! Again?', 'You are really good at this.', 'Nobody lost. I like that.']),
  cast('bot-scout', 'Scout', 'p', 'frost', 'Careful and counts every piece. Misses ideas two moves deep.',
    ['I have looked over the board. Ready.', 'One less to watch.', 'I did not see that coming.', 'Your king is in the open.', 'Slow and careful gets there.', 'You were a step ahead all game.', 'Even ground. Fair enough.']),
  cast('bot-knight', 'Errant', 'n', 'arena', 'Loves forks and lively pieces. Drifts when nothing is happening.',
    ['A worthy opponent, I hope!', 'My lance strikes true!', 'A fair blow. I felt it.', 'Defend your king!', 'A victory to sing about!', 'I yield. Well fought.', 'We both leave with honour.']),
  cast('bot-joker', 'Trickster', 'b', 'circuit', 'Plays strange moves on purpose, just to see your face.',
    ['Pick a move, any move.', 'Now you see it, now you do not.', 'Keep it. It was bait. Probably.', 'Boo!', 'Did you enjoy the show?', 'The joke was on me this time.', 'A draw? How dull. Again!']),
  cast('bot-bishop', 'Tactician', 'b', 'arena', 'Sees pins, skewers and long diagonals. Short attacks are exact.',
    ['Watch the diagonals.', 'That was calculated.', 'I missed a line there.', 'This one is forced.', 'It was all in the diagonals.', 'You calculated deeper than I did.', 'Every line led to a draw.']),
  cast('bot-luffy', 'Corsair', 'r', 'ember', 'Attacks at any price. Gives up pieces for a chance at your king.',
    ['No retreat. Let us go!', 'Yours is mine now!', 'Ha! I had more to burn.', 'Your king is next!', 'Straight through the middle!', 'A good fight beats a safe one.', 'Next time one of us goes down.']),
  cast('bot-rook', 'Mastermind', 'r', 'salon', 'Plans far ahead, takes open files and rarely gives anything away.',
    ['Take your time. I will.', 'As planned.', 'A small change of plan.', 'Your king has few squares left.', 'The plan worked.', 'You broke the plan. Impressive.', 'A balanced game, start to end.']),
  cast('bot-batman', 'Warden', 'r', 'frost', 'Builds a wall and waits for you to run into it.',
    ['Nothing gets past me.', 'You came too close.', 'A crack in the wall. It will hold.', 'Stay back.', 'The wall stands.', 'So it can be broken.', 'You did not get in. I did not get out.']),
  cast('bot-levi', 'Shade', 'n', 'circuit', 'Quiet and exact. One mistake is enough for this one.',
    ['…', 'Careless.', 'Hm. Noted.', 'Behind you.', 'It was over ten moves ago.', 'Clean. Very clean.', 'Neither of us slipped.']),
  cast('bot-queen', 'Regent', 'q', 'arena', 'Attack, defence and endgames, all at full depth.',
    ['Good luck. Play your best move, every move.', 'That decides a lot.', 'Well seen.', 'Check.', 'Good game. Look at move by move where it turned.', 'Excellent. That was a real win.', 'A well-earned draw.']),
  cast('bot-titan', 'Titan', 'k', 'ember', 'The strongest of all. Thinks long and makes no mistakes on purpose.',
    ['Few stay standing.', 'Gone.', 'You have my attention.', 'Kneel.', 'As expected.', 'Remember this day. I will.', 'You held. Not many do.']),
];

export const botById = (id: string | null): Bot | null => BOTS.find(b => b.id === id) ?? null;
