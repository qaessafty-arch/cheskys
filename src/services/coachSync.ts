/**
 * Keeps the coach's records on the player's account, so exercise progress and logged
 * mistakes follow them to other devices. Each sync reads the account copy, joins it with
 * this device's copy (nothing is dropped from either side), and writes back whichever side
 * was missing something. Guests and offline play stay on the device, as before.
 */
import { doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db, safeSetDoc } from '../utils/firebase';
import { COACH_MERGED_EVENT, COACH_SAVED_EVENT, loadMemory, saveMemory } from './coachMemory';
import { loadMistakes, saveMistakes } from '../coach/mistakeLog';
import { mergeMemory, mergeMistakes, readMemory, readMistakes, sameJson } from '../coach/coachMerge';

const DEBOUNCE_MS = 4000;

export async function syncCoachOnce(uid: string): Promise<{ pulled: boolean; pushed: boolean }> {
  const memRef = doc(db, `users/${uid}/coach/memory`);
  const misRef = doc(db, `users/${uid}/coach/mistakes`);
  const [memSnap, misSnap] = await Promise.all([getDoc(memRef), getDoc(misRef)]);
  const cloudMem = readMemory(memSnap.exists() ? memSnap.data() : null);
  const cloudMis = readMistakes(misSnap.exists() ? misSnap.data()?.items : null);
  const localMem = loadMemory(uid);
  const localMis = loadMistakes(uid);
  const mem = mergeMemory(localMem, cloudMem);
  const mis = mergeMistakes(localMis, cloudMis);

  let pulled = false, pushed = false;
  if (!sameJson(mem, localMem)) { saveMemory(uid, mem, { quiet: true }); pulled = true; }
  if (!sameJson(mis, localMis)) { saveMistakes(uid, mis, { quiet: true }); pulled = true; }
  // Show what arrived before uploading: a slow or lost connection must not hold it back.
  if (pulled && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(COACH_MERGED_EVENT, { detail: { accountId: uid } }));
  const writes: Promise<void>[] = [];
  if (!sameJson(mem, cloudMem)) writes.push(safeSetDoc(memRef, { ...mem, updatedAt: serverTimestamp() }));
  if (!sameJson(mis, cloudMis)) writes.push(safeSetDoc(misRef, { items: mis, updatedAt: serverTimestamp() }));
  if (writes.length) { await Promise.all(writes); pushed = true; }
  return { pulled, pushed };
}

/** Syncs now, then again a few seconds after each change on this device. Returns a stop function. */
export function startCoachSync(uid: string): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false, again = false, stopped = false;
  const run = async () => {
    if (stopped) return;
    if (running) { again = true; return; }
    running = true;
    try { await syncCoachOnce(uid); } catch (err: any) { console.warn('Coach sync skipped:', err?.message ?? err); }
    running = false;
    if (again) { again = false; schedule(); }
  };
  const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(run, DEBOUNCE_MS); };
  const onSaved = (e: Event) => { if ((e as CustomEvent).detail?.accountId === uid) schedule(); };
  window.addEventListener(COACH_SAVED_EVENT, onSaved);
  const onOnline = () => schedule();
  window.addEventListener('online', onOnline);
  void run();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    window.removeEventListener(COACH_SAVED_EVENT, onSaved);
    window.removeEventListener('online', onOnline);
  };
}
