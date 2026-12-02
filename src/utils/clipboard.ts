import { toast } from 'sonner';

/**
 * Copies text and never throws. navigator.clipboard.writeText rejects when the
 * browser denies permission (embedded webviews, some phones, an unfocused page);
 * the old execCommand('copy') path still works in many of those, so it is tried
 * next. If both fail the player is told, instead of an uncaught error and a
 * "Copied" label for nothing.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (ok) return true;
  } catch {
    // both paths failed
  }
  toast.error("Couldn't copy. Select the text and copy it manually.");
  return false;
}
