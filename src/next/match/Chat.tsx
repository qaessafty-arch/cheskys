import { useEffect, useState, type FormEvent } from 'react';
import { listenToInGameMessages, sendInGameMessage, type InGameMessage } from '../../services/chatService';
import { Button } from '../design/Button';

/** Text messages between the two players. */
export function Chat({ matchId, uid, name }: { matchId: string; uid: string; name: string }) {
  const [messages, setMessages] = useState<InGameMessage[]>([]);
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => listenToInGameMessages(matchId, all => setMessages(all.filter(m => m.type === 'text'))), [matchId]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const words = text.trim();
    if (!words) return;
    setFailed(false);
    const id = await sendInGameMessage(matchId, { senderUid: uid, senderName: name, text: words, type: 'text' });
    // 'offline_chat' is the service's answer when nothing was saved.
    if (id && id !== 'offline_chat') setText('');
    else setFailed(true);
  };
  return (
    <section aria-label="Chat" className="rounded-lg border border-border bg-surface p-4">
      <h2 className="text-base font-semibold">Chat</h2>
      <ul aria-live="polite" className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm">
        {messages.map(m => <li key={m.id} className="break-words"><span className="text-text-secondary">{m.senderUid === uid ? 'You' : m.senderName}: </span><bdi>{m.text}</bdi></li>)}
      </ul>
      {failed && <p role="alert" className="mt-2 text-sm text-danger">Your message was not sent.</p>}
      <form onSubmit={send} className="mt-3 flex gap-2">
        <input aria-label="Message" maxLength={200} value={text} onChange={e => setText(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-md border border-border-strong bg-background px-3 text-base text-text-primary" />
        <Button type="submit" look="secondary">Send</Button>
      </form>
    </section>
  );
}
