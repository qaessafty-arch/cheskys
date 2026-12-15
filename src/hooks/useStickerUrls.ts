import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { subscribeConfig } from '../system/configFeed';

/**
 * The sticker list is one document that changes rarely. Every screen that shows it shares
 * one live listener, so opening the picker and the manager together does not double the reads.
 */
type Snapshot = { urls: string[]; loading: boolean; error: string | null };

let snapshot: Snapshot = { urls: [], loading: true, error: null };
const subscribers = new Set<(s: Snapshot) => void>();
let unsubscribeFirestore: (() => void) | null = null;

function publish(next: Snapshot) {
  snapshot = next;
  subscribers.forEach(fn => fn(snapshot));
}

function ensureListener() {
  if (unsubscribeFirestore) return;
  unsubscribeFirestore = subscribeConfig(
    'stickers',
    data => publish({ urls: Array.isArray(data?.urls) ? (data!.urls as string[]) : [], loading: false, error: null }),
    () => onSnapshot(
      doc(db, 'system_configs', 'stickers'),
      docSnap => {
        publish({ urls: docSnap.exists() ? docSnap.data().urls || [] : [], loading: false, error: null });
      },
      err => {
        console.error(err);
        publish({ urls: snapshot.urls, loading: false, error: 'Failed to load stickers' });
      },
    ),
  );
}

export function useStickerUrls(): Snapshot {
  const [state, setState] = useState<Snapshot>(snapshot);

  useEffect(() => {
    subscribers.add(setState);
    ensureListener();
    setState(snapshot);
    return () => {
      subscribers.delete(setState);
      // Stop the listener once nobody is showing stickers.
      if (subscribers.size === 0 && unsubscribeFirestore) {
        unsubscribeFirestore();
        unsubscribeFirestore = null;
      }
    };
  }, []);

  return state;
}
