import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogRef } from '../../system/useDialogRef';
import { AtSign } from 'lucide-react';
import { UsernamePicker } from './UsernamePicker';

/** Asks a signed-in player without a username to choose one. "Later" hides it for this visit. */
export const UsernamePrompt: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const dialogRef = useDialogRef(onClose);
  const [done, setDone] = useState<string | null>(null);
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="username-prompt-title">
      <div className="w-full max-w-sm rounded-2xl border p-6 space-y-4" style={{ background: 'var(--ds-elevated, #0f172a)', borderColor: 'var(--ds-border, rgba(255,255,255,0.1))', boxShadow: 'var(--ds-shadow-lg)' }}>
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl" style={{ background: 'var(--ds-accent-soft, rgba(139,92,246,0.15))', color: 'var(--ds-accent-text, #c4b5fd)' }}><AtSign className="w-5 h-5" aria-hidden /></div>
          <div>
            <h2 id="username-prompt-title" className="text-lg font-black" style={{ color: 'var(--ds-text, #fff)' }}>{done ? `You are @${done}` : 'Choose your username'}</h2>
            <p className="text-xs mt-1" style={{ color: 'var(--ds-text-2, #94a3b8)' }}>
              {done ? 'Friends can now find you by this name.' : 'Friends find and add you by this name. Only one player can have each name.'}
            </p>
          </div>
        </div>
        {done ? (
          <button type="button" onClick={onClose} className="w-full py-3 rounded-xl text-sm font-black hover:brightness-110" style={{ background: 'var(--ds-accent, #8b5cf6)', color: 'var(--ds-on-accent, #fff)' }}>Done</button>
        ) : (
          <UsernamePicker autoFocus onDone={setDone} onSkip={onClose} />
        )}
      </div>
    </div>
  , document.body);
};
