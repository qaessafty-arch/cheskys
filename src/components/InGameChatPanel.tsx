import React, { useState, useRef, useEffect } from 'react';
import { EmojiText } from './EmojiText';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { 
  Send, 
  Smile, 
  Sticker,
  Volume2, 
  VolumeX, 
  Clock,
  Flag,
  MessageSquare
} from 'lucide-react';
import { InGameMessage } from '../services/chatService';
import { soundManager } from '../utils/audio';
import { sanitizeChatText } from '../utils/sanitize';
import { GlassButton } from './GlassButton';
import { ReportPlayerForm } from './profile/ReportPlayerForm';
import { StickerTray, EmoteContent } from './StickerPicker';
import { useStickerUrls } from '../hooks/useStickerUrls';
import { scrollToEndWithin } from '../utils/scrollWithin';

interface InGameChatPanelProps {
  messages: InGameMessage[];
  onSendMessage: (text: string, type: 'text' | 'canned' | 'emote') => void;
  myUid: string;
  opponentName: string;
  isMuted: boolean;
  onToggleMute: () => void;
  typingMap?: Record<string, boolean>;
  opponentUid?: string;
  onTyping?: (isTyping: boolean) => void;
}

const CANNED_PHRASES = [
  "kodiiiiiiiiiiii ☀️🔥",
  "NAH I'D WIN!! 👑⚡",
  "sacraficeeeeeeee the .......... ♟️💥",
  "Good luck! 🍀",
  "Good game! 🤝",
  "Nice move! 🎯",
  "Oops! 😅",
  "Thinking... ⏳",
  "Rematch? ⚔️"
];

const EMOTES = ['🔥', '👏', '🤯', '😂', '💀', '🏆', '☀️'];

