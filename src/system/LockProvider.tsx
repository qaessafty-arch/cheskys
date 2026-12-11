import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useStaffActor } from '../admin/useStaffActor';
import {
  EMPTY_LOCKS, blockingTarget, canOpen, lockView, subscribeGrants, subscribeLocks,
  type LockConfig, type LockTarget, type LockView, type Viewer,
} from '../admin/chainLocks';
import type { GameMode } from '../types/chess';

/**
 * Chain locks for this visitor: the live lock config (system_configs/locks), the targets
 * granted to them (lock_grants/{uid}) and their staff role. Features the game server runs
 * are checked there too (server/security/chainLocks.ts); screens that run in the browser
 * are closed here.
 */
export interface LockState {
  config: LockConfig;
  viewer: Viewer;
  /** True until the viewer's role and grants are known; locked screens wait rather than flash. */
  loading: boolean;
  view: (targetId: string) => LockView;
  canOpen: (targetId: string) => boolean;
  blocking: (mode: GameMode) => LockTarget | null;
}

const NOBODY: Viewer = { role: null, grants: [] };
const OPEN: LockState = {
  config: EMPTY_LOCKS, viewer: NOBODY, loading: false,
  view: () => 'open', canOpen: () => true, blocking: () => null,
};
const LockContext = createContext<LockState>(OPEN);

export const LockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { role, loading: roleLoading } = useStaffActor();
  const [config, setConfig] = useState<LockConfig>(EMPTY_LOCKS);
  const [grants, setGrants] = useState<{ uid: string | null; targets: string[] }>({ uid: null, targets: [] });

  useEffect(() => subscribeLocks(setConfig), []);
  useEffect(() => {
    if (!user) { setGrants({ uid: null, targets: [] }); return; }
    return subscribeGrants(user.uid, targets => setGrants({ uid: user.uid, targets }));
  }, [user?.uid]);

  const value = useMemo<LockState>(() => {
    const viewer: Viewer = { role, grants: user && grants.uid === user.uid ? grants.targets : [] };
    const anyLocked = Object.values(config.targets).some(t => t.locked);
    const loading = anyLocked && !!user && (roleLoading || grants.uid !== user.uid);
    return {
      config, viewer, loading,
      view: id => lockView(config, id, viewer),
      canOpen: id => canOpen(config, id, viewer),
      blocking: mode => blockingTarget(config, mode, viewer),
    };
  }, [config, role, roleLoading, grants, user?.uid]);

  return <LockContext.Provider value={value}>{children}</LockContext.Provider>;
};

export const useLocks = () => useContext(LockContext);
