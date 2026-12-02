import React, { useEffect, useState } from 'react';
import { applyThemeToDOM, getActiveTheme } from '../utils/themePresets';
import { SystemPage } from './SystemPage';
import { ReportIssueForm } from './ReportIssueForm';
import { homeHref } from './routes';
import { MAINTENANCE_OFF, subscribeMaintenance, type MaintenanceInfo } from './maintenance';
import { formatRemaining } from './restrictions';
import type { SystemStateId } from './states';

/** Leaves through history when the previous page was ours, otherwise goes home. */
export function goBackOrHome(base: string) {
  let sameOrigin = false;
  try { sameOrigin = !!document.referrer && new URL(document.referrer).origin === window.location.origin; } catch { /* no referrer */ }
  if (sameOrigin && window.history.length > 1) window.history.back();
  else window.location.assign(homeHref(base));
}

/** Renders a dedicated system page (/404, /403, /500, /503, /maintenance, unknown paths). */
export const SystemRoute: React.FC<{ state: SystemStateId; base: string }> = ({ state, base }) => {
  const [reporting, setReporting] = useState(false);
  const [maintenance, setMaintenanceInfo] = useState<MaintenanceInfo>(MAINTENANCE_OFF);

  // These pages render without the app, so they apply the player's saved theme themselves.
  useEffect(() => { try { applyThemeToDOM(getActiveTheme()); } catch { /* defaults from system.css */ } }, []);
  useEffect(() => (state === 'maintenance' ? subscribeMaintenance(setMaintenanceInfo) : undefined), [state]);

  const home = () => window.location.assign(homeHref(base));
  const actions = {
    home,
    back: () => goBackOrHome(base),
    retry: state === 'maintenance' || state === 'unavailable' ? home : () => window.location.reload(),
    report: state === 'server-error' ? () => setReporting(true) : undefined,
  };

  let description: React.ReactNode | undefined;
  if (state === 'maintenance') {
    description = (
      <>
        {maintenance.message ?? "Chesskys is down for planned maintenance. We'll be back shortly."}
        {maintenance.endsAt && <> Expected back in about <strong>{formatRemaining(maintenance.endsAt - Date.now())}</strong>.</>}
        {!maintenance.enabled && <> Maintenance isn't running right now, so you can head back in.</>}
      </>
    );
  }

  return (
    <SystemPage state={state} description={description} actions={actions}>
      {reporting && <ReportIssueForm stateId={state} onDone={() => setReporting(false)} />}
    </SystemPage>
  );
};

export default SystemRoute;