export const InGameChatPanel: React.FC<InGameChatPanelProps> = ({
  messages,
  onSendMessage,
  myUid,
  opponentName,
  isMuted,
  onToggleMute,
  typingMap = {},
  opponentUid,
  onTyping
}) => {
  const { t } = useTranslation();
  const { urls: stickers } = useStickerUrls();
  const [showStickers, setShowStickers] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [lastSentTime, setLastSentTime] = useState(0);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    scrollToEndWithin(messagesEndRef.current, behavior);
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    const now = Date.now();
    if (now - lastSentTime < 1000) {
      setIsRateLimited(true);
      setTimeout(() => setIsRateLimited(false), 1000);
      return;
    }

    const sanitized = sanitizeChatText(inputText.trim());
    if (!sanitized) return;

    onSendMessage(sanitized, 'text');
    if (!isMuted) soundManager.playChat();
    setInputText('');
    setLastSentTime(now);
    if (onTyping) onTyping(false);
  };

  const handleInputChange = (val: string) => {
    setInputText(val);
    if (onTyping) {
      onTyping(true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => onTyping(false), 3000);
    }
  };

  const handleEmote = (emote: string) => {
    onSendMessage(emote, 'emote');
    if (!isMuted) soundManager.playEmote();
  };

  const handleCanned = (phrase: string) => {
    onSendMessage(phrase, 'canned');
    if (!isMuted) soundManager.playChat();
  };

  const isOpponentTyping = opponentUid ? typingMap[opponentUid] : false;

  return (
    <div className="flex flex-col h-full obsidian-panel rounded-3xl border border-ui-line overflow-hidden">
      {/* Mini Header */}
      <div className="ps-4 pe-1 py-0.5 border-b border-ui-line flex items-center justify-between bg-ui-inset">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-ui-accent-text" />
          <span className="text-[10px] font-black uppercase tracking-widest text-ui-text">Live Transmission</span>
        </div>
        <div className="flex items-center gap-1">
        {opponentUid && (
          <button
            type="button"
            onClick={() => { setReported(null); setReporting(open => !open); }}
            aria-label={`Report ${opponentName}`}
            aria-expanded={reporting}
            title={`Report ${opponentName}`}
            className="grid place-items-center min-w-11 min-h-11 rounded-lg transition-colors text-ui-text-2 hover:text-ui-text"
          >
            <Flag className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute chat' : 'Mute chat'}
          aria-pressed={isMuted}
          title={isMuted ? 'Unmute chat' : 'Mute chat'}
          className={`grid place-items-center min-w-11 min-h-11 rounded-lg transition-colors ${isMuted ? 'text-ui-danger-text bg-ui-danger-soft' : 'text-ui-text-2 hover:text-ui-text'}`}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        </div>
      </div>

      {reporting && opponentUid && (
        <ReportPlayerForm uid={opponentUid} name={opponentName} className="p-4 border-b border-ui-line shrink-0"
          onCancel={() => setReporting(false)} onSent={message => { setReporting(false); setReported(message); }} />
      )}
      {reported && <p className="m-0 px-4 py-3 border-b border-ui-line text-sm text-ui-text" role="status">{reported}</p>}

      {/* Messages Area */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center opacity-30 space-y-2">
            <Smile className="w-8 h-8 text-ui-accent-text" />
            <p className="text-[10px] font-black uppercase tracking-widest">Quiet in the Arena</p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isMe = msg.senderUid === myUid;
            const isSystem = msg.type === 'system';

            if (isSystem) {
              return (
                <div key={msg.id || idx} className="flex justify-center">
                  <span className="px-2 py-0.5 rounded-full bg-ui-fill text-[10px] font-bold text-ui-text-2 uppercase">
                    {msg.text}
                  </span>
                </div>
              );
            }

            return (
              <motion.div
                key={msg.id || idx}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} space-y-1`}
              >
                {!isMe && (
                  <span className="text-[10px] font-black uppercase tracking-widest text-ui-text-3 px-1">
                    {msg.senderName}
                  </span>
                )}
                <div
                  className={`max-w-[90%] px-3 py-2 rounded-2xl text-[11px] font-medium leading-tight shadow-md ${
                    isMe
                      ? 'bg-ui-accent text-ui-text rounded-br-xs'
                      : 'bg-ui-panel text-ui-text border border-ui-line rounded-bl-xs'
                  }`}
                >
                  {msg.type === 'emote' ? <EmoteContent text={msg.text} stickerClass="w-24 h-24" artClass="block text-[34px] leading-none" /> : <EmojiText text={msg.text} />}
                </div>
              </motion.div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Typing Indicator */}
      {isOpponentTyping && (
        <div className="px-4 py-1 flex items-center gap-1.5">
          <div className="flex gap-0.5">
            <span className="w-1 h-1 rounded-full bg-ui-accent animate-bounce" />
            <span className="w-1 h-1 rounded-full bg-ui-accent animate-bounce [animation-delay:0.2s]" />
            <span className="w-1 h-1 rounded-full bg-ui-accent animate-bounce [animation-delay:0.4s]" />
          </div>
          <span className="text-[10px] font-black uppercase text-ui-accent-text">{opponentName} is transmitting...</span>
        </div>
      )}

      {/* Quick Actions & Input */}
      <div className="p-3 bg-ui-inset border-t border-ui-line space-y-3">
        {showStickers && stickers.length > 0 && <StickerTray urls={stickers} onSelect={handleEmote} />}

        {/* Emotes */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {EMOTES.map(emote => (
            <button
              key={emote}
              onClick={() => handleEmote(emote)}
              className="shrink-0 w-8 h-8 rounded-lg bg-ui-fill border border-ui-line flex items-center justify-center text-lg hover:bg-ui-accent-soft transition-all active:scale-90"
            >
              <EmojiText text={emote} />
            </button>
          ))}
        </div>

        {/* Canned */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {CANNED_PHRASES.map(phrase => (
            <button
              key={phrase}
              onClick={() => handleCanned(phrase)}
              className="shrink-0 px-2.5 py-1 rounded-full bg-ui-fill border border-ui-line text-[10px] font-black uppercase tracking-wider text-ui-text-2 hover:text-ui-text hover:bg-ui-accent-soft transition-all"
            >
              <EmojiText text={phrase} />
            </button>
          ))}
        </div>

        {/* Text Input */}
        <form onSubmit={handleSend} className="relative flex items-center gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder="Tactical msg..."
            className="flex-1 min-w-0 bg-ui-inset border border-ui-line focus:border-ui-accent-line rounded-xl px-3 py-2 text-[11px] text-ui-text outline-none transition-all"
            maxLength={100}
          />
          {stickers.length > 0 && (
            <button
              type="button"
              onClick={() => setShowStickers(open => !open)}
              aria-expanded={showStickers}
              aria-label={t('stickers.group', 'Stickers')}
              title={t('stickers.group', 'Stickers')}
              className={`shrink-0 w-9 h-9 rounded-xl border border-ui-line flex items-center justify-center transition-colors ${showStickers ? 'bg-ui-accent-soft text-ui-accent-text' : 'bg-ui-fill text-ui-text-2 hover:text-ui-text'}`}
            >
              <Sticker className="w-4 h-4" />
            </button>
          )}
          <GlassButton
            type="submit"
            disabled={!inputText.trim() || isRateLimited}
            className="!w-9 !h-9 !p-0 !rounded-xl"
            variant="primary"
            ariaLabel="Send message"
            title="Send"
          >
            {isRateLimited ? <Clock className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </GlassButton>
        </form>
      </div>
    </div>
  );
};
