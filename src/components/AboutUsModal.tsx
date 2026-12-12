import React, { useEffect, useState } from 'react';
import { useDialogRef } from '../system/useDialogRef';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Info, 
  Heart, 
  Globe, 
  ShieldCheck, 
  Code, 
  MessageCircle, 
  Play, 
  Send,
  ExternalLink,
  Users,
  Github,
  Youtube,
  Twitter,
  MessageSquare,
  Instagram
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { AboutUsConfig } from '../types/chess';
import { brandUrl } from '../brand/Brand';
import { KurdishFlag } from './KurdishFlag';
import { AboutUsEditor } from './AboutUsEditor';
import { useAuth } from '../context/AuthContext';

interface AboutUsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FALLBACK_CONFIG: AboutUsConfig = {
  appName: "Cheskys PRO",
  tagline: "More than a game",
  founderNote: "Made in Kurdistan, Cheskys PRO is a chess app that celebrates Kurdish culture, the Peshmerga and the Zagros mountains.",
  visionParagraphs: "We want to bring Kurdish players around the world together through chess. The app mixes a strong chess engine with Kurdish themes and stories, and rewards fair play.",
  socialLinks: {
    discord: "https://discord.gg/chesskys",
    github: "https://github.com/qayssafty",
    twitter: "https://twitter.com/chesskys",
    telegram: "https://t.me/chesskys"
  },
  credits: "Developed with passion by Qays Safty. Special thanks to the Peshmerga Vanguard community for their continuous support and testing.",
  announcementBanner: "Welcome to Cheskys!"
};

