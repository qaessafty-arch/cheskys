import { UITheme } from '../types/theme';
import { CustomBackgroundConfig } from '../types/chess';
import { applyTokens, deriveTokens } from './themeTokens';
import { ensureContrast, mix, parseColor, readableOn, toHex } from './colorMath';
import { applyIdentityLayer } from '../themes/engine';
import { applyCharacter } from '../themes/character';
import { IDENTITIES } from '../themes/registry';

export const PRESET_THEMES: UITheme[] = [
  {
    id: 'obsidian-blue',
    name: 'Obsidian Blue',
    description: 'The Cheskys identity: deep obsidian, one clear blue and quiet silver text.',
    category: 'dark',
    colors: {
      // Blue Obsidian palette. Fills use #2878DB; blue text uses the light step, nudged from
      // #49A5FF to #4EA8FF and secondary text from #A4B1C4 to #C0C9D6 so both read 4.5:1 on
      // every surface, hover fills included (WCAG AA)
      primary: '#4EA8FF',
      primaryHover: '#74BAFF',
      secondary: '#4EA8FF',
      accentGlow: 'rgba(40, 120, 219, 0.32)',
      appBg: '#080D17',
      mesh1: 'rgba(40, 120, 219, 0.10)',
      mesh2: 'rgba(73, 165, 255, 0.05)',
      mesh3: 'rgba(25, 59, 101, 0.10)',
      cardBg: '#121D2E',
      cardBorder: 'rgba(164, 177, 196, 0.12)',
      cardHoverBg: '#192943',
      cardHoverBorder: 'rgba(164, 177, 196, 0.24)',
      panelBg: '#0D1422',
      textMain: '#E9EFF8',
      textMuted: '#C0C9D6',
      boardLight: '#C8D2DF', // Muted silver (less glare on obsidian)
      boardDark: '#43617F', // Deep steel
      boardBorder: '#26354A' // Dark Steel
    },
    // Purple and indigo utilities become the brand blues; functional colours from the brand system
    categoryColors: {
      purple: ['#49A5FF', '#193B65'],
      indigo: ['#49A5FF', '#2878DB'],
      cyan: ['#49A5FF', '#193B65'],
      green: ['#38C98C', '#1A8A5A'],
      orange: ['#F2B84B', '#B7791F'],
      red: ['#EB626E', '#C0392B'],
    }
  },
  {
    id: 'night-summit',
    name: 'Night Summit',
    description: 'Deep navy, a bright summit blue and crisp white type.',
    category: 'dark',
    colors: {
      // Taken from the Cheskys home reference: navy surfaces, one clear blue, white headings.
      // The blue and the secondary text are the lightest steps that read 4.5:1 on every surface.
      // UI only: the board keeps the Obsidian Blue squares and the background is the player's own.
      primary: '#60A6FF',
      primaryHover: '#86BDFF',
      secondary: '#60A6FF',
      accentGlow: 'rgba(45, 116, 218, 0.34)',
      appBg: '#0A1120',
      mesh1: 'rgba(45, 116, 218, 0.10)',
      mesh2: 'rgba(76, 154, 255, 0.05)',
      mesh3: 'rgba(20, 44, 84, 0.12)',
      cardBg: '#111B2D',
      cardBorder: 'rgba(148, 163, 184, 0.14)',
      cardHoverBg: '#17253B',
      cardHoverBorder: 'rgba(148, 163, 184, 0.26)',
      panelBg: '#0D1526',
      textMain: '#F3F6FB',
      textMuted: '#C0CAD7',
      boardLight: '#C8D2DF',
      boardDark: '#43617F',
      boardBorder: '#26354A'
    },
    categoryColors: {
      purple: ['#4C9AFF', '#1B3F73'],
      indigo: ['#4C9AFF', '#2D74DA'],
      cyan: ['#4C9AFF', '#1B3F73'],
      green: ['#3CCB8A', '#1A8A5A'],
      orange: ['#F5A524', '#B7791F'],
      red: ['#F0616D', '#C0392B'],
    }
  },
  {
    id: 'obsidian-cobalt',
    name: 'Obsidian Cobalt',
    description: 'Deep navy surfaces with one cobalt blue for the action that matters, and gold kept for learning. The Cheskys default.',
    category: 'dark',
    colors: {
      // docs/redesign/OBSIDIAN-COBALT.md. The brief's #2878DB is one step darker here (#2775D7) so the
      // white label on a button reads 4.5:1.
      primary: '#2775D7',
      primaryHover: '#1766C9',
      secondary: '#77AFFF',
      accentGlow: 'rgba(0, 0, 0, 0)',
      appBg: '#080D17',
      mesh1: 'rgba(0, 0, 0, 0)',
      mesh2: 'rgba(0, 0, 0, 0)',
      mesh3: 'rgba(0, 0, 0, 0)',
      cardBg: '#0D1625',
      cardBorder: '#23334A',
      cardHoverBg: '#111C2E',
      cardHoverBorder: '#2E4260',
      panelBg: '#0D1625',
      textMain: '#EAF2FF',
      textMuted: '#A5B5CB',
      boardLight: '#DCE5EF',
      boardDark: '#52749A',
      boardBorder: '#23334A'
    },
    exact: {
      surface2: '#111C2E', elevated: '#17263B', raised: '#1D2D45', mid: '#2A3D59',
      accent: '#2775D7', accentHover: '#1766C9', accentText: '#77AFFF', textFaint: '#8696AD',
      vars: {
        '--ds-bg-deep': '#050A12',
        '--ds-border': '#1B2940',
        '--ds-border-strong': '#23334A',
        '--ds-gold': '#D6AF61',
        '--ds-on-gold': '#14100A',
        '--ds-board-last': 'rgba(40, 120, 219, 0.42)',
        '--ds-board-selected': 'rgba(40, 120, 219, 0.62)',
        '--ds-board-legal': 'rgba(12, 34, 66, 0.42)',
        '--ds-board-check': '#F06470',
      },
    },
    categoryColors: {
      purple: ['#77AFFF', '#1766C9'],
      indigo: ['#77AFFF', '#1766C9'],
      cyan: ['#77AFFF', '#1766C9'],
      mint: ['#3CCF91', '#1a8a43'],
      green: ['#3CCF91', '#1a8a43'],
      orange: ['#F2B84B', '#8F6A1F'],
      yellow: ['#F2B84B', '#8F6A1F'],
      red: ['#F06470', '#C23340'],
      pink: ['#F06470', '#C23340'],
    }
  },
  {
    id: 'midnight-industrial',
    name: 'Midnight Industrial',
    description: 'Midnight slate and steel blue with Kurdish editorial accents: antique gold, turquoise, burgundy. Solid surfaces, no glow.',
    category: 'dark',
    colors: {
      // Midnight Industrial × Kurdish Editorial: #111820 night, #202B36 slate, #344B60 steel,
      // #426B91 blue, #D8D9D5 mist, #F1F0EB paper. Flat surfaces: no meshes, no glow.
      // The accent is the steel blue lifted to the first step that reads 4.5:1 as text on the night
      // and slate surfaces; the second accent is the antique gold lifted the same way. #426B91
      // itself is the board's dark square and the hover edge.
      primary: '#9BB7D1',
      primaryHover: '#B0C6DB',
      secondary: '#CFAF6F',
      accentGlow: 'rgba(0, 0, 0, 0)',
      appBg: '#111820',
      mesh1: 'rgba(0, 0, 0, 0)',
      mesh2: 'rgba(0, 0, 0, 0)',
      mesh3: 'rgba(0, 0, 0, 0)',
      cardBg: '#202B36',
      cardBorder: 'rgba(52, 75, 96, 0.9)',
      cardHoverBg: '#263341',
      cardHoverBorder: 'rgba(66, 107, 145, 0.9)',
      panelBg: '#18212B',
      textMain: '#F1F0EB',
      textMuted: '#D8D9D5',
      boardLight: '#D8D9D5',
      boardDark: '#426B91',
      boardBorder: '#344B60'
    },
    categoryColors: {
      purple: ['#6F95BA', '#344B60'],
      indigo: ['#6F95BA', '#426B91'],
      cyan: ['#3FA7A3', '#2A6F6C'],
      green: ['#3FA7A3', '#2A6F6C'],
      orange: ['#C9A45C', '#8F7238'],
      red: ['#C98B8B', '#8E2F3C'],
    }
  },
  {
    id: 'falcon',
    name: 'Falcon',
    description: 'The art of precision: monochrome falcon photography on deep obsidian, graphite surfaces and one restrained electric blue.',
    category: 'dark',
    colors: {
      // Obsidian #05080D, graphite surfaces, natural white type. The blue is the Obsidian Blue text
      // step that reads 4.5:1 on every surface; it stays an accent (links, focus, active states).
      // Board squares are the Obsidian Blue ones: the identity never restyles the playing surface.
      primary: '#4EA8FF',
      primaryHover: '#74BAFF',
      secondary: '#C9D2DD',
      accentGlow: 'rgba(0, 0, 0, 0)',
      appBg: '#05080D',
      mesh1: 'rgba(0, 0, 0, 0)',
      mesh2: 'rgba(0, 0, 0, 0)',
      mesh3: 'rgba(0, 0, 0, 0)',
      cardBg: '#10151C',
      cardBorder: 'rgba(201, 210, 221, 0.12)',
      cardHoverBg: '#161D26',
      cardHoverBorder: 'rgba(78, 168, 255, 0.45)',
      panelBg: '#0A0E14',
      textMain: '#EEF2F6',
      textMuted: '#BCC5D0',
      boardLight: '#C8D2DF',
      boardDark: '#43617F',
      boardBorder: '#26354A'
    },
    categoryColors: {
      purple: ['#4EA8FF', '#1A3A61'],
      indigo: ['#4EA8FF', '#2878DB'],
      cyan: ['#4EA8FF', '#1A3A61'],
      green: ['#38C98C', '#1A8A5A'],
      orange: ['#F2B84B', '#B7791F'],
      red: ['#EB626E', '#C0392B'],
    }
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Quiet near-black surfaces, one blue accent and the board as the focus. Apple-inspired.',
    category: 'dark',
    colors: {
      primary: '#3D9EFF',
      primaryHover: '#409CFF',
      secondary: '#3D9EFF',
      accentGlow: 'rgba(0, 0, 0, 0)',
      appBg: '#08090B',
      mesh1: 'rgba(0, 0, 0, 0)',
      mesh2: 'rgba(0, 0, 0, 0)',
      mesh3: 'rgba(0, 0, 0, 0)',
      cardBg: '#111317',
      cardBorder: 'rgba(255, 255, 255, 0.08)',
      cardHoverBg: '#191C21',
      cardHoverBorder: 'rgba(255, 255, 255, 0.14)',
      panelBg: '#111317',
      textMain: '#F5F5F7',
      textMuted: '#BEBEC5',
      boardLight: '#EDE6D6',
      boardDark: '#8B7B65',
      boardBorder: '#22262C'
    }
  },
  {
    id: 'daylight',
    name: 'Daylight',
    description: 'The light counterpart of Midnight: soft grey page, white cards, blue accent. Apple-inspired.',
    category: 'luxury',
    colors: {
      primary: '#005FC7',
      primaryHover: '#0066D6',
      secondary: '#005FC7',
      accentGlow: 'rgba(0, 0, 0, 0)',
      appBg: '#F5F5F7',
      mesh1: 'rgba(0, 0, 0, 0)',
      mesh2: 'rgba(0, 0, 0, 0)',
      mesh3: 'rgba(0, 0, 0, 0)',
      cardBg: '#FFFFFF',
      cardBorder: 'rgba(0, 0, 0, 0.08)',
      cardHoverBg: '#EBEBF0',
      cardHoverBorder: 'rgba(0, 0, 0, 0.14)',
      panelBg: '#FFFFFF',
      textMain: '#1D1D1F',
      textMuted: '#515154',
      boardLight: '#EDE6D6',
      boardDark: '#8B7B65',
      boardBorder: '#D1D1D6'
    },
    // The light mode of the Cheskys identity: purple and indigo utilities become blue here too
    categoryColors: {
      purple: ['#72D5FF', '#0A6C9C'],
      indigo: ['#4A9FFF', '#0060DF'],
    }
  },
  {
    id: 'brutalist',
    name: '🧱 Brutalist',
    description: 'Light neo-brutalism: cream page, black ink, thick outlines, hard offset shadows and flat colour. No gradients, blur or glow',
    category: 'vibrant',
    outlined: true,
    colors: {
      primary: '#775B00',
      primaryHover: '#FFC21A',
      secondary: '#1547FF',
      accentGlow: 'rgba(11, 11, 11, 0)',
      appBg: '#FFF3DC',
      mesh1: 'rgba(0, 0, 0, 0)',
      mesh2: 'rgba(0, 0, 0, 0)',
      mesh3: 'rgba(0, 0, 0, 0)',
      cardBg: '#FFFFFF',
      cardBorder: '#0B0B0B',
      cardHoverBg: '#FFF0B8',
      cardHoverBorder: '#0B0B0B',
      panelBg: '#FFFFFF',
      textMain: '#0B0B0B',
      textMuted: '#4A4A4A',
      boardLight: '#FFF1C1',
      boardDark: '#5B8CFF',
      boardBorder: '#0B0B0B'
    }
  },
  {
    id: 'bluesky',
    name: '☀️ BlueSky',
    description: 'Clear azure horizons with bright clouds and solar brilliance',
    category: 'nature',
    colors: {
      primary: '#065288', // deep azure: cyan cannot be read on a sky-blue page
      primaryHover: '#054A7C',
      secondary: '#823A07', // the sun
      accentGlow: 'rgba(0, 191, 255, 0.40)',
      appBg: '#87CEEB',
      mesh1: 'rgba(255, 255, 255, 0.50)',
      mesh2: 'rgba(135, 206, 235, 0.40)',
      mesh3: 'rgba(0, 191, 255, 0.30)',
      cardBg: 'rgba(255, 255, 255, 0.40)',
      cardBorder: 'rgba(255, 255, 255, 0.60)',
      cardHoverBg: 'rgba(255, 255, 255, 0.60)',
      cardHoverBorder: 'rgba(0, 191, 255, 0.80)',
      panelBg: 'rgba(255, 255, 255, 0.70)',
      textMain: '#003366',
      textMuted: '#1B4367',
      boardLight: '#FFFFFF',
      boardDark: '#00BFFF',
      boardBorder: '#007ACC'
    }
  },
  {
    id: 'high-contrast-dark',
    name: '⚡ High Contrast Dark (WCAG AAA)',
    description: 'Ultra-accessible high-contrast palette: deep void obsidian (#080C14), crisp slate panels (#161B22), pure white text (#FFFFFF), and sky cyan accents (#38BDF8)',
    category: 'dark',
    colors: {
      primary: '#38BDF8', // Sky Cyan Accent (AAA contrast)
      primaryHover: '#0EA5E9',
      secondary: '#FCD34D', // High Contrast Gold
      accentGlow: 'rgba(56, 189, 248, 0.40)',
      appBg: '#080C14', // Deep Void Obsidian
      mesh1: 'rgba(56, 189, 248, 0.12)',
      mesh2: 'rgba(252, 211, 77, 0.10)',
      mesh3: 'rgba(14, 165, 233, 0.08)',
      cardBg: 'rgba(22, 27, 34, 0.92)',
      cardBorder: '#4B5563', // Solid high-contrast border
      cardHoverBg: 'rgba(31, 36, 44, 0.95)',
      cardHoverBorder: '#38BDF8',
      panelBg: 'rgba(22, 27, 34, 0.98)',
      textMain: '#FFFFFF', // 100% white, 18:1 contrast
      textMuted: '#CBD5E1', // Slate 300, 12:1 contrast
      boardLight: '#F1F5F9', // Crisp Off-White
      boardDark: '#1E293B',  // Slate 800 (11:1 square contrast)
      boardBorder: '#0284C7'
    }
  },
  {
    id: 'one-piece',
    name: '🏴‍☠️ Corsair Seas',
    description: 'Sun-warmed deck wood (#d4a359), deep ocean navy (#0b1d3a) and sea-glass teal (#5CC8C0)',
    category: 'vibrant',
    colors: {
      primary: '#d4a359', // Deck wood (the accent; navy is the page, so it cannot be)
      primaryHover: '#e2b877',
      secondary: '#5CC8C0', // Sea-glass teal
      accentGlow: 'rgba(92, 200, 192, 0.35)', // Sea-glass glow
      appBg: '#050c18', // Deepest Navy
      mesh1: 'rgba(92, 200, 192, 0.18)', // Sea ambient
      mesh2: 'rgba(239, 68, 68, 0.18)', // Flame ambient
      mesh3: 'rgba(212, 163, 89, 0.15)', // Wood ambient
      cardBg: 'rgba(212, 163, 89, 0.05)',
      cardBorder: 'rgba(212, 163, 89, 0.28)',
      cardHoverBg: 'rgba(212, 163, 89, 0.12)',
      cardHoverBorder: 'rgba(212, 163, 89, 0.55)',
      panelBg: 'rgba(5, 12, 24, 0.92)',
      textMain: '#FDFCF7',
      textMuted: '#DAC4A0',
      boardLight: '#d4a359',
      boardDark: '#0b1d3a',
      boardBorder: '#9C7A45'
    }
  },
  {
    id: 'aot',
    name: '⚔️ Iron Wall',
    description: 'Rampart green (#5d6f54), weathered dark stone (#1f232b), emerald glow (#22c55e) and ember crimson (#ef4444)',
    category: 'vibrant',
    colors: {
      primary: '#92A589', // Rampart green
      primaryHover: '#4b5b44',
      secondary: '#F47C7C', // Ember crimson
      accentGlow: 'rgba(34, 197, 94, 0.40)', // Emerald glow
      appBg: '#0d0f14', // Rampart night
      mesh1: 'rgba(93, 111, 84, 0.32)', // Rampart ambient
      mesh2: 'rgba(239, 68, 68, 0.22)', // Ember ambient
      mesh3: 'rgba(34, 197, 94, 0.18)', // Emerald ambient
      cardBg: 'rgba(93, 111, 84, 0.08)',
      cardBorder: 'rgba(74, 222, 128, 0.28)',
      cardHoverBg: 'rgba(93, 111, 84, 0.18)',
      cardHoverBorder: 'rgba(74, 222, 128, 0.55)',
      panelBg: 'rgba(15, 18, 24, 0.92)',
      textMain: '#F8FAFC',
      textMuted: '#C1C5C9',
      boardLight: '#5d6f54', // Rampart green
      boardDark: '#1f232b',  // Weathered Dark Stone
      boardBorder: '#3f4a38' // Wall Iron Rim
    }
  },
  {
    id: 'peshmerga',
    name: '☀️ Peshmerga Royal (Kurdish)',
    description: 'Authentic Kurdish military attire with Tactical Olive (#435433), Sandstone Khaki (#DFD0B0), Jamadani Crimson (#8C2425), and 21-ray Sun Gold (#F5C453)',
    category: 'luxury',
    colors: {
      primary: '#83A45E', // Tactical Olive Green
      primaryHover: '#435433',
      secondary: '#F5C453', // Kurdish Sun Gold
      accentGlow: 'rgba(245, 196, 83, 0.40)',
      appBg: '#05070a', // Pure Obsidian
      mesh1: 'rgba(74, 18, 18, 0.35)', // Subdued Deep Red
      mesh2: 'rgba(35, 45, 27, 0.28)', // Subdued Tactical Green
      mesh3: 'rgba(74, 59, 25, 0.20)', // Subdued Gold
      cardBg: 'rgba(223, 208, 176, 0.05)',
      cardBorder: 'rgba(245, 196, 83, 0.24)',
      cardHoverBg: 'rgba(82, 103, 58, 0.14)',
      cardHoverBorder: 'rgba(245, 196, 83, 0.48)',
      panelBg: 'rgba(11, 15, 25, 0.85)',
      textMain: '#FDFCF7',
      textMuted: '#C6C0B2',
      boardLight: '#DFD0B0', // Sandstone Khaki
      boardDark: '#435433',  // Tactical Olive Green
      boardBorder: '#8C2425' // Jamadani Crimson Red
    }
  },
  {
    id: 'ukh',
    name: '🎓 UKH Chancellor (University of Kurdistan Hewlêr)',
    description: 'Prestigious UKH academic identity: Chancellor Navy Blue (#1A3B5C), Academic Gold (#E5A93B), and Parchment White (#E8EEF5)',
    category: 'luxury',
    colors: {
      primary: '#E5A93B', // UKH Academic Gold (the accent; navy is the page, so it cannot be)
      primaryHover: '#F0BC5A',
      secondary: '#7FB2E5', // light UKH navy
      accentGlow: 'rgba(229, 169, 59, 0.38)',
      appBg: '#0B1726', // UKH Deep Night Navy
      mesh1: 'rgba(26, 59, 92, 0.35)', // Navy ambient
      mesh2: 'rgba(229, 169, 59, 0.25)', // Gold ambient
      mesh3: 'rgba(14, 33, 54, 0.30)',
      cardBg: 'rgba(232, 238, 245, 0.06)',
      cardBorder: 'rgba(229, 169, 59, 0.30)',
      cardHoverBg: 'rgba(26, 59, 92, 0.20)',
      cardHoverBorder: 'rgba(229, 169, 59, 0.55)',
      panelBg: 'rgba(11, 23, 38, 0.90)',
      textMain: '#F8FAFC',
      textMuted: '#CED3D9',
      boardLight: '#E8EEF5', // UKH Parchment White
      boardDark: '#1A3B5C',  // UKH Navy Blue
      boardBorder: '#D4AF37' // UKH Gold Border
    }
  },
  {
    id: 'midnight-cyber',
    name: 'Midnight Cyber',
    description: 'Electric azure & cyan accents over a deep obsidian frosted canvas',
    category: 'vibrant',
    colors: {
      primary: '#71A4F8',
      primaryHover: '#2563eb',
      secondary: '#5EE0D0',
      accentGlow: 'rgba(59, 130, 246, 0.35)',
      appBg: '#0a0a0c',
      mesh1: 'rgba(59, 130, 246, 0.22)',
      mesh2: 'rgba(45, 212, 191, 0.16)',
      mesh3: 'rgba(14, 165, 233, 0.12)',
      cardBg: 'rgba(255, 255, 255, 0.06)',
      cardBorder: 'rgba(255, 255, 255, 0.12)',
      cardHoverBg: 'rgba(255, 255, 255, 0.10)',
      cardHoverBorder: 'rgba(96, 165, 250, 0.35)',
      panelBg: 'rgba(15, 18, 28, 0.75)',
      textMain: '#f8fafc',
      textMuted: '#C7C7C7',
      boardLight: '#eeeed2',
      boardDark: '#769656',
      boardBorder: '#4a6333'
    }
  },
  {
    id: 'emerald-grandmaster',
    name: 'Emerald Grandmaster',
    description: 'Classic tournament jade & luminous lime with deep forest dark glass',
    category: 'nature',
    colors: {
      primary: '#10b981',
      primaryHover: '#059669',
      secondary: '#84cc16',
      accentGlow: 'rgba(16, 185, 129, 0.35)',
      appBg: '#06140e',
      mesh1: 'rgba(16, 185, 129, 0.22)',
      mesh2: 'rgba(132, 204, 22, 0.18)',
      mesh3: 'rgba(20, 184, 166, 0.14)',
      cardBg: 'rgba(16, 185, 129, 0.05)',
      cardBorder: 'rgba(52, 211, 153, 0.16)',
      cardHoverBg: 'rgba(16, 185, 129, 0.10)',
      cardHoverBorder: 'rgba(52, 211, 153, 0.38)',
      panelBg: 'rgba(10, 26, 18, 0.8)',
      textMain: '#ecfdf5',
      textMuted: '#B4CABF',
      boardLight: '#eeeed2',
      boardDark: '#769656',
      boardBorder: '#365314'
    }
  },
  {
    id: 'obsidian-amber',
    name: 'Obsidian & Gold',
    description: 'Opulent warm gold & radiant amber over a luxury charcoal velvet backdrop',
    category: 'luxury',
    colors: {
      primary: '#f59e0b',
      primaryHover: '#d97706',
      secondary: '#fbbf24',
      accentGlow: 'rgba(245, 158, 11, 0.35)',
      appBg: '#09090b', // Deep Obsidian
      mesh1: 'rgba(31, 18, 6, 0.20)', // Subtle Amber Glow
      mesh2: 'rgba(15, 23, 42, 0.16)', // Slate Depth
      mesh3: 'rgba(2, 6, 23, 0.12)', // Deepest Black
      cardBg: 'rgba(255, 245, 230, 0.05)',
      cardBorder: 'rgba(245, 158, 11, 0.18)',
      cardHoverBg: 'rgba(245, 158, 11, 0.09)',
      cardHoverBorder: 'rgba(251, 191, 36, 0.40)',
      panelBg: 'rgba(9, 9, 11, 0.9)',
      textMain: '#fffbeb',
      textMuted: '#C8C3B0',
      boardLight: '#fef3c7',
      boardDark: '#b45309',
      boardBorder: '#78350f'
    }
  },
  {
    id: 'royal-amethyst',
    name: 'Royal Garnet',
    description: 'Deep garnet red, old gold and warm candle-lit dark glass',
    category: 'vibrant',
    colors: {
      primary: '#E8B65C',
      primaryHover: '#F2C877',
      secondary: '#F08A8A',
      accentGlow: 'rgba(232, 182, 92, 0.32)',
      appBg: '#120a0b',
      mesh1: 'rgba(155, 35, 53, 0.22)',
      mesh2: 'rgba(232, 182, 92, 0.12)',
      mesh3: 'rgba(110, 22, 34, 0.18)',
      cardBg: 'rgba(155, 35, 53, 0.07)',
      cardBorder: 'rgba(232, 182, 92, 0.18)',
      cardHoverBg: 'rgba(155, 35, 53, 0.13)',
      cardHoverBorder: 'rgba(232, 182, 92, 0.4)',
      panelBg: 'rgba(28, 14, 16, 0.82)',
      textMain: '#fdf6ee',
      textMuted: '#D3C6BE',
      boardLight: '#F1E4CF',
      boardDark: '#8C2F39',
      boardBorder: '#5A1E24'
    }
  },
  {
    id: 'sunset-crimson',
    name: 'Sunset Crimson',
    description: 'Vibrant sunset coral, ruby glow, and blazing tangerine gradients',
    category: 'vibrant',
    colors: {
      primary: '#F7798F',
      primaryHover: '#e11d48',
      secondary: '#FA7F2A',
      accentGlow: 'rgba(244, 63, 94, 0.35)',
      appBg: '#150a0f',
      mesh1: 'rgba(244, 63, 94, 0.22)',
      mesh2: 'rgba(249, 115, 22, 0.18)',
      mesh3: 'rgba(225, 29, 72, 0.15)',
      cardBg: 'rgba(255, 255, 255, 0.05)',
      cardBorder: 'rgba(244, 63, 94, 0.18)',
      cardHoverBg: 'rgba(244, 63, 94, 0.10)',
      cardHoverBorder: 'rgba(244, 63, 94, 0.40)',
      panelBg: 'rgba(28, 12, 18, 0.82)',
      textMain: '#fff1f2',
      textMuted: '#D0C4C6',
      boardLight: '#ffe4e6',
      boardDark: '#be123c',
      boardBorder: '#881337'
    }
  },
  {
    id: 'arctic-glacier',
    name: 'Arctic Glacier',
    description: 'Crisp electric cyan, glacial ice blues, and polar navy glass',
    category: 'nature',
    colors: {
      primary: '#06b6d4',
      primaryHover: '#0891b2',
      secondary: '#38bdf8',
      accentGlow: 'rgba(6, 182, 212, 0.35)',
      appBg: '#07121b',
      mesh1: 'rgba(6, 182, 212, 0.22)',
      mesh2: 'rgba(56, 189, 248, 0.18)',
      mesh3: 'rgba(14, 165, 233, 0.14)',
      cardBg: 'rgba(6, 182, 212, 0.05)',
      cardBorder: 'rgba(103, 232, 249, 0.16)',
      cardHoverBg: 'rgba(6, 182, 212, 0.10)',
      cardHoverBorder: 'rgba(56, 189, 248, 0.38)',
      panelBg: 'rgba(10, 24, 38, 0.8)',
      textMain: '#ecfeff',
      textMuted: '#B4CACE',
      boardLight: '#e0f2fe',
      boardDark: '#0369a1',
      boardBorder: '#075985'
    }
  },
  {
    id: 'cyberpunk-matrix',
    name: 'Cyberpunk Neon',
    description: 'High-contrast neon green, electric cyber yellow, and matrix dark space',
    category: 'vibrant',
    colors: {
      primary: '#22c55e',
      primaryHover: '#16a34a',
      secondary: '#eab308',
      accentGlow: 'rgba(34, 197, 94, 0.40)',
      appBg: '#050a07',
      mesh1: 'rgba(34, 197, 94, 0.25)',
      mesh2: 'rgba(234, 179, 8, 0.18)',
      mesh3: 'rgba(6, 182, 212, 0.14)',
      cardBg: 'rgba(34, 197, 94, 0.05)',
      cardBorder: 'rgba(34, 197, 94, 0.22)',
      cardHoverBg: 'rgba(34, 197, 94, 0.12)',
      cardHoverBorder: 'rgba(234, 179, 8, 0.45)',
      panelBg: 'rgba(8, 18, 12, 0.85)',
      textMain: '#f0fdf4',
      textMuted: '#B7C7BC',
      boardLight: '#dcfce7',
      boardDark: '#15803d',
      boardBorder: '#14532d'
    }
  },
  {
    id: 'monochrome-slate',
    name: 'Monochrome Slate',
    description: 'Minimalist frosted graphite, cool ice silver, and pure dark matte elegance',
    category: 'dark',
    colors: {
      primary: '#e2e8f0',
      primaryHover: '#cbd5e1',
      secondary: '#94a3b8',
      accentGlow: 'rgba(226, 232, 240, 0.25)',
      appBg: '#09090b',
      mesh1: 'rgba(255, 255, 255, 0.08)',
      mesh2: 'rgba(148, 163, 184, 0.10)',
      mesh3: 'rgba(71, 85, 105, 0.12)',
      cardBg: 'rgba(255, 255, 255, 0.04)',
      cardBorder: 'rgba(255, 255, 255, 0.14)',
      cardHoverBg: 'rgba(255, 255, 255, 0.08)',
      cardHoverBorder: 'rgba(255, 255, 255, 0.3)',
      panelBg: 'rgba(18, 18, 22, 0.85)',
      textMain: '#f8fafc',
      textMuted: '#C1C1C1',
      boardLight: '#e2e8f0',
      boardDark: '#475569',
      boardBorder: '#1e293b'
    }
  },
  {
    id: 'midnight-indigo',
    name: '🌌 Midnight Neon',
    description: 'Deep obsidian with glowing sky-blue and neon green accents',
    category: 'dark',
    colors: {
      primary: '#6CC6FF',
      primaryHover: '#93D5FF',
      secondary: '#00E676',
      accentGlow: 'rgba(56, 189, 248, 0.38)',
      appBg: '#070c14',
      mesh1: 'rgba(56, 189, 248, 0.20)',
      mesh2: 'rgba(0, 230, 118, 0.18)',
      mesh3: 'rgba(78, 205, 196, 0.16)',
      cardBg: 'rgba(255, 255, 255, 0.05)',
      cardBorder: 'rgba(56, 189, 248, 0.22)',
      cardHoverBg: 'rgba(56, 189, 248, 0.10)',
      cardHoverBorder: 'rgba(56, 189, 248, 0.50)',
      panelBg: 'rgba(8, 14, 24, 0.88)',
      textMain: '#f8fafc',
      textMuted: '#C6C7CA',
      boardLight: '#d1d5db',
      boardDark: '#1f2937',
      boardBorder: '#2B6CB0'
    }
  },
  {
    id: 'aurora',
    name: '✨ Aurora Borealis',
    description: 'Ethereal northern lights with emerald ribbons, neon cyan waves, and deep astral glass',
    category: 'nature',
    colors: {
      primary: '#4ECDC4',
      primaryHover: '#3bb7ae',
      secondary: '#A3E36B',
      accentGlow: 'rgba(78, 205, 196, 0.45)',
      appBg: '#041118',
      mesh1: 'rgba(78, 205, 196, 0.28)',
      mesh2: 'rgba(163, 227, 107, 0.16)',
      mesh3: 'rgba(16, 185, 129, 0.20)',
      cardBg: 'rgba(78, 205, 196, 0.06)',
      cardBorder: 'rgba(78, 205, 196, 0.24)',
      cardHoverBg: 'rgba(78, 205, 196, 0.14)',
      cardHoverBorder: 'rgba(78, 205, 196, 0.55)',
      panelBg: 'rgba(5, 20, 28, 0.88)',
      textMain: '#f0fdfa',
      textMuted: '#B3CECB',
      boardLight: '#ccfbf1',
      boardDark: '#0f766e',
      boardBorder: '#14b8a6'
    }
  },
  {
    id: 'sunset',
    name: '🌅 Sunset Horizon',
    description: 'Warm dusk gradient with radiant coral, blazing ruby, and twilight gold highlights',
    category: 'vibrant',
    colors: {
      primary: '#FF7070',
      primaryHover: '#fa5252',
      secondary: '#FFD93D',
      accentGlow: 'rgba(255, 107, 107, 0.45)',
      appBg: '#180a0f',
      mesh1: 'rgba(255, 107, 107, 0.28)',
      mesh2: 'rgba(255, 217, 61, 0.22)',
      mesh3: 'rgba(244, 63, 94, 0.20)',
      cardBg: 'rgba(255, 107, 107, 0.06)',
      cardBorder: 'rgba(255, 107, 107, 0.25)',
      cardHoverBg: 'rgba(255, 107, 107, 0.14)',
      cardHoverBorder: 'rgba(255, 107, 107, 0.55)',
      panelBg: 'rgba(28, 10, 18, 0.88)',
      textMain: '#fff5f5',
      textMuted: '#D1BEBF',
      boardLight: '#fed7aa',
      boardDark: '#c2410c',
      boardBorder: '#ea580c'
    }
  },
  {
    id: 'ocean',
    name: '🌊 Ocean Abyss',
    description: 'Deep oceanic trench blues with bioluminescent turquoise and marine sapphire glass',
    category: 'nature',
    colors: {
      primary: '#05A8FC',
      primaryHover: '#0369a1',
      secondary: '#38bdf8',
      accentGlow: 'rgba(2, 132, 199, 0.45)',
      appBg: '#030d1a',
      mesh1: 'rgba(2, 132, 199, 0.26)',
      mesh2: 'rgba(56, 189, 248, 0.20)',
      mesh3: 'rgba(14, 165, 233, 0.18)',
      cardBg: 'rgba(2, 132, 199, 0.06)',
      cardBorder: 'rgba(56, 189, 248, 0.22)',
      cardHoverBg: 'rgba(2, 132, 199, 0.12)',
      cardHoverBorder: 'rgba(56, 189, 248, 0.50)',
      panelBg: 'rgba(4, 18, 36, 0.90)',
      textMain: '#f0f9ff',
      textMuted: '#BCC7D0',
      boardLight: '#bae6fd',
      boardDark: '#0369a1',
      boardBorder: '#0284c7'
    }
  },
  {
    id: 'forest',
    name: '🌲 Ancient Forest',
    description: 'Emerald moss canopy with deep woodland dark hues and warm sunbeam amber accents',
    category: 'nature',
    colors: {
      primary: '#1FBD5A',
      primaryHover: '#166534',
      secondary: '#eab308',
      accentGlow: 'rgba(21, 128, 61, 0.45)',
      appBg: '#05120a',
      mesh1: 'rgba(21, 128, 61, 0.26)',
      mesh2: 'rgba(234, 179, 8, 0.18)',
      mesh3: 'rgba(34, 197, 94, 0.18)',
      cardBg: 'rgba(21, 128, 61, 0.06)',
      cardBorder: 'rgba(34, 197, 94, 0.22)',
      cardHoverBg: 'rgba(21, 128, 61, 0.12)',
      cardHoverBorder: 'rgba(34, 197, 94, 0.50)',
      panelBg: 'rgba(7, 24, 14, 0.90)',
      textMain: '#f0fdf4',
      textMuted: '#BDCFC3',
      boardLight: '#dcfce7',
      boardDark: '#166534',
      boardBorder: '#15803d'
    }
  }
];

