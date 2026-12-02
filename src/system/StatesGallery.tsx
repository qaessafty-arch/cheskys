import React, { useState } from 'react';
import { SystemPage } from './SystemPage';
import { SYSTEM_STATES, type SystemStateId } from './states';

/** Development only (/__states): every system state, for design review and screenshots. */
const StatesGallery: React.FC = () => {
  const ids = Object.keys(SYSTEM_STATES) as SystemStateId[];
  const initial = (new URLSearchParams(window.location.search).get('state') as SystemStateId) || ids[0];
  const [id, setId] = useState<SystemStateId>(ids.includes(initial) ? initial : ids[0]);
  const noop = () => {};
  return (
    <div>
      <nav aria-label="States" style={{ position: 'fixed', top: 8, left: 8, right: 8, zIndex: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {ids.map(s => (
          <button key={s} type="button" onClick={() => setId(s)} aria-pressed={s === id}
            style={{ padding: '4px 8px', borderRadius: 8, fontSize: 11, border: '1px solid #444', background: s === id ? '#f5c453' : '#111', color: s === id ? '#111' : '#ddd' }}>
            {s}
          </button>
        ))}
      </nav>
      <SystemPage key={id} state={id} actions={{ home: noop, back: noop, retry: noop, reload: noop, report: noop, 'sign-in': noop, 'sign-out': noop, appeal: noop }} />
    </div>
  );
};

export default StatesGallery;
