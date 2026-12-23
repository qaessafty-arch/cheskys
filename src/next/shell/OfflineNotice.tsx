import { useEffect, useState } from 'react';

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const read = () => setOnline(navigator.onLine);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => { window.removeEventListener('online', read); window.removeEventListener('offline', read); };
  }, []);
  return online;
}

export function OfflineNotice() {
  if (useOnline()) return null;
  return (
    <p role="alert" className="border-b border-warning bg-surface-raised px-4 py-2 text-sm text-warning">
      You are offline. Online play and account actions work again when the connection returns.
    </p>
  );
}