const LOCAL_STORAGE_KEY_THEME = 'chesskys_active_theme_id';
// Obsidian Cobalt is the default look: anyone who has not picked a theme starts on it; a theme they
// pick is remembered instead. The earlier defaults stay as they were, one tap away in Themes.
export const DEFAULT_THEME_ID = 'obsidian-cobalt';

/**
 * Which backdrop a preset shows behind screens without a board: Obsidian Blue keeps its layered
 * kilim-and-ridgeline art; the dark presets show the flag over the night summit, the light one the
 * golden mountain village.
 */
export type SceneryKind = 'layers' | 'night' | 'village';
export const SCENERY_BY_THEME: Record<string, SceneryKind> = {
  'obsidian-blue': 'layers',
  // The Kurdistan flag and the Zagros night stay behind the falcon, as in the default look.
  falcon: 'night',
  'midnight-industrial': 'night',
  'night-summit': 'night',
  midnight: 'night',
  daylight: 'village',
};
/** Set once a browser has been moved onto the Obsidian Blue identity. */
const BRAND_MIGRATION_KEY = 'cheskys_brand_obsidian_blue_v1';

/** The Apple-inspired presets and the colour mode each one uses. */
export const APPLE_THEME_MODES: Record<string, 'dark' | 'light'> = { 'obsidian-cobalt': 'dark', 'midnight-industrial': 'dark', falcon: 'dark', 'night-summit': 'dark', 'obsidian-blue': 'dark', midnight: 'dark', daylight: 'light' };
const LOCAL_STORAGE_KEY_CUSTOM_THEMES = 'chesskys_custom_themes_list';

