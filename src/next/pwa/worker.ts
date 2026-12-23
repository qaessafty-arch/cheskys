import { useSyncExternalStore } from 'react';

/** A newer version is on this device and waits for the player to say when. */
let ready = false;
let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();
const setReady = (w: ServiceWorker | null) => { waiting = w; ready = true; listeners.forEach(l => l()); };

const CHECK_EVERY = 60 * 60 * 1000;

/** Only in a real build: a kept copy would get in the way while developing. */
export function startWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  // The first worker takes over a page that already runs its version; any later one is an update.
  let first = !sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (first) { first = false; return; }
    if (asked) window.location.reload();
    // Updated from another tab: this page keeps running until the player reloads it.
    else setReady(null);
  });
  sw.register('/next/sw.js', { scope: '/next/' }).then(reg => {
    const offer = () => { if (reg.waiting && sw.controller) setReady(reg.waiting); };
    offer();
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      next?.addEventListener('statechange', () => { if (next.state === 'installed') offer(); });
    });
    const look = () => { if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => { /* tried again later */ }); };
    document.addEventListener('visibilitychange', look);
    setInterval(look, CHECK_EVERY);
  }).catch(() => { /* 2.0 works without it, only not offline */ });
}

let asked = false;
export function applyUpdate(): void {
  asked = true;
  if (waiting && waiting.state === 'installed') waiting.postMessage('update');
  else window.location.reload();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useUpdateReady = (): boolean => useSyncExternalStore(subscribe, () => ready);

// ---- Install ----

interface InstallPrompt extends Event { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> }
let offer: InstallPrompt | null = null;
const setOffer = (e: InstallPrompt | null) => { offer = e; listeners.forEach(l => l()); };

/** The browser says once, early, that the app can be installed. */
export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); setOffer(e as InstallPrompt); });
  window.addEventListener('appinstalled', () => setOffer(null));
}

export async function install(): Promise<void> {
  const e = offer;
  setOffer(null); // The browser lets each offer be used once.
  await e?.prompt();
}

/** `button`: this browser can ask. `share`: an iPhone or iPad, where it is done from the Share menu. */
export function useInstall(): 'button' | 'share' | null {
  const can = useSyncExternalStore(subscribe, () => !!offer);
  if (can) return 'button';
  const installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return apple && !installed ? 'share' : null;
}
