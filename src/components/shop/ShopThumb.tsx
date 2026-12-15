/**
 * Shop product pictures. Each kind gets a small drawing of what it really changes:
 * themes as a tiny screen in their own colours, environments as a room around a board,
 * and animations as a short loop on the player's own board. Boards in the drawings use the
 * player's current board colours, so the pictures match the app around them.
 */
import React from 'react';
import { Crown, Flame, Mountain, ScrollText, Sun } from 'lucide-react';
import type { AppSettings } from '../../types/chess';
import { ChessPiece } from '../ChessPiece';
import { boardLook } from '../../utils/boardPalette';
import { PRESET_THEMES } from '../../utils/themePresets';
import { IDENTITIES } from '../../themes/registry';
import { useSettings } from '../../context/SettingsContext';
import type { Product } from '../../shop/catalog';

const EMBLEMS: Record<string, React.ComponentType<{ className?: string }>> = { sun: Sun, mountain: Mountain, scroll: ScrollText, flame: Flame, crown: Crown };

type Look = { light: string; dark: string; frame: string };

function useBoardLook(): Look {
  let theme: AppSettings['boardTheme'] = 'obsidian-blue';
  try { theme = useSettings().settings.boardTheme; } catch { /* outside the provider: default look */ }
  return boardLook(theme);
}

/** Colours a theme card is drawn with. */
export function themeSwatch(id: string): { bg: string; card: string; text: string; muted: string; accent: string; border: string; light?: string; dark?: string } | null {
  const preset = PRESET_THEMES.find(t => t.id === id);
  if (preset) {
    const c = preset.colors;
    return { bg: c.appBg, card: c.cardBg, text: c.textMain, muted: c.textMuted, accent: c.primary, border: c.cardBorder, light: c.boardLight, dark: c.boardDark };
  }
  const identity = IDENTITIES.find(i => i.id === id);
  if (identity) {
    const [bg, card, text, muted, accent, border] = identity.swatches;
    return { bg, card, text, muted, accent, border };
  }
  return null;
}

/** A tiny screen drawn in the theme's own colours: header, a card with a board, a button. */
function ThemeScreen({ id, look }: { id: string; look: Look }) {
  const s = themeSwatch(id);
  if (!s) return <rect width="120" height="90" fill="#202B36" />;
  const light = s.light ?? look.light, dark = s.dark ?? look.dark;
  return (
    <g>
      <rect width="120" height="90" fill={s.bg} />
      <rect x="0" y="0" width="120" height="13" fill={s.card} />
      <circle cx="9" cy="6.5" r="3.2" fill={s.accent} />
      <rect x="16" y="4.5" width="26" height="4" rx="2" fill={s.text} opacity="0.9" />
      <rect x="98" y="4" width="15" height="5" rx="2.5" fill={s.accent} />
      <rect x="7" y="20" width="62" height="62" rx="4" fill={s.card} stroke={s.border} strokeWidth="0.8" />
      {Array.from({ length: 16 }, (_, i) => {
        const r = Math.floor(i / 4), c = i % 4;
        return <rect key={i} x={13 + c * 12.5} y={26 + r * 12.5} width="12.5" height="12.5" fill={(r + c) % 2 ? dark : light} />;
      })}
      <rect x="75" y="20" width="38" height="30" rx="4" fill={s.card} stroke={s.border} strokeWidth="0.8" />
      <rect x="80" y="26" width="24" height="3.5" rx="1.75" fill={s.text} opacity="0.9" />
      <rect x="80" y="33" width="18" height="3" rx="1.5" fill={s.muted} opacity="0.8" />
      <rect x="80" y="40" width="28" height="3" rx="1.5" fill={s.muted} opacity="0.5" />
      <rect x="75" y="56" width="38" height="11" rx="5.5" fill={s.accent} />
      <rect x="85" y="60" width="18" height="3" rx="1.5" fill={s.bg} opacity="0.85" />
      <rect x="75" y="71" width="38" height="11" rx="5.5" fill="none" stroke={s.border} strokeWidth="1" />
      <rect x="85" y="75" width="18" height="3" rx="1.5" fill={s.text} opacity="0.6" />
    </g>
  );
}

/** A board seen in perspective, sitting on a table. */
function PerspectiveBoard({ look, cx = 60, y = 52, w = 56, h = 22, inset = 10 }: { look: Look; cx?: number; y?: number; w?: number; h?: number; inset?: number }) {
  const n = 6;
  const pt = (u: number, v: number) => {
    const half = (w / 2 - inset) + inset * v; // narrower at the back
    return [cx - half + 2 * half * u, y + h * v] as const;
  };
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const p = [pt(c / n, r / n), pt((c + 1) / n, r / n), pt((c + 1) / n, (r + 1) / n), pt(c / n, (r + 1) / n)];
    cells.push(<polygon key={`${r}-${c}`} points={p.map(q => q.join(',')).join(' ')} fill={(r + c) % 2 ? look.dark : look.light} />);
  }
  const [a, b, cc, d] = [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)];
  return (
    <g>
      <polygon points={`${a[0] - 2},${a[1] - 1} ${b[0] + 2},${b[1] - 1} ${cc[0] + 3},${cc[1] + 2} ${d[0] - 3},${d[1] + 2}`} fill={look.frame} />
      <polygon points={`${d[0] - 3},${d[1] + 2} ${cc[0] + 3},${cc[1] + 2} ${cc[0] + 3},${cc[1] + 5} ${d[0] - 3},${d[1] + 5}`} fill="#000" opacity="0.35" />
      {cells}
    </g>
  );
}

