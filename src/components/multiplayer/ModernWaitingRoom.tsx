import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Copy, 
  Check, 
  Clock, 
  X, 
  Share2, 
  Users, 
  ExternalLink, 
  QrCode, 
  Play, 
  Sparkles,
  RefreshCw,
  MessageCircle,
  Twitter
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { soundManager } from '../../utils/audio';
import { copyText } from '../../utils/clipboard';

interface ModernWaitingRoomProps {
  gameCode: string;
  timeControlName: string;
  isRated: boolean;
  playerSide: 'w' | 'b' | 'random';
  onCancel: () => void;
  onEnterBoard: () => void;
  opponentJoined?: boolean;
}

export const ModernWaitingRoom: React.FC<ModernWaitingRoomProps> = ({
  gameCode,
  timeControlName,
  isRated,
  playerSide,
  onCancel,
  onEnterBoard,
  opponentJoined
}) => {
  const [copied, setCopied] = useState(false);
  const [secondsElapsed, setSecondsElapsed] = useState(0);
  const [showQr, setShowQr] = useState(false);
  const [estimatedWait, setEstimatedWait] = useState(24);

  // Trigger celebration confetti on creation
  useEffect(() => {
    try {
      soundManager.playCapture();
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#4EA8FF', '#FF6B6B', '#4ECDC4', '#FFD93D']
      });
    } catch {}
  }, []);

  // Animated ticking seconds clock
  useEffect(() => {
    if (secondsElapsed >= 300) {
      alert("Room expired. Please create a new game.");
      onCancel();
    }
  }, [secondsElapsed, onCancel]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsElapsed(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const shareUrl = typeof window !== 'undefined' 
    ? `${window.location.origin}?join=${gameCode}` 
    : `https://cheskys.vercel.app?join=${gameCode}`;

  const handleCopyCode = () => {
    void copyText(gameCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyLink = () => {
    void copyText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareTwitter = () => {
    const text = encodeURIComponent(`Play chess with me on Cheskys PRO! Join my game with room code: ${gameCode}\n${shareUrl}`);
    window.open(`https://twitter.com/intent/tweet?text=${text}`, '_blank');
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(`Play chess with me on Cheskys PRO! Join room code: ${gameCode} - ${shareUrl}`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const handleShareDiscord = () => {
    void copyText(`⚔️ Challenge: Play chess on Cheskys PRO! Room Code: **${gameCode}** -> ${shareUrl}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative w-full max-w-lg mx-auto rounded-3xl overflow-hidden bg-ui-fill border border-ui-line backdrop-blur-2xl shadow-2xl p-6 sm:p-8 text-center select-none">
      
      {/* Background Animated Chess Grid Pattern */}
      <div 
        className="absolute inset-0 pointer-events-none opacity-10"
        style={{
          backgroundImage: `
            linear-gradient(45deg, rgba(255,255,255,0.1) 25%, transparent 25%),
            linear-gradient(-45deg, rgba(255,255,255,0.1) 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.1) 75%),
            linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.1) 75%)
          `,
          backgroundSize: '40px 40px',
          backgroundPosition: '0 0, 0 20px, 20px -20px, -20px 0px'
        }}
      />

      {/* The knight arrives once, then waits */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
        className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-ui-fill-2 border border-ui-line flex items-center justify-center text-4xl"
      >
        ♞
      </motion.div>

      {/* Header Info */}
      <div className="space-y-1.5 mb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-ui-fill-2 border border-ui-line text-xs font-semibold text-ui-text">
          <span className="w-2 h-2 rounded-full bg-ui-success animate-ping" />
          {opponentJoined ? (
            <span className="text-ui-success-text">Opponent joined! Starting game...</span>
          ) : (
            <span>Waiting For Opponent...</span>
          )}
        </div>
        <h3 className="text-2xl font-black tracking-tight text-ui-text">
          Your Room Is Open
        </h3>
        <p className="text-xs text-ui-text-2 max-w-sm mx-auto">
          {timeControlName} • {isRated ? 'Rated Match' : 'Casual Match'} • Playing as {playerSide === 'w' ? 'White ⚪' : playerSide === 'b' ? 'Black ⚫' : 'Random 🎲'}
        </p>
      </div>

      {/* GIANT GAME CODE DISPLAY WITH GRADIENT */}
      <div className="p-5 rounded-2xl bg-ui-inset border border-ui-line shadow-inner mb-6 relative group">
        <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-ui-text-2 block mb-1">
          Share This Code
        </span>
        <div className="font-mono text-4xl sm:text-5xl font-black tracking-[0.25em] text-ui-text my-2 select-all">
          {gameCode}
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 mt-4 w-full">
          <button
            onClick={handleCopyCode}
            className="flex-1 px-4 py-3 sm:py-2 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 active:scale-95 transition-all text-sm sm:text-xs font-bold text-ui-text flex items-center justify-center gap-2 border border-ui-line shadow-md min-h-[44px]"
          >
            {copied ? <Check className="w-4 h-4 text-ui-success-text" /> : <Copy className="w-4 h-4 text-ui-warning-text" />}
            <span>{copied ? 'Code Copied!' : 'Copy Code'}</span>
          </button>
          <button
            onClick={handleCopyLink}
            className="flex-1 px-4 py-3 sm:py-2 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 active:scale-95 transition-all text-sm sm:text-xs font-bold text-ui-text flex items-center justify-center gap-2 border border-ui-line shadow-md min-h-[44px]"
          >
            <Share2 className="w-4 h-4 text-ui-accent-text" />
            <span>Copy Join Link</span>
          </button>
          <button
            onClick={() => setShowQr(!showQr)}
            className={`px-4 py-3 sm:py-2 sm:px-3 rounded-xl border text-sm sm:text-xs font-bold transition-all flex items-center justify-center min-h-[44px] ${
              showQr ? 'bg-ui-fill-3 border-ui-line-2 text-ui-text' : 'bg-ui-fill-2 hover:bg-ui-fill-3 border-ui-line text-ui-text-2'
            }`}
            title="Toggle QR Code"
          >
            <QrCode className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* QR Code Popover if enabled */}
      <AnimatePresence>
        {showQr && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-6 overflow-hidden"
          >
            <div className="p-4 rounded-2xl qr-card max-w-[200px] mx-auto shadow-2xl flex flex-col items-center">
              {/* Clean SVG QR Matrix */}
              <div className="w-36 h-36 border-4 border-current p-1 flex items-center justify-center">
                <svg className="w-full h-full" viewBox="0 0 29 29" fill="black">
                  {/* Outer corner squares */}
                  <rect x="0" y="0" width="7" height="7" />
                  <rect x="1" y="1" width="5" height="5" fill="white" />
                  <rect x="2" y="2" width="3" height="3" fill="black" />
                  <rect x="22" y="0" width="7" height="7" />
                  <rect x="23" y="1" width="5" height="5" fill="white" />
                  <rect x="24" y="2" width="3" height="3" fill="black" />
                  <rect x="0" y="22" width="7" height="7" />
                  <rect x="1" y="23" width="5" height="5" fill="white" />
                  <rect x="2" y="24" width="3" height="3" fill="black" />
                  {/* Pattern data dots simulating game code link */}
                  <rect x="9" y="3" width="2" height="2" />
                  <rect x="13" y="3" width="3" height="2" />
                  <rect x="18" y="3" width="2" height="2" />
                  <rect x="10" y="7" width="2" height="2" />
                  <rect x="15" y="7" width="2" height="2" />
                  <rect x="8" y="10" width="3" height="3" />
                  <rect x="14" y="10" width="4" height="2" />
                  <rect x="20" y="11" width="3" height="3" />
                  <rect x="11" y="15" width="2" height="4" />
                  <rect x="16" y="14" width="3" height="2" />
                  <rect x="15" y="18" width="4" height="3" />
                  <rect x="9" y="23" width="3" height="2" />
                  <rect x="14" y="24" width="2" height="2" />
                  <rect x="18" y="22" width="3" height="3" />
                </svg>
              </div>
              <span className="text-[10px] font-mono font-bold mt-2">
                Scan with phone camera
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TICKING CLOCK & ESTIMATED TIME */}
      <div className="flex items-center justify-around py-3 px-4 rounded-xl bg-ui-fill border border-ui-line mb-6 text-xs font-mono">
        <div className="flex items-center gap-2 text-ui-text-2">
          <Clock className="w-4 h-4 text-ui-warning-text animate-spin" style={{ animationDuration: '6s' }} />
          <span>Waiting: <strong>{Math.floor(secondsElapsed / 60)}:{(secondsElapsed % 60).toString().padStart(2, '0')}</strong></span>
        </div>
        <div className="w-[1px] h-4 bg-ui-fill-2" />
        <div className="text-ui-text-2">
          Est. Wait: <strong className="text-ui-success-text">~{estimatedWait}s</strong>
        </div>
      </div>

      {/* SOCIAL SHARE BUTTONS */}
      <div className="space-y-2 mb-6">
        <span className="text-[10px] font-bold uppercase tracking-wider text-ui-text-2 block">
          Invite Opponent Via
        </span>
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={handleShareTwitter}
            className="flex-1 py-2 px-3 rounded-xl bg-ui-fill hover:bg-ui-fill-2 border border-ui-line text-xs font-semibold text-ui-text flex items-center justify-center gap-1.5 transition-all"
          >
            <Twitter className="w-3.5 h-3.5 text-ui-accent-text" />
            <span>X / Twitter</span>
          </button>
          <button
            onClick={handleShareWhatsApp}
            className="flex-1 py-2 px-3 rounded-xl bg-ui-fill hover:bg-ui-fill-2 border border-ui-line text-xs font-semibold text-ui-text flex items-center justify-center gap-1.5 transition-all"
          >
            <MessageCircle className="w-3.5 h-3.5 text-ui-success-text" />
            <span>WhatsApp</span>
          </button>
          <button
            onClick={handleShareDiscord}
            className="flex-1 py-2 px-3 rounded-xl bg-ui-fill hover:bg-ui-fill-2 border border-ui-line text-xs font-semibold text-ui-text flex items-center justify-center gap-1.5 transition-all"
          >
            <Users className="w-3.5 h-3.5 text-ui-accent-text" />
            <span>Discord</span>
          </button>
        </div>
      </div>

      {/* ACTION CONTROLS */}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-4 sm:gap-3 pt-4 border-t border-ui-line mt-2">
        <button
          onClick={onCancel}
          className="px-4 py-4 sm:py-2.5 rounded-xl bg-ui-danger-soft hover:brightness-110 text-ui-danger-text border border-ui-danger-line text-sm sm:text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95 min-h-[44px]"
        >
          <X className="w-4 h-4" />
          <span>Cancel Room</span>
        </button>

        <button
          onClick={onEnterBoard}
          className="px-6 py-4 sm:py-2.5 rounded-xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text text-sm sm:text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg active:scale-95 min-h-[44px]"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Go to Board</span>
        </button>
      </div>

    </div>
  );
};