// Helper: Convert HEX to RGBA string
export function hexToRgba(hex: string, alpha: number): string {
  let cleanHex = hex.replace('#', '');
  if (cleanHex.length === 3) {
    cleanHex = cleanHex.split('').map(c => c + c).join('');
  }
  const r = parseInt(cleanHex.substring(0, 2), 16) || 0;
  const g = parseInt(cleanHex.substring(2, 4), 16) || 0;
  const b = parseInt(cleanHex.substring(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const PROTECTED_PRESET_IDS = ['obsidian-cobalt', 'midnight-industrial', 'night-summit', 'obsidian-blue', 'peshmerga', 'ukh', 'midnight', 'daylight'];

export function isProtectedTheme(themeId: string): boolean {
  return PROTECTED_PRESET_IDS.includes(themeId) || PRESET_THEMES.some(t => t.id === themeId);
}

// Generate full UITheme color set from basic primary, secondary, and background
export function generateThemePalette(
  name: string,
  primaryHex: string,
  secondaryHex: string,
  bgHex: string,
  boardLightHex: string = '#eeeed2',
  boardDarkHex: string = '#769656',
  boardBorderHex: string = '#4a6333'
): UITheme {
  const id = `custom-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  // Text follows the page colour: dark ink on a light page, white on a dark one,
  // so a custom theme is readable whatever page colour is chosen
  const page = parseColor(bgHex) ?? parseColor('#0a0a0c')!;
  const light = readableOn(page, { r: 255, g: 255, b: 255, a: 1 }, { r: 17, g: 17, b: 20, a: 1 });
  const darkText = light.r < 128;
  const textMain = toHex(light);
  const textMuted = toHex(ensureContrast(mix(light, page, 0.28), page, 4.5));

  return {
    id,
    name,
    description: 'Custom tailored theme with bespoke color palette',
    isCustom: true,
    category: 'custom',
    colors: {
      primary: primaryHex,
      primaryHover: primaryHex,
      secondary: secondaryHex,
      accentGlow: hexToRgba(primaryHex, 0.35),
      appBg: bgHex,
      mesh1: hexToRgba(primaryHex, 0.22),
      mesh2: hexToRgba(secondaryHex, 0.18),
      mesh3: hexToRgba(primaryHex, 0.12),
      cardBg: darkText ? hexToRgba('#ffffff', 0.6) : hexToRgba('#ffffff', 0.06),
      cardBorder: hexToRgba(primaryHex, 0.22),
      cardHoverBg: hexToRgba(primaryHex, 0.12),
      cardHoverBorder: hexToRgba(primaryHex, 0.4),
      panelBg: hexToRgba(bgHex, 0.95),
      textMain,
      textMuted,
      boardLight: boardLightHex,
      boardDark: boardDarkHex,
      boardBorder: boardBorderHex
    }
  };
}

/** The page colour a custom background asks for, if it is a plain colour or a gradient. */
function backgroundOverride(bg: CustomBackgroundConfig): { background?: string; extraBackgrounds?: string[]; keepSurfaces?: boolean } {
  if (bg.mode === 'color' && bg.color) return { background: bg.color, keepSurfaces: true };
  if (bg.mode === 'gradient') {
    // The page tokens follow the gradient's average, and the gradient sits behind a 55% scrim of it
    // (see apple.css), so the colours text actually meets are the ends pulled 55% toward the average
    const a = parseColor(bg.gradientStart || '#0f172a')!;
    const z = parseColor(bg.gradientEnd || '#1e1b4b')!;
    const avg = mix(a, z, 0.5);
    return { background: toHex(avg), extraBackgrounds: [toHex(mix(avg, a, 0.45)), toHex(mix(avg, z, 0.45))] };
  }
  if (bg.mode === 'dark') return { background: '#05070a', keepSurfaces: true };
  if (bg.mode === 'high_contrast') return { background: '#080C14' };
  return {};
}

// The custom properties the token engine set last time, so a change of theme leaves none behind
let appliedTokenNames: string[] = [];
// Variables apple.css derives from the tokens; an inline value from an earlier theme must not shadow them
const LEGACY_VARS = ['--app-bg', '--primary-accent', '--primary-accent-hover', '--secondary-accent', '--accent-glow', '--mesh-1', '--mesh-2', '--mesh-3',
  '--glass-bg', '--glass-border', '--glass-bg-hover', '--glass-border-hover', '--glass-panel', '--text-main', '--text-muted'];

/** Cheskys' own looks, with materials of their own in brand.css and cobalt.css. */
const BRAND_THEME_IDS = ['obsidian-cobalt', 'obsidian-blue', 'night-summit', 'midnight-industrial', 'falcon'];

// Apply theme to document element :root
export function applyThemeToDOM(theme: UITheme, background: CustomBackgroundConfig = getSavedCustomBackground()) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const c = theme.colors;

  if (theme.id === 'high-contrast-dark') {
    root.setAttribute('data-theme', 'high-contrast-dark');
  } else {
    root.removeAttribute('data-theme');
  }
  // The brand's materials (obsidian surfaces, chrome edges, blue light) layer on top of the tokens
  if (BRAND_THEME_IDS.includes(theme.id)) root.setAttribute('data-brand', theme.id);
  else root.removeAttribute('data-brand');
  // The picture behind screens without a board (src/brand/Scenery.tsx). Only Cheskys' own presets have one.
  const scenery = SCENERY_BY_THEME[theme.id];
  if (scenery) root.setAttribute('data-scenery', scenery);
  else root.removeAttribute('data-scenery');

  // Every theme except Brutalist is rendered through the semantic token engine:
  // one set of rules (src/styles/apple.css, apple-palette.css), tokens derived
  // from the theme's colours and checked for contrast (src/utils/themeTokens.ts).
  // Brutalist keeps its own outlined style (src/styles/brutalist.css).
  const themeColor = document.querySelector('meta[name="theme-color"]');
  for (const name of appliedTokenNames) root.style.removeProperty(name);
  appliedTokenNames = [];
  if (theme.id === 'brutalist') {
    root.setAttribute('data-ui-style', 'brutalist');
    root.removeAttribute('data-color-mode');
    if (themeColor) themeColor.setAttribute('content', c.appBg);
    root.style.setProperty('--app-bg', c.appBg);
    root.style.setProperty('--primary-accent', c.primary);
    root.style.setProperty('--primary-accent-hover', c.primaryHover || c.primary);
    root.style.setProperty('--secondary-accent', c.secondary);
    root.style.setProperty('--accent-glow', c.accentGlow);
    root.style.setProperty('--mesh-1', c.mesh1);
    root.style.setProperty('--mesh-2', c.mesh2);
    root.style.setProperty('--mesh-3', c.mesh3);
    root.style.setProperty('--glass-bg', c.cardBg);
    root.style.setProperty('--glass-border', c.cardBorder);
    root.style.setProperty('--glass-bg-hover', c.cardHoverBg);
    root.style.setProperty('--glass-border-hover', c.cardHoverBorder);
    root.style.setProperty('--glass-panel', c.panelBg);
    root.style.setProperty('--text-main', c.textMain);
    root.style.setProperty('--text-muted', c.textMuted);
    // Components written against the tokens (navigation, switches, the profile) read them here too
    const tokens = deriveTokens(theme);
    applyTokens(root, tokens);
    appliedTokenNames = Object.keys(tokens.vars);
  } else {
    // A colour or gradient background replaces the page colour; text and surfaces adapt so they still read
    const tokens = deriveTokens(theme, backgroundOverride(background));
    root.setAttribute('data-ui-style', 'apple');
    root.setAttribute('data-color-mode', tokens.mode);
    // The brand's materials are navy: on a page colour that brought its own cards and text they would clash
    if (!tokens.ownSurfaces) root.removeAttribute('data-brand');
    applyTokens(root, tokens);
    appliedTokenNames = Object.keys(tokens.vars);
    for (const name of LEGACY_VARS) root.style.removeProperty(name);
    if (themeColor) themeColor.setAttribute('content', tokens.vars['--ds-bg']);
  }

  if (c.boardLight) root.style.setProperty('--board-light', c.boardLight);
  if (c.boardDark) root.style.setProperty('--board-dark', c.boardDark);
  if (c.boardBorder) root.style.setProperty('--board-border', c.boardBorder);

  if (theme.backgroundImage) {
    root.style.setProperty('--app-bg-image', `url(${theme.backgroundImage})`);
  } else {
    root.style.removeProperty('--app-bg-image');
  }

  // Corners and the way the theme moves, for every theme
  applyCharacter(theme.id);
  // Typography, shape, elevation and motion of the art-directed identities (no-op for other themes)
  applyIdentityLayer(theme.id);
}

export const LOCAL_STORAGE_KEY_CUSTOM_BG = 'chesskys_custom_bg';

export const DEFAULT_CUSTOM_BG: CustomBackgroundConfig = {
  mode: 'system',
  color: '#05070a',
  gradientStart: '#0f172a',
  gradientEnd: '#1e1b4b',
  gradientAngle: 135,
  imageUrl: '',
  imageOpacity: 0.65,
  blur: 0,
};

export function applyCustomBackgroundToDOM(config: CustomBackgroundConfig) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-bg-mode', config.mode);

  if (config.mode === 'high_contrast') {
    root.setAttribute('data-theme', 'high-contrast-dark');
    root.style.setProperty('--app-bg', '#080C14');
    root.style.setProperty('--custom-bg-color', '#080C14');
    root.style.removeProperty('--custom-bg-gradient');
    root.style.removeProperty('--custom-bg-image');
  } else if (config.mode === 'dark') {
    root.removeAttribute('data-theme');
    root.style.setProperty('--app-bg', '#05070a');
    root.style.setProperty('--custom-bg-color', '#05070a');
    root.style.removeProperty('--custom-bg-gradient');
    root.style.removeProperty('--custom-bg-image');
  } else if (config.mode === 'color') {
    root.removeAttribute('data-theme');
    const color = config.color || '#0d1117';
    root.style.setProperty('--app-bg', color);
    root.style.setProperty('--custom-bg-color', color);
    root.style.removeProperty('--custom-bg-gradient');
    root.style.removeProperty('--custom-bg-image');
  } else if (config.mode === 'gradient') {
    root.removeAttribute('data-theme');
    const start = config.gradientStart || '#0f172a';
    const end = config.gradientEnd || '#1e1b4b';
    const angle = config.gradientAngle ?? 135;
    const gradient = `linear-gradient(${angle}deg, ${start}, ${end})`;
    root.style.setProperty('--app-bg', start);
    root.style.setProperty('--custom-bg-color', start);
    root.style.setProperty('--custom-bg-gradient', gradient);
    root.style.removeProperty('--custom-bg-image');
  } else if (config.mode === 'image' && config.imageUrl) {
    root.removeAttribute('data-theme');
    root.style.setProperty('--custom-bg-image', `url("${config.imageUrl}")`);
    root.style.setProperty('--custom-bg-opacity', String(config.imageOpacity ?? 0.65));
    root.style.setProperty('--custom-bg-blur', `${config.blur ?? 0}px`);
  } else {
    // 'system'
    root.removeAttribute('data-theme');
    root.style.removeProperty('--custom-bg-gradient');
    root.style.removeProperty('--custom-bg-image');
    // Restore base theme app-bg
    const active = getActiveTheme();
    root.style.setProperty('--app-bg', active.colors.appBg);
  }
  // Re-derive the theme tokens for the new page colour so text and surfaces keep their contrast
  applyThemeToDOM(getActiveTheme(), config);
}

export function getSavedCustomBackground(): CustomBackgroundConfig {
  if (typeof window === 'undefined') return DEFAULT_CUSTOM_BG;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY_CUSTOM_BG);
    if (!raw) return DEFAULT_CUSTOM_BG;
    return { ...DEFAULT_CUSTOM_BG, ...JSON.parse(raw) };
  } catch (e) {
    return DEFAULT_CUSTOM_BG;
  }
}

export function saveCustomBackground(config: CustomBackgroundConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY_CUSTOM_BG, JSON.stringify(config));
    applyCustomBackgroundToDOM(config);
  } catch (e) {
    console.warn('Could not save custom background:', e);
  }
}

// LocalStorage helpers
export function getSavedCustomThemes(): UITheme[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY_CUSTOM_THEMES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error('Failed to load custom themes from localStorage', e);
    return [];
  }
}

export function saveCustomTheme(theme: UITheme): UITheme[] {
  if (typeof window === 'undefined') return [];
  try {
    // If attempting to save over a protected preset or missing custom flag, assign a custom clone ID
    let themeToSave = { ...theme };
    if (isProtectedTheme(themeToSave.id) || !themeToSave.isCustom) {
      themeToSave.id = `custom-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      themeToSave.isCustom = true;
      if (!themeToSave.name.includes('(Custom)')) {
        themeToSave.name = `${themeToSave.name} (Custom)`;
      }
    }

    const existing = getSavedCustomThemes();
    const index = existing.findIndex(t => t.id === themeToSave.id);
    let updated: UITheme[];
    if (index >= 0) {
      updated = [...existing];
      updated[index] = themeToSave;
    } else {
      updated = [themeToSave, ...existing];
    }
    localStorage.setItem(LOCAL_STORAGE_KEY_CUSTOM_THEMES, JSON.stringify(updated));
    return updated;
  } catch (e) {
    console.error('Failed to save custom theme', e);
    return [];
  }
}

export function deleteCustomTheme(themeId: string): UITheme[] {
  if (typeof window === 'undefined') return [];
  // Cannot delete protected presets
  if (isProtectedTheme(themeId)) {
    return getSavedCustomThemes();
  }
  try {
    const existing = getSavedCustomThemes();
    const filtered = existing.filter(t => t.id !== themeId);
    localStorage.setItem(LOCAL_STORAGE_KEY_CUSTOM_THEMES, JSON.stringify(filtered));
    return filtered;
  } catch (e) {
    console.error('Failed to delete custom theme', e);
    return [];
  }
}

export function getActiveThemeId(): string {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID;
  try {
    let saved = localStorage.getItem(LOCAL_STORAGE_KEY_THEME);
    // One move onto the new identity: browsers still on the previous default (Midnight) switch to
    // Obsidian Blue once. Any other theme someone picked is kept, and Midnight can be picked again.
    if (!localStorage.getItem(BRAND_MIGRATION_KEY)) {
      localStorage.setItem(BRAND_MIGRATION_KEY, '1');
      if (saved === 'midnight') { saved = DEFAULT_THEME_ID; localStorage.setItem(LOCAL_STORAGE_KEY_THEME, saved); }
    }
    return saved || DEFAULT_THEME_ID;
  } catch (e) {
    return DEFAULT_THEME_ID;
  }
}

export function getActiveTheme(): UITheme {
  const activeId = getActiveThemeId();
  const custom = getSavedCustomThemes().find(t => t.id === activeId);
  if (custom) return custom;
  const preset = PRESET_THEMES.find(t => t.id === activeId) ?? IDENTITIES.find(i => i.id === activeId)?.ui;
  return preset || PRESET_THEMES[0];
}

export function setActiveThemeId(themeId: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY_THEME, themeId);
  } catch (e) {
    console.warn('Could not save theme:', e);
  }
}