function RoomScene({ id, look }: { id: string; look: Look }) {
  if (id === 'library') {
    const books = ['#7A3B2E', '#2F4A3A', '#8C6A3A', '#3A3F5C', '#6B2F3A', '#4D5F3A', '#8A5A2B', '#344B60'];
    return (
      <g>
        <rect width="120" height="90" fill="#2A1D15" />
        {[8, 26, 44].map((y, row) => (
          <g key={y}>
            <rect x="4" y={y + 14} width="112" height="2.5" fill="#5A3E2A" />
            {Array.from({ length: 22 }, (_, i) => (
              <rect key={i} x={6 + i * 5} y={y + 2 + ((i * 7 + row * 3) % 4)} width="4" height={12 - ((i * 7 + row * 3) % 4)} fill={books[(i + row * 3) % books.length]} />
            ))}
          </g>
        ))}
        <rect y="62" width="120" height="28" fill="#3B2A1E" />
        <ellipse cx="60" cy="66" rx="50" ry="10" fill="#F5C77A" opacity="0.12" />
        <PerspectiveBoard look={look} y={58} h={20} />
      </g>
    );
  }
  if (id === 'hall') {
    return (
      <g>
        <rect width="120" height="90" fill="#1B1E26" />
        {[14, 42, 78, 106].map(x => (
          <g key={x}>
            <rect x={x - 4} y="6" width="8" height="56" fill="#3A3F4B" />
            <rect x={x - 6} y="4" width="12" height="4" fill="#4A505E" />
            <rect x={x - 6} y="60" width="12" height="4" fill="#4A505E" />
          </g>
        ))}
        <circle cx="60" cy="10" r="5" fill="#F5D27A" opacity="0.9" />
        <ellipse cx="60" cy="14" rx="30" ry="12" fill="#F5D27A" opacity="0.08" />
        <rect y="62" width="120" height="28" fill="#2A2D36" />
        <polygon points="50,62 70,62 90,90 30,90" fill="#7A2430" opacity="0.85" />
        <PerspectiveBoard look={look} y={56} h={20} />
      </g>
    );
  }
  if (id === 'terrace') {
    return (
      <g>
        <defs>
          <linearGradient id="shop-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1C2B4A" />
            <stop offset="0.7" stopColor="#C77A4A" />
            <stop offset="1" stopColor="#E9B36A" />
          </linearGradient>
        </defs>
        <rect width="120" height="62" fill="url(#shop-sky)" />
        <circle cx="88" cy="40" r="7" fill="#F6D58A" opacity="0.9" />
        <polygon points="0,62 0,40 18,26 32,38 48,22 66,40 82,30 100,44 120,32 120,62" fill="#3A3346" />
        <polygon points="0,62 0,50 22,40 40,50 60,42 80,52 104,44 120,50 120,62" fill="#2A2535" />
        <rect y="62" width="120" height="28" fill="#8A7A66" />
        {[0, 20, 40, 60, 80, 100].map(x => <line key={x} x1={x} y1="62" x2={x - 6} y2="90" stroke="#6E604F" strokeWidth="0.8" />)}
        <PerspectiveBoard look={look} y={58} h={20} />
      </g>
    );
  }
  // studio and anything new: a clean sweep in the board's own colour
  return (
    <g>
      <defs>
        <radialGradient id="shop-studio" cx="0.5" cy="0.45" r="0.7">
          <stop offset="0" stopColor={look.light} stopOpacity="0.55" />
          <stop offset="1" stopColor={look.dark} stopOpacity="0.9" />
        </radialGradient>
      </defs>
      <rect width="120" height="90" fill={look.frame} />
      <rect width="120" height="90" fill="url(#shop-studio)" />
      <ellipse cx="60" cy="74" rx="40" ry="8" fill="#000" opacity="0.25" />
      <PerspectiveBoard look={look} y={52} h={22} />
    </g>
  );
}

