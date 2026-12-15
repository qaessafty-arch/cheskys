import { refreshConfig, subscribeConfig } from './configFeed';
import { doc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { db } from '../utils/firebase';

/**
 * Planned maintenance, stored in system_configs/maintenance. Everyone may read it
 * (firestore.rules), only staff may write it. While enabled, players see the
 * maintenance screen; staff see the app with a notice so they can still work.
 */
export interface MaintenanceInfo {
  enabled: boolean;
  message: string | null;
  /** Epoch ms of the announced end, only when staff set a real, future time. */
  endsAt: number | null;
}

export const MAINTENANCE_OFF: MaintenanceInfo = { enabled: false, message: null, endsAt: null };

export function parseMaintenance(data: unknown, now = Date.now()): MaintenanceInfo {
  if (!data || typeof data !== 'object') return MAINTENANCE_OFF;
  const d = data as Record<string, unknown>;
  if (d.enabled !== true) return MAINTENANCE_OFF;
  const message = typeof d.message === 'string' && d.message.trim() ? d.message.trim().slice(0, 500) : null;
  const t = typeof d.endsAt === 'string' ? Date.parse(d.endsAt) : NaN;
  return { enabled: true, message, endsAt: Number.isFinite(t) && t > now ? t : null };
}

/** Live maintenance status; reports "off" if it cannot be read (never locks players out by mistake). */
export function subscribeMaintenance(callback: (info: MaintenanceInfo) => void): () => void {
  return subscribeConfig('maintenance', data => callback(parseMaintenance(data)), () => onSnapshot(
    doc(db, 'system_configs', 'maintenance'),
    snap => callback(parseMaintenance(snap.exists() ? snap.data() : null)),
    () => callback(MAINTENANCE_OFF),
  ));
}

/**
 * Turns maintenance on or off. Super admins only (firestore.rules), and the write
 * carries an audit entry in the same batch.
 */
export async function setMaintenance(
  info: { enabled: boolean; message?: string; endsAt?: string | null },
  actor: import('../admin/audit').Actor,
  reason: string,
  before: MaintenanceInfo | null = null,
) {
  const { auditedBatch } = await import('../admin/audit');
  await auditedBatch(actor, {
    action: info.enabled ? 'maintenance.on' : 'maintenance.off', category: 'config', target: 'system_configs/maintenance',
    targetLabel: 'Maintenance mode', reason, before, after: info,
  }, (batch, auditId) => {
    batch.set(doc(db, 'system_configs', 'maintenance'), {
      enabled: info.enabled,
      message: info.message?.trim() || null,
      endsAt: info.endsAt || null,
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
      auditId,
    });
  });
  refreshConfig('maintenance');
}