export const AboutUsModal: React.FC<AboutUsModalProps> = ({ isOpen, onClose }) => {
  const dialogRef = useDialogRef(onClose);
  const [config, setConfig] = useState<AboutUsConfig>(FALLBACK_CONFIG);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [savedNote, setSavedNote] = useState('');
  const { user, isDeveloper, isAdmin } = useAuth();
  // Staff see an Edit button; the database rules decide whether the save is accepted
  const canEdit = !!user && (isDeveloper || isAdmin);

  useEffect(() => {
    if (!isOpen) return;

    const unsubscribe = onSnapshot(
      doc(db, 'system_configs', 'aboutUs'),
      (docSnap) => {
        if (docSnap.exists()) {
          setConfig(docSnap.data() as AboutUsConfig);
        } else {
          setConfig(FALLBACK_CONFIG);
        }
        setLoading(false);
      },
      (err) => {
        console.warn('AboutUs config stream:', err.message);
        setConfig(FALLBACK_CONFIG);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div ref={dialogRef} className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative w-full max-w-2xl bg-[#111827] border border-[#1F293D] rounded-2xl overflow-hidden shadow-2xl"
        >
          {/* Header: the Obsidian Blue arena artwork */}
          <div className="relative h-40 sm:h-48 overflow-hidden" data-ds-keep>
            <img src={brandUrl('banner-1200.webp')} alt="" aria-hidden="true" decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-[42%_32%] select-none" draggable={false} />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,7,13,0)_30%,rgba(5,7,13,0.92)_100%)]" />
            <div className="absolute bottom-3 left-5 right-14">
              <h2 className="brand-wordmark text-2xl sm:text-3xl">{config.appName}</h2>
              <p className="text-[#B8C3D2] font-medium text-xs sm:text-sm uppercase tracking-[0.2em] mt-1">{config.tagline}</p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="absolute top-3 right-3 p-2 bg-[#05070D]/70 hover:bg-[#05070D] rounded-full text-[#DDE5F0] transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Announcement Banner */}
          {config.announcementBanner && (
            <div className="bg-amber-500/10 border-y border-amber-500/20 px-6 py-2">
              <p className="text-amber-400 text-xs font-semibold text-center uppercase tracking-widest animate-pulse">
                {config.announcementBanner}
              </p>
            </div>
          )}

          {/* Content Area */}
          <div className="max-h-[60vh] overflow-y-auto p-6 space-y-8 scrollbar-thin scrollbar-thumb-slate-700">
            {editing && user ? (
              <AboutUsEditor
                initial={config}
                uid={user.uid}
                onCancel={() => setEditing(false)}
                onSaved={saved => { setConfig(c => ({ ...c, ...saved })); setEditing(false); setSavedNote('Saved. Everyone now sees the new page.'); setTimeout(() => setSavedNote(''), 4000); }}
              />
            ) : (<>
            
            {/* Kurdish identity */}
            <section className="flex items-center gap-4 p-4 rounded-xl border border-white/10 bg-white/[0.03]">
              <KurdishFlag className="h-12 aspect-[3/2] w-auto shrink-0 rounded-[3px] ring-1 ring-white/15" title="Flag of Kurdistan" />
              <div>
                <div className="text-slate-100 font-bold">Kurdistan plays stronger</div>
                <p className="text-slate-400 text-sm leading-relaxed">Cheskys is built in Kurdistan and carries its flag: red, white and green with the golden sun of 21 rays. More than a game.</p>
              </div>
            </section>

            {/* Founder's Note */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-slate-100 font-bold text-lg">
                <Heart size={20} className="text-rose-500" />
                <h3>Founder's Note</h3>
              </div>
              <p className="text-slate-400 leading-relaxed italic border-l-4 border-[#1F293D] pl-4">
                "{config.founderNote || FALLBACK_CONFIG.founderNote}"
              </p>
            </section>

            {/* Our Vision */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-slate-100 font-bold text-lg">
                <Globe size={20} className="text-blue-500" />
                <h3>Our Vision</h3>
              </div>
              <div className="text-slate-400 leading-relaxed space-y-4">
                {(config.visionParagraphs || FALLBACK_CONFIG.visionParagraphs).split('\n').map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </section>

            {/* Core Values / Stats */}
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 bg-[#0B0F19] border border-[#1F293D] rounded-xl flex items-center gap-3">
                <div className="p-2 bg-emerald-500/20 text-emerald-500 rounded-lg">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <div className="text-xs text-slate-500 font-bold uppercase">Security</div>
                  <div className="text-sm text-slate-200">Secure Sign-In</div>
                </div>
              </div>
              <div className="p-4 bg-[#0B0F19] border border-[#1F293D] rounded-xl flex items-center gap-3">
                <div className="p-2 bg-amber-500/20 text-amber-500 rounded-lg">
                  <Users size={20} />
                </div>
                <div>
                  <div className="text-xs text-slate-500 font-bold uppercase">Community</div>
                  <div className="text-sm text-slate-200">Kurdish Players</div>
                </div>
              </div>
            </div>

            {/* Connect */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-slate-100 font-bold text-lg">
                <ExternalLink size={20} className="text-amber-500" />
                <h3>Connect With Us</h3>
              </div>
              <div className="flex flex-wrap gap-3">
                {config.socialLinks.discord && (
                  <a href={config.socialLinks.discord} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2 bg-[#1F293D] hover:bg-[#2D3748] rounded-full text-slate-200 transition-colors text-sm">
                    <MessageSquare size={16} className="text-[#5865F2]" /> 
                    <span>Discord</span>
                  </a>
                )}
                {config.socialLinks.github && (
                  <a href={config.socialLinks.github} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2 bg-[#1F293D] hover:bg-[#2D3748] rounded-full text-slate-200 transition-colors text-sm">
                    <Github size={16} />
                    <span>GitHub</span>
                  </a>
                )}
                {config.socialLinks.twitter && (
                  <a href={config.socialLinks.twitter} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2 bg-[#1F293D] hover:bg-[#2D3748] rounded-full text-slate-200 transition-colors text-sm">
                    <Twitter size={16} className="text-[#1DA1F2]" />
                    <span>Twitter</span>
                  </a>
                )}
                {config.socialLinks.telegram && (
                  <a href={config.socialLinks.telegram} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2 bg-[#1F293D] hover:bg-[#2D3748] rounded-full text-slate-200 transition-colors text-sm">
                    <Send size={16} className="text-[#0088cc]" />
                    <span>Telegram</span>
                  </a>
                )}
                {config.socialLinks.youtube && (
                  <a href={config.socialLinks.youtube} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2 bg-[#1F293D] hover:bg-[#2D3748] rounded-full text-slate-200 transition-colors text-sm">
                    <Youtube size={16} className="text-[#FF0000]" />
                    <span>YouTube</span>
                  </a>
                )}
              </div>
            </section>

            {/* Credits */}
            <section className="pt-6 border-t border-[#1F293D]">
               <div className="flex items-center gap-2 text-slate-500 mb-2">
                 <Code size={16} />
                 <span className="text-xs font-bold uppercase tracking-widest">Credits</span>
               </div>
               <p className="text-slate-500 text-sm italic">
                 {config.credits}
               </p>
            </section>
            </>)}
          </div>

          {/* Footer */}
          <div className="p-6 bg-[#0B0F19]/50 border-t border-[#1F293D] flex items-center justify-between">
            <div className="flex items-center gap-3">
              {canEdit && !editing && (
                <button onClick={() => setEditing(true)} className="px-4 py-2 rounded-lg border border-sky-500/40 text-sky-300 text-xs font-bold hover:bg-sky-500/10">
                  Edit page
                </button>
              )}
              <span role="status" className="text-xs text-emerald-400 font-medium">{savedNote}</span>
              <a href="/privacy/" target="_blank" rel="noopener" className="text-xs text-slate-400 underline hover:text-white">Privacy</a>
              <a href="/terms/" target="_blank" rel="noopener" className="text-xs text-slate-400 underline hover:text-white">Terms</a>
            </div>
            <button
              onClick={onClose}
              className="px-6 py-2 bg-gradient-to-r from-amber-500 to-[#F59E0B] rounded-lg text-black font-black text-xs uppercase tracking-widest hover:scale-105 active:scale-95 transition-transform"
            >
              Close
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
