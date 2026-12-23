import {StrictMode, Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { RoomProvider } from './context/RoomContext';
import { SettingsProvider } from './context/SettingsContext';
import { I18nextProvider } from 'react-i18next';
import i18n from './i18n';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Toaster } from './components/ui/sonner';
import { Analytics } from '@vercel/analytics/react';
import { MotionConfig } from 'motion/react';
import { appBase, resolveRoute } from './system/routes';
import { AccountGate } from './system/AccountGate';
import { PlatformProvider } from './system/PlatformProvider';
import { LockProvider } from './system/LockProvider';

const SystemRoute = lazy(() => import('./system/SystemRoute'));
const CommandCenterRoute = lazy(() => import('./admin/ui/CommandCenterRoute'));

// Development only: ?__crash=render throws once inside the app, ?__crash=update
// simulates a chunk removed by a deploy. Lets tests exercise the crash pages.
let devCrashPending = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('__crash') : null;
const DevCrash = () => {
  if (devCrashPending) {
    const kind = devCrashPending;
    // React retries a failed render once in the same task, so keep throwing until it gives up.
    window.setTimeout(() => { devCrashPending = null; }, 0);
    throw kind === 'update'
      ? new TypeError('Failed to fetch dynamically imported module: /assets/Missing-abc123.js')
      : new Error('Simulated render crash (development test)');
  }
  return null;
};

// Development only: quiet Vite's own reconnect errors. Never in the live app, where this would
// hide real faults (the test for "vite" also matches every message with "invite" in it).
if (import.meta.env.DEV) {
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason?.message || String(reason);
    if (
      msg.includes('WebSocket') ||
      msg.includes('closed without opened') ||
      msg.includes('vite') ||
      (reason?.stack && reason.stack.includes('vite'))
    ) {
      event.preventDefault();
      event.stopPropagation();
      console.debug('[HMR Bypass] Ignored expected Vite HMR disconnection:', msg);
    }
  });

  window.addEventListener('error', (event) => {
    const msg = event.message || '';
    if (
      msg.includes('WebSocket') ||
      msg.includes('closed without opened') ||
      msg.includes('vite')
    ) {
      event.preventDefault();
      event.stopPropagation();
      console.debug('[HMR Bypass] Ignored expected Vite error event:', msg);
    }
  }, true);
}

// The app lives at one URL; dedicated system pages (/404, /403, /500, /503,
// /maintenance) and unknown paths render on their own, without the app.
const APP_BASE = appBase();
// boot.js holds back deeper paths restored from 404.html until the page is parsed.
const requestedPath = (window as Window & { __chesskysRequestedPath?: string }).__chesskysRequestedPath;
const route = resolveRoute(requestedPath || window.location.pathname, APP_BASE);

// The visit counter's script exists only on Vercel; elsewhere each visit asked for a missing file.
const ON_VERCEL = window.location.hostname.endsWith('.vercel.app');

const root = createRoot(document.getElementById('root')!);

// Offline page for the installed app (Android / Google Play). The worker caches
// nothing but that page, so the app itself always loads fresh from the network.
if (import.meta.env.PROD && APP_BASE === '/' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* the site works without it */ });
  });
}
if (import.meta.env.DEV && window.location.pathname.endsWith('/__states')) {
  // Development-only gallery of every system state (removed from production builds).
  const StatesGallery = lazy(() => import('./system/StatesGallery'));
  root.render(<Suspense fallback={null}><StatesGallery /></Suspense>);
} else if (route.kind === 'developer') {
  // Developer command center: its own screen with only the sign-in provider.
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <AuthProvider>
          <Suspense fallback={null}>
            <CommandCenterRoute base={APP_BASE} />
          </Suspense>
        </AuthProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
} else if (route.kind === 'system') {
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <Suspense fallback={null}>
          <SystemRoute state={route.state} base={APP_BASE} />
        </Suspense>
      </ErrorBoundary>
    </StrictMode>,
  );
} else root.render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <NotificationProvider>
          <RoomProvider>
            <SettingsProvider>
              <I18nextProvider i18n={i18n}>
                {import.meta.env.DEV && <DevCrash />}
                {/* Animations stand down for people who ask their device for reduced motion */}
                <MotionConfig reducedMotion="user">
                  <PlatformProvider>
                    <LockProvider>
                      <AccountGate>
                        <App />
                      </AccountGate>
                    </LockProvider>
                  </PlatformProvider>
                </MotionConfig>
                <Toaster richColors position="top-center" expand={true} />
                {ON_VERCEL && <Analytics />}
              </I18nextProvider>
            </SettingsProvider>
          </RoomProvider>
        </NotificationProvider>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
);
