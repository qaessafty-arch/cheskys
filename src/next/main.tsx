import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AuthProvider } from '../context/AuthContext';
import { App } from './App';
import { listenForInstall, startWorker } from './pwa/worker';
import { wearAgain } from './look/look';
import './design/tokens.css';

wearAgain();
listenForInstall();
startWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <I18nextProvider i18n={i18n}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </I18nextProvider>
    </ErrorBoundary>
  </StrictMode>,
);
