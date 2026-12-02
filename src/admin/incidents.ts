import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { auditedBatch, type Actor } from './audit';
import type { Severity } from './detectors';

export type IncidentStatus = 'open' | 'mitigating' | 'resolved';

export interface TimelineEntry { at: string; by: string; text: string }
export interface Incident { id: string; title: string; status: IncidentStatus; severity: Severity; timeline: TimelineEntry[]; updatedAt: Date | null; openedAt: string }

export async function listIncidents(max = 30): Promise<Incident[]> {
  const snap = await getDocs(query(collection(db, 'incidents'), orderBy('updatedAt', 'desc'), limit(max)));
  return snap.docs.map(d => ({ ...(d.data() as any), id: d.id, updatedAt: d.data().updatedAt?.toDate?.() ?? null }));
}

/** Opens an incident, or adds to its timeline and changes its status. */
export async function saveIncident(actor: Actor, incident: Omit<Incident, 'updatedAt'> | null, change: { title?: string; severity?: Severity; status: IncidentStatus; note: string }) {
  const id = incident?.id ?? `inc_${Date.now().toString(36)}`;
  const entry: TimelineEntry = { at: new Date().toISOString(), by: actor.email || actor.uid, text: change.note.trim().slice(0, 1000) || `Status: ${change.status}` };
  const timeline = [...(incident?.timeline ?? []), entry].slice(-200);
  const title = (change.title ?? incident?.title ?? 'Incident').slice(0, 200);
  const severity = change.severity ?? incident?.severity ?? 'medium';
  await auditedBatch(actor, {
    action: incident ? `incident.${change.status}` : 'incident.open', category: 'incident', target: `incidents/${id}`, targetLabel: title,
    reason: change.note, before: incident ? { status: incident.status } : null, after: { status: change.status, severity },
  }, (batch, auditId) => {
    batch.set(doc(db, 'incidents', id), {
      title, severity, status: change.status, timeline, openedAt: incident?.openedAt ?? entry.at,
      updatedBy: actor.uid, updatedAt: serverTimestamp(), auditId,
    });
  });
  return id;
}
