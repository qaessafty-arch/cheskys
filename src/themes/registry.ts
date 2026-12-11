/**
 * The eight Cheskys theme identities. Colours come from the art direction brief; where a
 * brief colour could not meet WCAG AA as text, the token engine nudges it at apply time
 * (see src/utils/themeTokens.ts) and the brief value stays here as the source of truth.
 */
import type { IdentityId, ThemeIdentity } from './types';

export const IDENTITIES: ThemeIdentity[] = [
  {
    id: 'minimalism', version: 1, name: 'Minimalism', tagline: 'Precise, quiet, functional',
    description: 'Warm paper page, white surfaces, one blue. The board is the only thing that asks for attention.',
    availability: 'free', mode: 'light',
    ui: {
      id: 'minimalism', name: 'Minimalism', description: 'Precise, quiet, elegant and functional.', category: 'luxury',
      colors: {
        primary: '#245DCE', primaryHover: '#1D4FB5', secondary: '#245DCE', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#F5F5F2', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#FFFFFF', cardBorder: '#E6E6E3', cardHoverBg: '#F0F0EC', cardHoverBorder: '#D6D6D1', panelBg: '#FFFFFF',
        textMain: '#171717', textMuted: '#737373',
        boardLight: '#EEEEE8', boardDark: '#9CA9BC', boardBorder: '#E6E6E3',
      },
    },
    type: {
      display: "'Manrope', 'Inter', system-ui, sans-serif",
      text: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
      mono: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600&display=swap',
    },
    shape: { xs: 3, sm: 4, md: 6, lg: 8, xl: 10, control: 6, card: 8 },
    elevation: { sm: '0 1px 0 rgba(23,23,23,0.04)', md: '0 1px 2px rgba(23,23,23,0.05)', lg: '0 8px 24px rgba(23,23,23,0.06)' },
    motion: { fast: 120, normal: 160, slow: 200, ease: 'cubic-bezier(0.2, 0, 0, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'alpha',
      markers: { last: 'rgba(36,93,206,0.20)', selected: 'rgba(36,93,206,0.38)', legal: 'rgba(23,23,23,0.30)', check: '#D24A4A' }
    },
    swatches: ['#F5F5F2', '#FFFFFF', '#171717', '#737373', '#245DCE', '#E6E6E3'],
  },
  {
    id: 'collage', version: 1, name: 'Collage Art', tagline: 'Layered, editorial, expressive',
    description: 'Dark studio table with cut-paper panels, ink type and torn-edge accents in vermilion and ochre.',
    availability: 'free', mode: 'dark',
    ui: {
      id: 'collage', name: 'Collage Art', description: 'Experimental, artistic, editorial and expressive.', category: 'vibrant',
      colors: {
        primary: '#E65A3D', primaryHover: '#F0705A', secondary: '#D3AD52', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#171719', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#232326', cardBorder: 'rgba(240,233,220,0.16)', cardHoverBg: '#2C2C30', cardHoverBorder: 'rgba(240,233,220,0.30)', panelBg: '#1E1E21',
        textMain: '#F0E9DC', textMuted: '#C9C2B5',
        boardLight: '#F0E9DC', boardDark: '#536C9E', boardBorder: '#222222',
      },
    },
    type: {
      display: "'Fraunces', 'Georgia', serif",
      text: "'Work Sans', 'Inter', system-ui, sans-serif",
      mono: "'Space Mono', ui-monospace, Menlo, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,600;0,9..144,800;1,9..144,600&family=Work+Sans:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap',
    },
    shape: { xs: 2, sm: 2, md: 3, lg: 4, xl: 6, control: 3, card: 4 },
    elevation: { sm: '2px 2px 0 rgba(0,0,0,0.35)', md: '4px 4px 0 rgba(0,0,0,0.38)', lg: '8px 8px 0 rgba(0,0,0,0.42)' },
    motion: { fast: 110, normal: 170, slow: 240, ease: 'cubic-bezier(0.3, 1.2, 0.4, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'vintage',
      markers: { last: 'rgba(150,40,20,0.45)', selected: 'rgba(211,173,82,0.55)', legal: 'rgba(34,34,34,0.50)', check: '#8E1F10' }
    },
    swatches: ['#171719', '#F0E9DC', '#222222', '#E65A3D', '#D3AD52', '#536C9E'],
  },
  {
    id: 'clay', version: 1, name: 'Clay Style', tagline: 'Tactile, soft, dimensional',
    description: 'Sculpted warm-grey surfaces with real depth: pressable buttons, rounded forms, terracotta and sage.',
    availability: 'free', mode: 'light',
    ui: {
      id: 'clay', name: 'Clay Style', description: 'Tactile, dimensional, playful but professional.', category: 'luxury',
      colors: {
        primary: '#B85F3C', primaryHover: '#A5532F', secondary: '#5E7A64', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#E9E5DF', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#F8F5F0', cardBorder: 'rgba(41,39,35,0.10)', cardHoverBg: '#F2EEE7', cardHoverBorder: 'rgba(41,39,35,0.20)', panelBg: '#F8F5F0',
        textMain: '#292723', textMuted: '#5E5A52',
        boardLight: '#F1E7D8', boardDark: '#849C89', boardBorder: '#C9C2B6',
      },
    },
    type: {
      display: "'Nunito', system-ui, sans-serif",
      text: "'Nunito', 'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, Menlo, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Nunito:wght@500;600;700;800&family=JetBrains+Mono:wght@500;600&display=swap',
    },
    shape: { xs: 8, sm: 12, md: 16, lg: 20, xl: 28, control: 16, card: 24 },
    elevation: { sm: '0 2px 4px rgba(98,88,74,0.14), inset 0 1px 0 rgba(255,255,255,0.9)', md: '0 6px 14px rgba(98,88,74,0.16), 0 2px 4px rgba(98,88,74,0.10), inset 0 1px 0 rgba(255,255,255,0.9)', lg: '0 16px 32px rgba(98,88,74,0.20), 0 4px 8px rgba(98,88,74,0.10), inset 0 1px 0 rgba(255,255,255,0.9)' },
    motion: { fast: 140, normal: 220, slow: 320, ease: 'cubic-bezier(0.34, 1.4, 0.5, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'neo',
      markers: { last: 'rgba(150,70,40,0.34)', selected: 'rgba(120,52,30,0.50)', legal: 'rgba(41,39,35,0.40)', check: '#8C2A20' }
    },
    swatches: ['#E9E5DF', '#F8F5F0', '#292723', '#D77B57', '#849C89', '#C9C2B6'],
  },
  {
    id: 'pixel', version: 1, name: 'Pixel Art', tagline: 'Retro, precise, hard-edged',
    description: 'A night-blue arcade: stepped borders, bitmap headings, a four-colour palette and pixel pieces.',
    availability: 'free', mode: 'dark',
    ui: {
      id: 'pixel', name: 'Pixel Art', description: 'Retro gaming, precise geometry and nostalgic digital craftsmanship.', category: 'vibrant', outlined: true,
      colors: {
        primary: '#64D7A4', primaryHover: '#86E3BA', secondary: '#E5B95C', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#10141D', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#1C2432', cardBorder: '#34415A', cardHoverBg: '#243047', cardHoverBorder: '#4C5D7C', panelBg: '#161D2A',
        textMain: '#F4F1E8', textMuted: '#B9BFCC',
        boardLight: '#D8CFA6', boardDark: '#3B6B5C', boardBorder: '#64D7A4',
      },
    },
    type: {
      display: "'Pixelify Sans', 'Courier New', monospace",
      text: "'Inter', system-ui, sans-serif",
      mono: "'Pixelify Sans', ui-monospace, 'Courier New', monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@500;600;700&family=Inter:wght@400;500;600&display=swap',
    },
    shape: { xs: 0, sm: 0, md: 0, lg: 0, xl: 0, control: 0, card: 0 },
    elevation: { sm: '0 2px 0 #070A10', md: '0 4px 0 #070A10', lg: '0 6px 0 #070A10' },
    motion: { fast: 80, normal: 120, slow: 160, ease: 'steps(4, end)' },
    chess: { boardTheme: 'custom', pieceTheme: 'pixel',
      markers: { last: 'rgba(176,112,16,0.62)', selected: 'rgba(16,20,29,0.55)', legal: 'rgba(16,20,29,0.62)', check: '#E66A6A' }
    },
    swatches: ['#10141D', '#1C2432', '#F4F1E8', '#64D7A4', '#E5B95C', '#E66A6A'],
  },
  {
    id: 'editorial', version: 1, name: 'Editorial', tagline: 'Luxury magazine, mature',
    description: 'Newsprint warmth, large serif headlines, hairline rules and a single oxblood accent.',
    availability: 'free', mode: 'light',
    ui: {
      id: 'editorial', name: 'Editorial', description: 'Luxury magazine, intelligent, mature and sophisticated.', category: 'luxury',
      colors: {
        primary: '#8A332C', primaryHover: '#74281F', secondary: '#202020', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#F0EEE9', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#FAF9F6', cardBorder: 'rgba(25,25,25,0.14)', cardHoverBg: '#F4F2EC', cardHoverBorder: 'rgba(25,25,25,0.28)', panelBg: '#FAF9F6',
        textMain: '#191919', textMuted: '#5F5B54',
        boardLight: '#EDE6D8', boardDark: '#8A7F70', boardBorder: '#202020',
      },
    },
    type: {
      display: "'Playfair Display', 'Georgia', serif",
      text: "'Inter', system-ui, sans-serif",
      mono: "'IBM Plex Mono', ui-monospace, Menlo, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;0,800;1,500&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap',
    },
    shape: { xs: 0, sm: 0, md: 2, lg: 2, xl: 2, control: 2, card: 2 },
    elevation: { sm: 'none', md: '0 1px 0 rgba(25,25,25,0.10)', lg: '0 18px 30px -18px rgba(25,25,25,0.30)' },
    motion: { fast: 140, normal: 200, slow: 280, ease: 'cubic-bezier(0.4, 0, 0.2, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'classic',
      markers: { last: 'rgba(138,51,44,0.26)', selected: 'rgba(138,51,44,0.42)', legal: 'rgba(25,25,25,0.40)', check: '#6E1410' }
    },
    swatches: ['#F0EEE9', '#FAF9F6', '#191919', '#77736C', '#8A332C', '#202020'],
  },
  {
    id: 'bohemian', version: 1, name: 'Bohemian', tagline: 'Organic, warm, human',
    description: 'Sun-baked linen, terracotta and sage, soft organic corners and a handmade, grounded feel.',
    availability: 'free', mode: 'light',
    ui: {
      id: 'bohemian', name: 'Bohemian', description: 'Organic, warm, artistic and human.', category: 'nature',
      colors: {
        primary: '#9A5236', primaryHover: '#854429', secondary: '#5F6B52', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#F0E8DA', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#FAF4E9', cardBorder: 'rgba(57,51,41,0.14)', cardHoverBg: '#F5EDDD', cardHoverBorder: 'rgba(57,51,41,0.26)', panelBg: '#FAF4E9',
        textMain: '#393329', textMuted: '#6A624F',
        boardLight: '#EBDCC0', boardDark: '#78836A', boardBorder: '#C8B48F',
      },
    },
    type: {
      display: "'DM Serif Display', 'Georgia', serif",
      text: "'Nunito Sans', 'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, Menlo, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Nunito+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap',
    },
    shape: { xs: 6, sm: 10, md: 14, lg: 18, xl: 26, control: 12, card: 20 },
    elevation: { sm: '0 1px 2px rgba(86,66,40,0.10)', md: '0 4px 12px rgba(86,66,40,0.12)', lg: '0 14px 30px rgba(86,66,40,0.16)' },
    motion: { fast: 150, normal: 240, slow: 340, ease: 'cubic-bezier(0.22, 0.8, 0.3, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'vintage',
      markers: { last: 'rgba(213,183,125,0.60)', selected: 'rgba(57,51,41,0.40)', legal: 'rgba(40,34,25,0.52)', check: '#7A2412' }
    },
    swatches: ['#F0E8DA', '#FAF4E9', '#393329', '#A65C3F', '#78836A', '#D5B77D'],
  },
  {
    id: 'aurora-night', version: 1, name: 'Aurora', tagline: 'Atmospheric, luminous',
    description: 'Deep night sky with restrained light: electric blue, cyan and violet used as signals, not decoration.',
    availability: 'free', mode: 'dark',
    ui: {
      id: 'aurora-night', name: 'Aurora', description: 'Atmospheric, futuristic, luminous and immersive.', category: 'dark',
      colors: {
        primary: '#4BDCC5', primaryHover: '#6FE6D3', secondary: '#9177E8', accentGlow: 'rgba(75,220,197,0.22)',
        appBg: '#080D17', mesh1: 'rgba(40,120,219,0.12)', mesh2: 'rgba(145,119,232,0.08)', mesh3: 'rgba(75,220,197,0.05)',
        cardBg: '#111B2B', cardBorder: 'rgba(155,169,190,0.16)', cardHoverBg: '#16233A', cardHoverBorder: 'rgba(75,220,197,0.38)', panelBg: '#0D1524',
        textMain: '#F2F5FC', textMuted: '#9BA9BE',
        boardLight: '#8CA4C6', boardDark: '#2A4A76', boardBorder: '#2878DB',
      },
    },
    type: {
      display: "'Space Grotesk', 'Inter', system-ui, sans-serif",
      text: "'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, Menlo, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600&display=swap',
    },
    shape: { xs: 4, sm: 8, md: 12, lg: 16, xl: 22, control: 10, card: 16 },
    elevation: { sm: '0 1px 0 rgba(255,255,255,0.04) inset', md: '0 8px 24px rgba(0,0,0,0.35)', lg: '0 18px 48px rgba(0,0,0,0.5), 0 0 0 1px rgba(75,220,197,0.10)' },
    motion: { fast: 140, normal: 220, slow: 320, ease: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'obsidian',
      markers: { last: 'rgba(75,220,197,0.55)', selected: 'rgba(145,119,232,0.55)', legal: 'rgba(242,245,252,0.88)', check: '#E0405F' }
    },
    swatches: ['#080D17', '#111B2B', '#F2F5FC', '#2878DB', '#4BDCC5', '#9177E8'],
  },
  {
    id: 'handwritten', version: 1, name: 'Handwritten', tagline: 'Personal, notebook-inspired',
    description: 'A study notebook: cream paper, ink text, pencil-ruled lines and a handwritten voice for headings only.',
    availability: 'free', mode: 'light',
    ui: {
      id: 'handwritten', name: 'Handwritten', description: 'Personal, expressive, notebook-inspired and creative.', category: 'nature',
      colors: {
        primary: '#A64F3C', primaryHover: '#8F4030', secondary: '#64785E', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#F2EBDD', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#FBF7EE', cardBorder: 'rgba(40,37,31,0.16)', cardHoverBg: '#F6F0E2', cardHoverBorder: 'rgba(40,37,31,0.30)', panelBg: '#FBF7EE',
        textMain: '#28251F', textMuted: '#625B4E',
        boardLight: '#F3EAD6', boardDark: '#8F9C86', boardBorder: '#6E7A66',
      },
    },
    type: {
      display: "'Caveat', 'Segoe Print', 'Comic Sans MS', cursive",
      text: "'Nunito', 'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, Menlo, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Caveat:wght@500;600;700&family=Nunito:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap',
    },
    shape: { xs: 3, sm: 5, md: 8, lg: 10, xl: 14, control: 8, card: 10 },
    elevation: { sm: '0 1px 0 rgba(40,37,31,0.12)', md: '0 2px 0 rgba(40,37,31,0.14), 0 6px 14px rgba(40,37,31,0.08)', lg: '0 3px 0 rgba(40,37,31,0.16), 0 16px 30px rgba(40,37,31,0.12)' },
    motion: { fast: 130, normal: 200, slow: 280, ease: 'cubic-bezier(0.3, 0.9, 0.4, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'classic',
      markers: { last: 'rgba(166,79,60,0.28)', selected: 'rgba(100,120,94,0.50)', legal: 'rgba(40,37,31,0.38)', check: '#B3392A' }
    },
    swatches: ['#F2EBDD', '#FBF7EE', '#28251F', '#777064', '#A64F3C', '#64785E'],
  },

  // Dry brutalism: one family, three palettes. Square corners, thin hard borders, no shadow,
  // blur or gradient; a heavy grotesque for headings. Black & White is the signature look.
  {
    id: 'brutal-bw', version: 1, name: 'Black & White', tagline: 'Dry brutalism, monochrome',
    description: 'Near-black workspace, white ink, grey hierarchy and hard 1px borders. Nothing but structure and the board.',
    availability: 'free', mode: 'dark',
    ui: {
      id: 'brutal-bw', name: 'Black & White', description: 'Dry brutalism in black, white and grey.', category: 'luxury',
      colors: {
        primary: '#F4F4F2', primaryHover: '#FFFFFF', secondary: '#A3A3A0', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#0B0B0B', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#131313', cardBorder: 'rgba(244,244,242,0.24)', cardHoverBg: '#1B1B1B', cardHoverBorder: 'rgba(244,244,242,0.55)', panelBg: '#101010',
        textMain: '#F4F4F2', textMuted: '#A8A8A4',
        boardLight: '#E9E9E6', boardDark: '#6F6F6B', boardBorder: '#2A2A2A',
      },
    },
    type: {
      display: "'Archivo', 'Inter', system-ui, sans-serif",
      text: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
      mono: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600&display=swap',
    },
    shape: { xs: 0, sm: 0, md: 0, lg: 0, xl: 0, control: 0, card: 0 },
    elevation: { sm: 'none', md: 'none', lg: '0 0 0 1px rgba(244,244,242,0.24)' },
    motion: { fast: 90, normal: 140, slow: 180, ease: 'cubic-bezier(0.2, 0, 0, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'alpha',
      markers: { last: 'rgba(20,20,20,0.30)', selected: 'rgba(20,20,20,0.45)', legal: 'rgba(11,11,11,0.45)', check: '#FF5A5F' }
    },
    swatches: ['#0B0B0B', '#131313', '#F4F4F2', '#A8A8A4', '#F4F4F2', '#6F6F6B'],
  },
  {
    id: 'brutal-grey', version: 1, name: 'White & Grey', tagline: 'Dry brutalism, editorial',
    description: 'Paper white and structured greys with charcoal ink. Calm contrast, hard edges, editorial order.',
    availability: 'free', mode: 'light',
    ui: {
      id: 'brutal-grey', name: 'White & Grey', description: 'Dry brutalism in whites and greys.', category: 'luxury',
      colors: {
        primary: '#111111', primaryHover: '#000000', secondary: '#5C5C58', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#EFEFEC', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#F8F8F6', cardBorder: 'rgba(17,17,17,0.30)', cardHoverBg: '#F2F2EF', cardHoverBorder: 'rgba(17,17,17,0.65)', panelBg: '#F8F8F6',
        textMain: '#111111', textMuted: '#55554F',
        boardLight: '#F1F1EE', boardDark: '#8E8E89', boardBorder: '#111111',
      },
    },
    type: {
      display: "'Archivo', 'Inter', system-ui, sans-serif",
      text: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
      mono: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600&display=swap',
    },
    shape: { xs: 0, sm: 0, md: 0, lg: 0, xl: 0, control: 0, card: 0 },
    elevation: { sm: 'none', md: 'none', lg: '0 0 0 1px rgba(17,17,17,0.30)' },
    motion: { fast: 90, normal: 140, slow: 180, ease: 'cubic-bezier(0.2, 0, 0, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'alpha',
      markers: { last: 'rgba(17,17,17,0.16)', selected: 'rgba(17,17,17,0.32)', legal: 'rgba(17,17,17,0.40)', check: '#C92A2A' }
    },
    swatches: ['#EFEFEC', '#F8F8F6', '#111111', '#55554F', '#111111', '#8E8E89'],
  },
  {
    id: 'brutal-orange', version: 1, name: 'White & Orange', tagline: 'Dry brutalism, one signal colour',
    description: 'White and grey structure with orange kept for what matters: the selected item, the main action, a win.',
    availability: 'free', mode: 'light',
    ui: {
      id: 'brutal-orange', name: 'White & Orange', description: 'Dry brutalism with a controlled orange accent.', category: 'vibrant',
      colors: {
        primary: '#EA5A0C', primaryHover: '#C94A06', secondary: '#111111', accentGlow: 'rgba(0,0,0,0)',
        appBg: '#F1F0EE', mesh1: 'rgba(0,0,0,0)', mesh2: 'rgba(0,0,0,0)', mesh3: 'rgba(0,0,0,0)',
        cardBg: '#FAFAF8', cardBorder: 'rgba(17,17,17,0.30)', cardHoverBg: '#F4F3F0', cardHoverBorder: 'rgba(17,17,17,0.65)', panelBg: '#FAFAF8',
        textMain: '#111111', textMuted: '#55554F',
        boardLight: '#F3F1EE', boardDark: '#9A9792', boardBorder: '#111111',
      },
    },
    type: {
      display: "'Archivo', 'Inter', system-ui, sans-serif",
      text: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
      mono: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
      fontsHref: 'https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600&display=swap',
    },
    shape: { xs: 0, sm: 0, md: 0, lg: 0, xl: 0, control: 0, card: 0 },
    elevation: { sm: 'none', md: 'none', lg: '0 0 0 1px rgba(17,17,17,0.30)' },
    motion: { fast: 90, normal: 140, slow: 180, ease: 'cubic-bezier(0.2, 0, 0, 1)' },
    chess: { boardTheme: 'custom', pieceTheme: 'alpha',
      markers: { last: 'rgba(234,90,12,0.55)', selected: 'rgba(234,90,12,0.42)', legal: 'rgba(17,17,17,0.40)', check: '#C92A2A' }
    },
    swatches: ['#F1F0EE', '#FAFAF8', '#111111', '#55554F', '#EA5A0C', '#9A9792'],
  },
];

export const IDENTITY_IDS = IDENTITIES.map(i => i.id) as IdentityId[];

const BY_ID = new Map<string, ThemeIdentity>(IDENTITIES.map(i => [i.id, i]));

export function identityById(id: string | null | undefined): ThemeIdentity | undefined {
  return id ? BY_ID.get(id) : undefined;
}
