import React, { createContext, useContext, useEffect, useState } from 'react';
import { DEFAULT_PLATFORM, subscribePlatform, type PlatformConfig } from '../admin/platformConfig';

/**
 * The live platform configuration (system_configs/platform): one Firestore listener
 * per visitor. If it cannot be read, everything behaves as switched on; the server
 * switches are enforced by firestore.rules either way.
 */
const PlatformContext = createContext<PlatformConfig>(DEFAULT_PLATFORM);

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM);
  useEffect(() => subscribePlatform(setConfig), []);
  return <PlatformContext.Provider value={config}>{children}</PlatformContext.Provider>;
};

export const usePlatform = () => useContext(PlatformContext);
