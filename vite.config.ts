import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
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

export default defineConfig(({ mode }) => ({
  // Support GitHub Pages subdirectory and custom domain deployments seamlessly
  base: mode === 'production' ? (process.env.PUBLIC_BASE_PATH || './') : '/',
  plugins: [
    react(),
    tailwindcss(),
    ...(process.env.VITE_NEXT === '1' ? [nextPwa()] : []),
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
  ],
  build: {
    target: 'es2022',
    cssMinify: true,
    rollupOptions: {
      // Cheskys 2.0 is built only when asked (VITE_NEXT=1), so the live site does not have it yet.
      ...(process.env.VITE_NEXT === '1' ? { input: { main: path.resolve(__dirname, 'index.html'), next: path.resolve(__dirname, 'next/index.html') } } : {}),
      output: {
        manualChunks: (id: string) => LIBRARIES.find(([, path]) => path.test(id))?.[0],
      }
    },
    chunkSizeWarningLimit: 900
  },
  resolve: {
    alias: {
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
