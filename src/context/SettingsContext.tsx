import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { AppSettings, CustomBackgroundConfig } from '../types/chess';
import { useAuth } from './AuthContext';
import { doc } from 'firebase/firestore';
import { db, safeUpdateDoc } from '../utils/firebase';

const SETTINGS_SAVE_DELAY_MS = 1500;
import {
  getSavedCustomBackground,
  saveCustomBackground,
  applyCustomBackgroundToDOM,
  DEFAULT_CUSTOM_BG,
} from '../utils/themePresets';
import { resolveTheme, stampThemeChange } from '../themes/persistence';
import { commitTheme, restoreTheme } from '../themes/resolver';
import { isLookLocked, keepLook, useLookLocked } from '../themes/lookLock';

interface SettingsContextType {
  settings: AppSettings;
  updateSettings: (update: Partial<AppSettings> | ((prev: AppSettings) => AppSettings)) => void;
  customBackground: CustomBackgroundConfig;
  setCustomBackground: (bg: CustomBackgroundConfig) => void;
  resetCustomBackground: () => void;
}

const LOCAL_STORAGE_KEY_SETTINGS = 'chess_settings';

const DEFAULT_SETTINGS: AppSettings = {
  sound: true,
  volume: 0.7,
  showLegalMoves: true,
  autoQueen: false,
  flipBoard: false,
  whiteBottom: false,
  premoveEnabled: true,
  boardTheme: 'cobalt',
  pieceTheme: 'obsidian',
  brandMigrated: 2,
  showCoordinates: true,
  highlightLastMove: true,
  showEvalBar: true,
  showMoveArrows: true,
  showTerritory: false,
  showWeather: false,
  customBackground: DEFAULT_CUSTOM_BG,
};

/**
 * Settings saved under an earlier default look still carry its board and pieces. They move to the
 * current ones once; a board or set someone chose is kept.
 */