// Random Palette Generator for instant creative inspiration
export function generateRandomHarmoniousPalette(): {
  name: string;
  primary: string;
  secondary: string;
  bg: string;
  boardLight: string;
  boardDark: string;
  boardBorder: string;
} {
  const palettes = [
    {
      name: 'Slate & Brass',
      primary: '#D9B26F',
      secondary: '#D9B26F',
      bg: '#0E1114',
      boardLight: '#D9D6D0',
      boardDark: '#6B7280',
      boardBorder: '#3A3F45'
    },
    {
      name: 'Deep Sea Trench',
      primary: '#0ea5e9',
      secondary: '#14b8a6',
      bg: '#041018',
      boardLight: '#e0f2fe',
      boardDark: '#075985',
      boardBorder: '#0c4a6e'
    },
    {
      name: 'Crimson Dragon',
      primary: '#ef4444',
      secondary: '#eab308',
      bg: '#160809',
      boardLight: '#fee2e2',
      boardDark: '#991b1b',
      boardBorder: '#7f1d1d'
    },
    {
      name: 'Forest Meadow',
      primary: '#10b981',
      secondary: '#84cc16',
      bg: '#08170e',
      boardLight: '#dcfce7',
      boardDark: '#166534',
      boardBorder: '#14532d'
    },
    {
      name: 'Walnut Study',
      primary: '#E0A96D',
      secondary: '#E0A96D',
      bg: '#120E0A',
      boardLight: '#EBD3AE',
      boardDark: '#8B5A3C',
      boardBorder: '#4A2F1C'
    },
    {
      name: 'Golden Phoenix',
      primary: '#f59e0b',
      secondary: '#f97316',
      bg: '#140f09',
      boardLight: '#fef3c7',
      boardDark: '#b45309',
      boardBorder: '#78350f'
    }
  ];

  return palettes[Math.floor(Math.random() * palettes.length)];
}
