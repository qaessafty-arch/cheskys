import React, { useState } from 'react';
import { splitEmoji } from '../utils/emojiArt';

const Art: React.FC<{ emoji: string; src: string }> = ({ emoji, src }) => {
  const [broken, setBroken] = useState(false);
  if (broken) return <>{emoji}</>;
  // The emoji itself is the name, so it is read aloud and copied as before.
  return <img src={src} alt={emoji} draggable={false} decoding="async" onError={() => setBroken(true)} className="emoji-art" />;
};

/** A text whose emojis are drawn as Fluent 3D pictures, sized to the text around them. */
export const EmojiText: React.FC<{ text: string | null | undefined }> = ({ text }) =>
  <>{splitEmoji(text ?? '').map((p, i) => (p.art ? <Art key={i} emoji={p.text} src={p.art} /> : <React.Fragment key={i}>{p.text}</React.Fragment>))}</>;
