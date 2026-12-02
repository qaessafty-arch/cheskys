import React, { useEffect } from 'react';
import { applyThemeToDOM, getActiveTheme } from '../utils/themePresets';
import { SystemPage } from './SystemPage';
import { formatRemaining } from './restrictions';
import type { MaintenanceInfo } from './maintenance';

/** Shown to players while staff have maintenance mode on; it lifts live when they turn it off. */
const MaintenanceScreen: React.FC<{ info: MaintenanceInfo }> = ({ info }) => {
  useEffect(() => { try { applyThemeToDOM(getActiveTheme()); } catch { /* fallback colours */ } }, []);
  return (
    <SystemPage
      state="maintenance"
      description={<>
        {info.message ?? "Chesskys is down for planned maintenance. We'll be back shortly."}
        {info.endsAt && <> Expected back in about <strong>{formatRemaining(info.endsAt - Date.now())}</strong>.</>}
        {' '}This page updates by itself when we're back.
      </>}
      actions={{ retry: () => window.location.reload() }}
    />
  );
};

export default MaintenanceScreen;
