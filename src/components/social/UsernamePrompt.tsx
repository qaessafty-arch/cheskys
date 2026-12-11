import React, { useState } from 'react';
import { useDialogRef } from '../../system/useDialogRef';
import { AtSign } from 'lucide-react';
import { UsernamePicker } from './UsernamePicker';

/** Asks a signed-in player without a username to choose one. "Later" hides it for this visit. */
export const UsernamePrompt: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const dialogRef = useDialogRef(onClose);
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="username-prompt-title">
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-white/10 p-6 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-violet-500/15 text-violet-300"><AtSign className="w-5 h-5" /></div>
          <div>
            <h2 id="username-prompt-title" className="text-lg font-black text-white">{done ? `You are @${done}` : 'Choose your username'}</h2>
            <p className="text-xs text-slate-400 mt-1">
              {done ? 'Friends can now find you by this name.' : 'Friends find and add you by this name. Only one player can have each name.'}
            </p>
          </div>
        </div>
        {done ? (
          <button type="button" onClick={onClose} className="w-full py-3 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-sm font-black">Done</button>
        ) : (
          <UsernamePicker autoFocus onDone={setDone} onSkip={onClose} />
        )}
      </div>
    </div>
  );
};
