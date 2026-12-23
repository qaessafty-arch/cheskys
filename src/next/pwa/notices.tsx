import { Button } from '../design/Button';
import { applyUpdate, install, useInstall, useUpdateReady } from './worker';

export function UpdateNotice() {
  if (!useUpdateReady()) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border-strong bg-surface-raised px-4 py-2 text-sm">
      A new version of Cheskys is ready.
      <Button look="secondary" onClick={applyUpdate}>Update now</Button>
    </div>
  );
}

export function InstallApp() {
  const how = useInstall();
  if (!how) return null;
  return (
    <section aria-label="Install" className="mt-6 flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
      {how === 'button' ? <><span>Keep Cheskys on this device as an app.</span><Button look="secondary" onClick={() => void install()}>Install</Button></>
        : <span>To keep Cheskys as an app, press Share, then Add to Home Screen.</span>}
    </section>
  );
}
