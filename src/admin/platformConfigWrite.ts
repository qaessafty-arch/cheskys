import { reviveTimestamps, showSaved } from '../system/configFeed';
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { auditedBatch, type Actor } from './audit';
import { diffConfig, parsePlatformConfig, stripMeta, validateConfigBody, type ConfigBody, type PlatformConfig } from './platformConfig';

/* Writing and history of the platform configuration (staff only; kept out of the
 * app's startup code, which only reads the configuration). */

/**
 * Saves a new version: config, history entry and audit entry in one batch. The
 * rules check the version number, so two people saving at once cannot overwrite
 * each other; the second save fails and must be redone on the newer version.
 */
export async function savePlatformConfig(
  actor: Actor,
  current: PlatformConfig,
  body: ConfigBody,
  opts: { reason: string; action?: string; category?: 'config' | 'emergency' | 'backup'; emergency?: PlatformConfig['emergency'] },
): Promise<number> {
  const problems = validateConfigBody(body);
  if (problems.length) throw Object.assign(new Error(problems.join(' ')), { code: 'invalid' });
  const version = current.version + 1;
  const emergency = opts.emergency ?? current.emergency;
  const changes = diffConfig(stripMeta(current), body);
  await auditedBatch(actor, {
    action: opts.action || 'config.save',
    category: opts.category || 'config',
    target: 'system_configs/platform',
    targetLabel: `Platform configuration v${version}`,
    reason: opts.reason,
    before: { version: current.version, ...stripMeta(current), emergencyActive: current.emergency.active },
    after: { version, ...body, emergencyActive: emergency.active },
    details: { changes },
  }, (batch, auditId) => {
    batch.set(doc(db, 'system_configs', 'platform'), {
      version, ...body,
      emergency: { active: emergency.active, since: emergency.since, restore: emergency.restore },
      updatedAt: serverTimestamp(), updatedBy: actor.uid, auditId, reason: opts.reason.slice(0, 500),
    });
    batch.set(doc(db, 'config_history', String(version)), {
      version, config: { ...body, emergency: { active: emergency.active } }, changes,
      savedBy: actor.uid, savedByEmail: actor.email, savedAt: serverTimestamp(), reason: opts.reason.slice(0, 500), auditId,
    });
  });
  showSaved('platform', reviveTimestamps({
    version, ...body, emergency: { active: emergency.active, since: emergency.since, restore: emergency.restore },
    updatedAt: { __ts: Date.now() }, updatedBy: actor.uid, reason: opts.reason.slice(0, 500),
  }) as Record<string, unknown>);
  return version;
}

export interface ConfigVersion {
  version: number;
  body: ConfigBody;
  emergencyActive: boolean;
  changes: string[];
  savedBy: string;
  savedByEmail: string;
  savedAt: Date | null;
  reason: string;
}

export async function listConfigHistory(max = 50): Promise<ConfigVersion[]> {
  const snap = await getDocs(query(collection(db, 'config_history'), orderBy('version', 'desc'), limit(max)));
  return snap.docs.map(d => {
    const x = d.data();
    const parsed = parsePlatformConfig({ ...x.config, version: x.version });
    return {
      version: x.version, body: stripMeta(parsed), emergencyActive: x.config?.emergency?.active === true,
      changes: Array.isArray(x.changes) ? x.changes : [], savedBy: x.savedBy, savedByEmail: x.savedByEmail || '',
      savedAt: x.savedAt?.toDate?.() ?? null, reason: x.reason || '',
    };
  });
}

