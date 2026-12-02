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

const SystemRoute = lazy(() => import('./system/SystemRoute'));

// Suppress benign Vite dev server HMR websocket connection errors in the sandbox environment
if (typeof window !== 'undefined') {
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
const route = resolveRoute(window.location.pathname, APP_BASE);

const root = createRoot(document.getElementById('root')!);
if (import.meta.env.DEV && window.location.pathname.endsWith('/__states')) {
  // Development-only gallery of every system state (removed from production builds).
  const StatesGallery = lazy(() => import('./system/StatesGallery'));
  root.render(<Suspense fallback={null}><StatesGallery /></Suspense>);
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
                {/* Animations stand down for people who ask their device for reduced motion */}
                <MotionConfig reducedMotion="user">
                  <App />
                </MotionConfig>
                <Toaster richColors position="top-center" expand={true} />
                <Analytics />
              </I18nextProvider>
            </SettingsProvider>
          </RoomProvider>
        </NotificationProvider>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
);