function withBrandDefaults(s: AppSettings): AppSettings {
  if ((s.brandMigrated ?? 0) >= 2) return s;
  const untouched = (s.boardTheme === 'peshmerga' && s.pieceTheme === 'classic') || (s.boardTheme === 'obsidian-blue' && s.pieceTheme === 'obsidian');
  return { ...s, ...(untouched && { boardTheme: DEFAULT_SETTINGS.boardTheme, pieceTheme: DEFAULT_SETTINGS.pieceTheme }), brandMigrated: 2 };
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export const SettingsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, profile } = useAuth();
  const lookLocked = useLookLocked();

  // Initialize settings from localStorage or defaults
  const [settings, setSettingsState] = useState<AppSettings>(() => {
    if (typeof window === 'undefined') return DEFAULT_SETTINGS;
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY_SETTINGS);
      if (raw) {
        const saved = JSON.parse(raw);
        return withBrandDefaults({ ...DEFAULT_SETTINGS, ...saved, brandMigrated: saved.brandMigrated });
      }
    } catch (e) {
      console.warn('Could not read settings from localStorage:', e);
    }
    return DEFAULT_SETTINGS;
  });

  // Visual effects intensity: a page-level switch the stylesheets read (data-fx)
  useEffect(() => {
    document.documentElement.setAttribute('data-fx', settings.fxIntensity ?? 'subtle');
  }, [settings.fxIntensity]);

  // Initialize custom background
  const [customBackground, setCustomBgState] = useState<CustomBackgroundConfig>(() => {
    return getSavedCustomBackground();
  });

  // Apply custom background on initial mount
  useEffect(() => {
    applyCustomBackgroundToDOM(customBackground);
  }, []);

  // Sync settings & background from remote user profile on login if present
  useEffect(() => {
    if (!profile) return;
    const remoteBg = (profile as any).customBackground;
    const remoteSettings = (profile as any).settings;

    if (remoteBg && typeof remoteBg === 'object') {
      setCustomBgState(remoteBg);
      saveCustomBackground(remoteBg);
    }

    if (remoteSettings && typeof remoteSettings === 'object') {
      setSettingsState(prev => {
        // Judge the saved settings on their own: the local defaults already carry the new board
        const { uiThemeId: _rt, uiThemeAt: _ra, ...remoteRest } = remoteSettings as AppSettings;
        const merged = { ...prev, ...withBrandDefaults(remoteRest as AppSettings) };
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY_SETTINGS, JSON.stringify(merged));
        } catch {}
        return merged;
      });
    }
  }, [profile?.uid]);

  // The theme is resolved on its own, newest choice wins. It also reacts when the account's
  // theme changes while this device is open, so another device's switch arrives without a reload.
  const remoteTheme = (profile as any)?.settings as { uiThemeId?: string; uiThemeAt?: number } | undefined;
  useEffect(() => {
    // During a game the look stays; another device's change arrives when the game is over.
    if (!remoteTheme?.uiThemeId || lookLocked) return;
    setSettingsState(prev => {
      const winner = resolveTheme(
        { id: prev.uiThemeId, at: prev.uiThemeAt },
        { id: remoteTheme.uiThemeId, at: remoteTheme.uiThemeAt }
      );
      if (winner === 'local') {
        // The account is behind this device: send ours up so both converge
        if (user?.uid && prev.uiThemeId && prev.uiThemeId !== remoteTheme.uiThemeId && (prev.uiThemeAt ?? 0) > (remoteTheme.uiThemeAt ?? 0)) {
          safeUpdateDoc(doc(db, 'users', user.uid), { settings: prev }).catch(() => {});
        }
        return prev;
      }
      if (remoteTheme.uiThemeId === prev.uiThemeId) return prev;
      const next = { ...prev, uiThemeId: remoteTheme.uiThemeId, uiThemeAt: remoteTheme.uiThemeAt };
      try {
        commitTheme(remoteTheme.uiThemeId!);
        localStorage.setItem(LOCAL_STORAGE_KEY_SETTINGS, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [remoteTheme?.uiThemeId, remoteTheme?.uiThemeAt, user?.uid, lookLocked]);

  const pendingSettings = React.useRef<{ uid: string; settings: AppSettings } | null>(null);
  const settingsTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushSettings = useCallback(() => {
    settingsTimer.current = null;
    const p = pendingSettings.current;
    pendingSettings.current = null;
    if (p) safeUpdateDoc(doc(db, 'users', p.uid), { settings: p.settings }).catch(() => {});
  }, []);
  // Nothing is lost when the tab is hidden or closed before the delay ends
  useEffect(() => {
    const flushNow = () => { if (settingsTimer.current) { clearTimeout(settingsTimer.current); flushSettings(); } };
    const onHide = () => { if (document.hidden) flushNow(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushNow);
    return () => { flushNow(); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flushNow); };
  }, [flushSettings, user?.uid]);

  // Update Settings Handler. Accepts a patch or an updater that receives the latest
  // settings, so several updates in one event (e.g. theme + board) don't overwrite each other.
  const updateSettings = useCallback(
    (update: Partial<AppSettings> | ((prev: AppSettings) => AppSettings)) => {
      setSettingsState(prev => {
        const patch = stampThemeChange(prev, typeof update === 'function' ? update(prev) : update);
        const next = isLookLocked() ? keepLook(prev, { ...prev, ...patch }) : { ...prev, ...patch };
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY_SETTINGS, JSON.stringify(next));
        } catch (e) {
          console.warn('Could not save settings to localStorage:', e);
        }

        // Sync to Firestore if authenticated, once changes settle: a slider drag is one
        // write, not dozens (each write is also re-read by every listener on the profile)
        if (user?.uid) {
          pendingSettings.current = { uid: user.uid, settings: next };
          if (settingsTimer.current) clearTimeout(settingsTimer.current);
          settingsTimer.current = setTimeout(flushSettings, SETTINGS_SAVE_DELAY_MS);
        }

        return next;
      });
    },
    [user?.uid]
  );

  // Set Custom Background Handler
  const setCustomBackground = useCallback(
    (newBg: CustomBackgroundConfig) => {
      if (isLookLocked()) return;
      setCustomBgState(newBg);
      saveCustomBackground(newBg);

      // Keep settings object in sync
      updateSettings({ customBackground: newBg });

      // The background travels inside settings (saved above, after changes settle)
    },
    [updateSettings, user?.uid]
  );

  // Reset to default
  const resetCustomBackground = useCallback(() => {
    setCustomBackground(DEFAULT_CUSTOM_BG);
    restoreTheme();
  }, [setCustomBackground]);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        updateSettings,
        customBackground,
        setCustomBackground,
        resetCustomBackground,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

/**
 * Shows a part of the app (a shop preview) with some settings changed, without saving or
 * changing the player's real settings: updates made inside it are ignored.
 */
export const PreviewSettingsProvider: React.FC<{ overrides: Partial<AppSettings>; children: ReactNode }> = ({ overrides, children }) => {
  const parent = useContext(SettingsContext);
  if (!parent) return <>{children}</>;
  const noop = () => {};
  return (
    <SettingsContext.Provider value={{ ...parent, settings: { ...parent.settings, ...overrides }, updateSettings: noop, setCustomBackground: noop, resetCustomBackground: noop }}>
      {children}
    </SettingsContext.Provider>
  );
};

/** The settings when a provider is mounted, else undefined (for components also used standalone). */
export const useOptionalSettings = () => useContext(SettingsContext)?.settings;

export const useSettings = (): SettingsContextType => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};
