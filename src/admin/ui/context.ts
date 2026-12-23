import { createContext, useContext } from 'react';
import type { Actor } from '../audit';
import type { StaffRole, Capability } from '../roles';
import { can } from '../roles';
import type { PlatformConfig } from '../platformConfig';

export type SectionId =
  | 'overview' | 'controls' | 'users' | 'moderation' | 'security' | 'threats' | 'emergency'
  | 'data' | 'backups' | 'infrastructure' | 'api' | 'database' | 'configuration' | 'audit' | 'locks' | 'shop' | 'content' | 'fairplay';

export interface SectionDef { id: SectionId; label: string; group: string; needs: Capability; keywords: string }

export const SECTIONS: SectionDef[] = [
  { id: 'overview', label: 'Overview', group: 'Platform', needs: 'view', keywords: 'dashboard status home' },
  { id: 'controls', label: 'Global Controls', group: 'Platform', needs: 'view', keywords: 'switches matchmaking chat registration panels announcement maintenance' },
  { id: 'content', label: 'Content', group: 'Platform', needs: 'sanction', keywords: 'about us page founder note vision credits social links stickers chat cms' },
  { id: 'shop', label: 'Shop', group: 'Platform', needs: 'sanction', keywords: 'shop store price sale discount featured kuro coins sales revenue purchases grant refund' },
  { id: 'users', label: 'Users', group: 'People', needs: 'view', keywords: 'search player account ban suspend sessions staff roles' },
  { id: 'moderation', label: 'Moderation', group: 'People', needs: 'view', keywords: 'appeals reports investigations warnings' },
  { id: 'security', label: 'Security Center', group: 'Security', needs: 'view', keywords: 'findings review integrity win trading rating' },
  { id: 'fairplay', label: 'Fair Play', group: 'Security', needs: 'moderate', keywords: 'cheating anti cheat engine assistance review flagged games' },
  { id: 'threats', label: 'Threat Detection', group: 'Security', needs: 'view', keywords: 'events feed alerts denied coverage' },
  { id: 'locks', label: 'Chain Security', group: 'Security', needs: 'platform', keywords: 'chain lock locked padlock access grant permission close section panel' },
  { id: 'emergency', label: 'Emergency Response', group: 'Security', needs: 'view', keywords: 'lockdown incident shutdown restore' },
  { id: 'data', label: 'Data & Exports', group: 'Data', needs: 'export', keywords: 'export csv json download checksum' },
  { id: 'backups', label: 'Backups', group: 'Data', needs: 'export', keywords: 'backup restore verify' },
  { id: 'infrastructure', label: 'Infrastructure', group: 'Systems', needs: 'view', keywords: 'health latency services build version' },
  { id: 'api', label: 'API Monitor', group: 'Systems', needs: 'view', keywords: 'api endpoints health' },
  { id: 'database', label: 'Database', group: 'Systems', needs: 'view', keywords: 'firestore collections counts indexes rules' },
  { id: 'configuration', label: 'Configuration', group: 'Systems', needs: 'platform', keywords: 'json versions history rollback thresholds validator' },
  { id: 'audit', label: 'Audit Logs', group: 'Systems', needs: 'view', keywords: 'audit log history actor' },
];

export interface CommandCenterCtx {
  role: StaffRole;
  actor: Actor;
  platform: PlatformConfig;
  platformLoaded: boolean;
  go: (section: SectionId, params?: Record<string, string>) => void;
  params: Record<string, string>;
}

export const CCContext = createContext<CommandCenterCtx | null>(null);

export function useCC(): CommandCenterCtx {
  const v = useContext(CCContext);
  if (!v) throw new Error('useCC outside the command center');
  return v;
}

export function useCan() {
  const { role } = useCC();
  return (cap: Capability) => can(role, cap);
}