/** A 4×4 corner of the player's board with a king in the middle, animated per effect. */
function EffectLoop({ value, look }: { value: string; look: Look }) {
  const black = ['execution', 'mercy', 'random', 'fxCinematic'].includes(value);
  return (
    <span className={`shop-fx shop-fx--${value}`} style={{ background: look.frame }}>
      <span className="shop-fx-board">
        {Array.from({ length: 16 }, (_, i) => <span key={i} style={{ background: (Math.floor(i / 4) + i) % 2 ? look.dark : look.light }} />)}
      </span>
      {value === 'fxVictory' ? (
        <>
          <span className="shop-fx-piece shop-fx-piece--a"><ChessPiece type="k" color="w" /></span>
          <span className="shop-fx-piece shop-fx-piece--b"><ChessPiece type="q" color="w" /></span>
          <span className="shop-fx-piece shop-fx-piece--c"><ChessPiece type="k" color="b" /></span>
        </>
      ) : value === 'fxCaptures' ? (
        <>
          <span className="shop-fx-piece shop-fx-piece--attacker"><ChessPiece type="n" color="w" /></span>
          <span className="shop-fx-piece shop-fx-piece--victim"><ChessPiece type="b" color="b" /></span>
          {Array.from({ length: 6 }, (_, i) => <span key={i} className={`shop-fx-shard shop-fx-shard--${i}`} />)}
        </>
      ) : (
        <span className="shop-fx-piece shop-fx-piece--king"><ChessPiece type="k" color={black ? 'b' : 'w'} /></span>
      )}
      {value === 'celebrationConfetti' && Array.from({ length: 10 }, (_, i) => <span key={i} className={`shop-fx-confetti shop-fx-confetti--${i}`} />)}
      {(value === 'classic' || value === 'fxCinematic') && <span className="shop-fx-title">Checkmate</span>}
      {value === 'random' && <span className="shop-fx-badge">?</span>}
    </span>
  );
}

/** A small picture of a product, drawn from its real colours and pieces. */
export function Thumb({ p, small }: { p: Product; small?: boolean }) {
  const look = useBoardLook();
  const size = small ? 'w-10 h-10' : 'w-full aspect-[4/3]';
  const frame = `${size} rounded-[4px] overflow-hidden border border-[var(--ac-steel)] shrink-0`;
  if (p.kind === 'board') {
    const b = boardLook(p.value as AppSettings['boardTheme']);
    return (
      <span className={`${frame} grid grid-cols-4`} style={{ background: b.frame, padding: small ? 2 : 6 }} aria-hidden>
        {Array.from({ length: 16 }, (_, i) => <span key={i} style={{ background: (Math.floor(i / 4) + i) % 2 ? b.dark : b.light }} />)}
      </span>
    );
  }
  if (p.kind === 'pieces') {
    return (
      <span className={`${frame} flex items-end justify-center gap-0 bg-[var(--ac-night)]`} aria-hidden>
        <span className={small ? 'w-5 h-5' : 'w-1/3 h-4/5'}><ChessPiece type="k" color="w" theme={p.value as AppSettings['pieceTheme']} /></span>
        <span className={small ? 'w-5 h-5' : 'w-1/3 h-4/5'}><ChessPiece type="q" color="b" theme={p.value as AppSettings['pieceTheme']} /></span>
      </span>
    );
  }
  if (p.kind === 'theme' || p.kind === 'identity' || p.kind === 'room') {
    return (
      <span className={`${frame} block`} aria-hidden>
        <svg viewBox="0 0 120 90" preserveAspectRatio="xMidYMid slice" className="w-full h-full block">
          {p.kind === 'room' ? <RoomScene id={p.value} look={look} /> : <ThemeScreen id={p.value} look={look} />}
        </svg>
      </span>
    );
  }
  if (p.kind === 'checkmate' || p.kind === 'fx') {
    return <span className={`${frame} block relative`} aria-hidden><EffectLoop value={p.value} look={look} /></span>;
  }
  if (p.kind === 'ink') {
    // Ink colours the Academy board's hints: show a hint arrow and marked squares in it.
    const ink = p.value;
    return (
      <span className={`${frame} block`} aria-hidden>
        <svg viewBox="0 0 120 90" preserveAspectRatio="xMidYMid slice" className="w-full h-full block">
          <rect width="120" height="90" fill={look.frame} />
          {Array.from({ length: 24 }, (_, i) => {
            const r = Math.floor(i / 6), c = i % 6;
            return <rect key={i} x={6 + c * 18} y={9 + r * 18} width="18" height="18" fill={(r + c) % 2 ? look.dark : look.light} />;
          })}
          <rect x="24" y="63" width="18" height="18" fill={ink} opacity="0.55" />
          <rect x="78" y="9" width="18" height="18" fill="none" stroke={ink} strokeWidth="2.5" />
          <circle cx="69" cy="54" r="3.5" fill={ink} opacity="0.85" />
          <circle cx="51" cy="36" r="3.5" fill={ink} opacity="0.85" />
          <line x1="33" y1="72" x2="82" y2="23" stroke={ink} strokeWidth="5" strokeLinecap="round" opacity="0.9" />
          <polygon points="87,18 74,22 83,31" fill={ink} />
        </svg>
      </span>
    );
  }
  const Icon = p.kind === 'emblem' ? EMBLEMS[p.value] ?? Crown : null;
  return (
    <span className={`${frame} grid place-items-center bg-[var(--ac-night)] text-[var(--ac-gold)] shop-plate`} aria-hidden>
      {Icon ? <Icon className={small ? 'w-4 h-4' : 'w-10 h-10'} /> : <span className={`academy-display ${small ? 'text-[9px]' : 'text-lg'} px-2 text-center`}>{p.value}</span>}
    </span>
  );
}
