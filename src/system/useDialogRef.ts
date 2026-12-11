import { useCallback, useRef } from 'react';

/**
 * Dialog behaviour for any overlay, attached with a ref:
 *
 *   const dialogRef = useDialogRef(onClose);
 *   <div ref={dialogRef} className="fixed inset-0 ...">…</div>
 *
 * While the element is mounted it is announced as a modal dialog (role, aria-modal, and a
 * label taken from its first heading unless it already has one), focus moves into it and
 * stays inside it on Tab, Escape closes it, and focus goes back where it was when it closes.
 *
 * Open dialogs form a stack: Escape closes only the one on top, and nothing underneath (the
 * app's own shortcuts included) sees that key press. Pass `null` for a dialog that must be
 * answered (Escape then does nothing).
 */
interface Entry {
  el: HTMLElement;
  close: () => void;
  restore: HTMLElement | null;
}

const stack: Entry[] = [];
let listening = false;

const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', 'iframe', '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusables(el: HTMLElement): HTMLElement[] {
  return Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    n => !n.hasAttribute('inert') && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden',
  );
}

function onKeyDown(e: KeyboardEvent) {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === 'Escape') {
    // Only the top dialog closes; the app's global Escape handler never sees it.
    e.stopPropagation();
    e.stopImmediatePropagation();
    e.preventDefault();
    top.close();
    return;
  }
  if (e.key !== 'Tab') return;
  const items = focusables(top.el);
  if (items.length === 0) { e.preventDefault(); top.el.focus(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement as HTMLElement | null;
  const inside = !!active && top.el.contains(active);
  if (e.shiftKey && (!inside || active === first || active === top.el)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (!inside || active === last)) { e.preventDefault(); first.focus(); }
}

function onFocusIn(e: FocusEvent) {
  // Focus that escapes the top dialog (a click on the page behind, a script) comes back to it.
  const top = stack[stack.length - 1];
  const target = e.target as Node | null;
  if (!top || !target || top.el.contains(target)) return;
  // Another layer above the dialog (a toast, a portal menu the dialog opened) may hold focus.
  if (target instanceof Element && target.closest('[data-sonner-toaster], [data-dialog-portal]')) return;
  top.el.focus({ preventScroll: true });
}

function ensureListening() {
  if (listening || typeof document === 'undefined') return;
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('focusin', onFocusIn);
  listening = true;
}

function stopListeningIfIdle() {
  if (!listening || stack.length > 0) return;
  document.removeEventListener('keydown', onKeyDown, true);
  document.removeEventListener('focusin', onFocusIn);
  listening = false;
}

let labelSeq = 0;
function label(el: HTMLElement) {
  if (!el.hasAttribute('role')) el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) return;
  const heading = el.querySelector<HTMLElement>('h1, h2, h3, [data-dialog-title]');
  if (heading) {
    if (!heading.id) heading.id = `dlg-title-${++labelSeq}`;
    el.setAttribute('aria-labelledby', heading.id);
  }
}

/** Whether any dialog is open: the app's keyboard shortcuts stay quiet while one is. */
export function isDialogOpen(): boolean {
  return stack.length > 0;
}

export function useDialogRef<T extends HTMLElement = HTMLDivElement>(onClose: (() => void) | null | undefined) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Stable: React attaches it once per mount and calls the cleanup on unmount.
  return useCallback((el: T | null) => {
    if (!el) return;
    const entry: Entry = {
      el,
      close: () => closeRef.current?.(),
      restore: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    };
    label(el);
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.style.outline = el.style.outline || 'none';
    stack.push(entry);
    ensureListening();
    // A field marked autofocus keeps its focus; otherwise the dialog itself takes it.
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      stopListeningIfIdle();
      const back = entry.restore;
      const top = stack[stack.length - 1];
      if (top) { if (!top.el.contains(document.activeElement)) top.el.focus({ preventScroll: true }); }
      else if (back && back.isConnected) back.focus({ preventScroll: true });
    };
  }, []);
}
