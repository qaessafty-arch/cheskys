import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { nextPwa } from './next/pwa';

/**
 * Libraries in files of their own, so a release does not make players download them again.
 * Matched by folder: naming packages missed React's JSX helper, which then sat in the animation
 * library's file and made every page load it.
 */
const LIBRARIES: [name: string, path: RegExp][] = [
  ['react', /node_modules\/(react|react-dom|scheduler)\//],
  // Storage and App Check stay out: the first is loaded with the first picture upload.
  ['firebase', /node_modules\/firebase\/(app|auth|firestore)\//],
  ['motion', /node_modules\/(motion|framer-motion|motion-dom|motion-utils)\//],
  ['chess', /node_modules\/chess\.js\//],
  ['icons', /node_modules\/lucide-react\//],
  ['i18n', /node_modules\/(i18next|react-i18next)\//],
];

/** The code of each start screen, by the last part of its address. */
const START_SCREENS: Record<string, string> = {
  '': 'home/HomeDashboard.tsx', play: 'MultiplayerLobbyView.tsx', puzzles: 'PuzzleMode.tsx', daily: 'DailyPuzzleView.tsx',
  practice: 'PuzzlePractice.tsx', learn: 'CoachPanel.tsx', profile: 'UserProfilePage.tsx', themes: 'themes/ThemesRoom.tsx', match: 'OnlineMatchView.tsx',
};

/**
 * A screen's own code was asked for only once the app had loaded and run. The page now carries the
 * list, and public/boot.js asks for the one being opened together with the app itself.
 */
function startScreenPreload(production: boolean): Plugin {
  return {
    name: 'cheskys-start-screens',
    transformIndexHtml: {
      order: 'post',
      handler: (html, { bundle, filename }) => {
        if (!production || !bundle || filename.replace(/\\/g, '/').endsWith('/next/index.html')) return html;
        const chunks = Object.values(bundle).filter(c => c.type === 'chunk');
        const byFile = new Map(chunks.map(c => [c.fileName, c]));
        const withImports = (file: string, seen = new Set<string>()) => {
          if (seen.has(file)) return seen;
          seen.add(file);
          byFile.get(file)?.imports.forEach(f => withImports(f, seen));
          return seen;
        };
        const entry = chunks.find(c => c.isEntry && !c.facadeModuleId?.replace(/\\/g, '/').includes('/next/'));
        const started = entry ? withImports(entry.fileName) : new Set<string>();
        const list: Record<string, string[]> = {};
        for (const [segment, file] of Object.entries(START_SCREENS)) {
          const chunk = chunks.find(c => c.moduleIds.some(id => id.replace(/\\/g, '/').endsWith(`/src/components/${file}`)));
          if (!chunk) throw new Error(`Start screen ${file} is not in this build`);
          list[segment] = [...withImports(chunk.fileName)].filter(f => !started.has(f)).map(f => `./${f}`);
        }
        return html.replace(/<script src="[^"]*boot\.js">/, tag => `<meta name="cheskys-screens" content='${JSON.stringify(list)}' />\n    ${tag}`);
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Support GitHub Pages subdirectory and custom domain deployments seamlessly
  base: mode === 'production' ? (process.env.PUBLIC_BASE_PATH || './') : '/',
  plugins: [
    react(),
    tailwindcss(),
    ...(process.env.VITE_NEXT !== '0' ? [nextPwa()] : []),
    // The app is also served at deeper addresses (/developer/command-center), on Render and Vercel.
    // The build links its files with relative paths (./assets/…), which from there
    // would point under /developer/ and load the page instead of the code. A
    // <base href="/"> makes every relative link start at the site root. GitHub
    // Pages serves the site from a sub-folder, so it does not get one.
    {
      name: 'cheskys-root-base',
      transformIndexHtml: {
        order: 'pre' as const,
        handler: (html: string) => {
          // Render and Vercel serve from the site root; GitHub Pages sets PUBLIC_BASE_PATH to its sub-folder.
          const href = process.env.PUBLIC_BASE_HREF || (process.env.PUBLIC_BASE_PATH ? '' : '/');
          return mode === 'production' && href
            ? html.replace(/<head>/i, `<head>\n    <base href="${href}" />`)
            : html;
        },
      },
    },
    startScreenPreload(mode === 'production'),
    // The loading screen is written into the page with its own styles. A stylesheet in the head
    // would hide it until that file has arrived, so it is linked after it; the app's script still
    // waits for the stylesheet, so nothing of the app is ever shown without its styles.
    {
      name: 'cheskys-loading-screen-first',
      enforce: 'post' as const,
      transformIndexHtml: {
        order: 'post' as const,
        handler: (html: string, ctx: { filename: string }) => {
          if (mode !== 'production' || ctx.filename.replace(/\\/g, '/').endsWith('/next/index.html')) return html;
          const links: string[] = [];
          const page = html.replace(/[ \t]*<link rel="stylesheet"[^>]*href="[^"]*assets\/[^>]*>\n?/g, tag => { links.push(tag.trim()); return ''; });
          return page.replace('</body>', () => `${links.map(l => `  ${l}\n  `).join('')}</body>`);
        },
      },
    },
  ],
  build: {
    target: 'es2022',
    cssMinify: true,
    rollupOptions: {
      // Cheskys 2.0, at /next/. VITE_NEXT=0 leaves it out.
      ...(process.env.VITE_NEXT !== '0' ? { input: { main: path.resolve(__dirname, 'index.html'), next: path.resolve(__dirname, 'next/index.html') } } : {}),
      output: {
        manualChunks: (id: string) => LIBRARIES.find(([, path]) => path.test(id))?.[0],
      }
    },
    chunkSizeWarningLimit: 900
  },
  resolve: {
    alias: {
      're2js': path.resolve(__dirname, 'src/utils/noServerRegex.ts'),
      '@': path.resolve(__dirname, '.'),
      'react': path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
    },
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'motion/react',
      'lucide-react',
      'firebase/app',
      'firebase/auth',
      'firebase/firestore',
      'firebase/storage',
      'date-fns',
      'canvas-confetti'
    ],
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: true as const,
    // Let Vite derive the HMR endpoint from the active preview server. A hard-coded
    // localhost:5173 endpoint makes the browser connect to a socket that does not exist
    // when the sandbox exposes the app on another port or through a preview proxy.
    hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
    // Disable file watching entirely in production / agent mode to save CPU.
    watch: mode === 'production' || process.env.DISABLE_HMR === 'true' ? null : {
      usePolling: true,
      interval: 1000,
    },
  },
  // Ensure WebSocket errors are suppressed by defining the environment
  define: {
    'process.env.NODE_ENV': JSON.stringify(mode),
    // Deployment version shown in the developer command center. Vercel and GitHub
    // Actions provide the commit; local builds say "local build".
    'import.meta.env.VITE_BUILD_COMMIT': JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '').slice(0, 12)),
    // Where the game server saves online games (server.ts reads the same MATCH_STORE). Built in,
    // so the browser and the server it is served from always agree.
    'import.meta.env.VITE_MATCH_STORE': JSON.stringify(process.env.MATCH_STORE === 'postgres' ? 'postgres' : ''),
    'import.meta.env.VITE_BUILD_TIME': JSON.stringify(mode === 'production' ? new Date().toISOString() : ''),
  }
}));
