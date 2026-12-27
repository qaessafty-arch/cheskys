/**
 * The board looks and piece sets a player can choose. Settings lists them for choosing, and
 * the Shop lists them as included cosmetics; both read this one list.
 */
import type { BoardThemeId, PieceThemeId } from '../types/chess';

export const BOARD_THEMES: { id: BoardThemeId; name: string; lightBg: string; darkBg: string; desc: string }[] = [
  { id: 'cobalt', name: 'Cobalt', lightBg: '#DCE5EF', darkBg: '#52749A', desc: 'The Cheskys board: cool ivory and steel blue' },
  { id: 'obsidian-blue', name: 'Obsidian Blue', lightBg: '#C8D2DF', darkBg: '#43617F', desc: 'Muted silver and deep steel' },
  { id: 'ivory', name: 'Classic Ivory', lightBg: '#F0E9DA', darkBg: '#B7977A', desc: 'Ivory and warm walnut' },
  { id: 'apple-midnight', name: 'Midnight', lightBg: '#8E97A8', darkBg: '#4E5768', desc: 'Blue-grey night tones' },
  { id: 'titanium', name: 'Titanium', lightBg: '#D9D6D0', darkBg: '#8F8B84', desc: 'Brushed natural titanium' },
  { id: 'natural-wood', name: 'Natural Wood', lightBg: '#EBD3AE', darkBg: '#B5835A', desc: 'Maple and oak' },
  { id: 'silver', name: 'Minimal Silver', lightBg: '#F2F3F5', darkBg: '#B9BFC9', desc: 'Quiet, cool and bright' },
  { id: 'aot', name: '⚔️ Iron Wall', lightBg: '#5d6f54', darkBg: '#1f232b', desc: 'Weathered dark stone & rampart green' },
  { id: 'kurdish', name: '☀️ Kurdish Inlay', lightBg: '#E2C595', darkBg: '#6B4129', desc: 'Maple and walnut with Kurdish knotwork and a gold border' },
  { id: 'peshmerga', name: '☀️ Peshmerga Tactical', lightBg: '#DFD0B0', darkBg: '#435433', desc: 'Sandstone Khaki & Military Olive' },
  { id: 'ukh', name: '🎓 UKH Chancellor', lightBg: '#E8EEF5', darkBg: '#1A3B5C', desc: 'Parchment White & Chancellor Navy' },
  { id: 'emerald', name: 'Emerald Tournament', lightBg: '#eeeed2', darkBg: '#769656', desc: 'Classic FIDE Green' },
  { id: 'wood', name: 'Warm Walnut', lightBg: '#e2c499', darkBg: '#9c6a38', desc: 'Handcrafted Hardwood' },
  { id: 'ocean', name: 'Ocean Breeze', lightBg: '#dee3e6', darkBg: '#678292', desc: 'Maritime Slate' },
  { id: 'midnight', name: 'Midnight Slate', lightBg: '#334155', darkBg: '#0f172a', desc: 'Deep Obsidian' },
  { id: 'marble', name: 'Royal Marble', lightBg: '#e8ebf0', darkBg: '#8ca2b0', desc: 'Polished Alabaster' },
  { id: 'brutalist', name: '🧱 Brutalist Block', lightBg: '#FFF1C1', darkBg: '#5B8CFF', desc: 'Flat cream and electric blue with black ink' },
  { id: 'custom', name: 'Theme Matched', lightBg: 'var(--board-light)', darkBg: 'var(--board-dark)', desc: 'Matches your app colors' }
];

export const PIECE_THEMES: { id: PieceThemeId; name: string; tag: string; desc: string; icon: string }[] = [
  {
    id: 'kurdish',
    name: '☀️ Kurdish Figures',
    tag: 'KURDISTAN',
    desc: 'Carved figures: a turbaned king with sceptre, a queen in a coin headdress, a scholar, a horse rider, a stone tower and a spearman',
    icon: '☀️'
  },
  {
    id: 'pixel',
    name: '▦ Pixel Art',
    tag: 'RETRO',
    desc: 'Twelve-pixel pieces with hard edges: cream with an ink outline against navy with a gold one',
    icon: '▦'
  },
  {
    id: 'obsidian',
    name: '♞ Obsidian Blue',
    tag: 'CHESKYS',
    desc: 'The Cheskys set: chrome silver against polished obsidian, edged in ice blue',
    icon: '♞'
  },
  { 
    id: 'aot', 
    name: '⚔️ Iron Wall (Guards vs Giants)', 
    tag: 'DARK FANTASY',
    desc: 'White wall guards with blades, banners and scarves vs black stone giants',
    icon: '⚔️'
  },
  { 
    id: 'peshmerga', 
    name: '☀️ Peshmerga Royal (Kurdish)', 
    tag: 'SIGNATURE',
    desc: 'Custom vector silhouettes with Kurdish 21-ray sun, Khanjar crests, and gold/crimson trim',
    icon: '☀️'
  },
  { 
    id: 'ukh', 
    name: '🎓 UKH Chancellor Set', 
    tag: 'ACADEMIC',
    desc: 'University of Kurdistan Hewlêr chancellor regalia, academic gold torches & navy silhouettes',
    icon: '🎓'
  },
  { 
    id: 'crystal_neon', 
    name: '💎 Crystal Glass & Neon', 
    tag: 'GLOW',
    desc: 'See-through glowing neon pieces',
    icon: '💎'
  },
  { 
    id: 'fide_3d', 
    name: '👑 Classic FIDE Staunton 3D', 
    tag: 'OFFICIAL',
    desc: 'Official tournament 3D shaded piece set modeled after World Chess Championship pieces',
    icon: '👑'
  },
  { 
    id: 'classic', 
    name: 'Classic Staunton (Flat)', 
    tag: 'STANDARD',
    desc: 'Simple, clean tournament pieces',
    icon: '♟️'
  },
  { 
    id: 'vintage', 
    name: 'Vintage Carved Wood', 
    tag: 'WARM',
    desc: 'Antiqued amber and sepia tournament wooden finish',
    icon: '🪵'
  },
  { 
    id: 'neo', 
    name: 'Neo Azure Modern', 
    tag: 'CLEAN',
    desc: 'High-contrast modern pieces',
    icon: '⚡'
  }
];
