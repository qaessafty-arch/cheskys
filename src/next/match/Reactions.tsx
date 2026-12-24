import { useEffect, useRef, useState } from 'react';
import { EmojiText } from '../../components/EmojiText';
import { listenToInGameMessages, sendInGameMessage } from '../../services/chatService';
import { soundManager } from '../../utils/audio';
import { REACTIONS, reactionAllowed, reactionFor } from '../../utils/reactions';

const SHOWN_MS = 3500;

/** The newest reaction of each player, for a moment. Only the six known ones, from the two players, at a friendly pace. */
export function useReactions(matchId: string, players: (string | undefined)[], me: string): Record<string, string> {
  const [shown, setShown] = useState<Record<string, string>>({});
  const who = useRef(players); who.current = players;
  useEffect(() => {
    let first = true;
    const seen = new Set<string>(), times = new Map<string, number[]>(), timers = new Set<ReturnType<typeof setTimeout>>();
    const stop = listenToInGameMessages(matchId, all => {
      for (const m of all) {
        if (m.type !== 'emote' || seen.has(m.id)) continue;
        seen.add(m.id);
        const now = Date.now(), past = times.get(m.senderUid) ?? [];
        // Reactions from before the page opened are over.
        if (first || !who.current.includes(m.senderUid) || !reactionFor(m.text) || !reactionAllowed(past, now).ok) continue;
        times.set(m.senderUid, [...past, now].slice(-10));
        if (m.senderUid !== me) soundManager.playEmote();
        setShown(s => ({ ...s, [m.senderUid]: m.text }));
        const t = setTimeout(() => { timers.delete(t); setShown(s => (s[m.senderUid] === m.text ? { ...s, [m.senderUid]: '' } : s)); }, SHOWN_MS);
        timers.add(t);
      }
      first = false;
    });
    return () => { stop(); timers.forEach(clearTimeout); };
  }, [matchId, me]);
  return shown;
}

/** Beside a player's name. Read aloud by its meaning, not by the picture. */
export function Reaction({ emoji }: { emoji?: string }) {
  return <span role="status">{emoji && <span key={emoji} data-reaction className="reaction inline-flex items-center gap-1.5 text-sm font-semibold"><span aria-hidden className="text-2xl leading-none"><EmojiText text={emoji} /></span>{reactionFor(emoji)?.label}</span>}</span>;
}

export function ReactionKeys({ matchId, uid, name }: { matchId: string; uid: string; name: string }) {
  const sent = useRef<number[]>([]);
  const [resting, setResting] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!resting) return;
    const t = setTimeout(() => setResting(false), Math.max(200, reactionAllowed(sent.current, Date.now()).waitMs));
    return () => clearTimeout(t);
  }, [resting]);
  const send = async (emoji: string) => {
    const now = Date.now();
    if (!reactionAllowed(sent.current, now).ok) { setResting(true); return; }
    sent.current = [...sent.current, now].slice(-10); setResting(true); setFailed(false);
    const id = await sendInGameMessage(matchId, { senderUid: uid, senderName: name, text: emoji, type: 'emote' });
    if (!id || id === 'offline_chat') setFailed(true);
  };
  return (
    <div>
      <div role="group" aria-label="Quick reactions" className="grid grid-cols-6 gap-1">
        {REACTIONS.map(r => <button key={r.key} type="button" title={r.label} aria-label={r.label} disabled={resting} onClick={() => void send(r.emoji)} className="flex min-h-11 items-center justify-center rounded-md bg-surface-raised text-2xl hover:bg-border active:translate-y-px disabled:opacity-45"><EmojiText text={r.emoji} /></button>)}
      </div>
      {failed && <p role="alert" className="mt-2 text-sm text-danger">Your reaction was not sent.</p>}
    </div>
  );
}
