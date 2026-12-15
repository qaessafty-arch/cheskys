/**
 * Reporting a player. A signed-in player sends a reason from a fixed list and an optional note;
 * the server stores it with staff's moderation records (moderation_events, staff-only), where the
 * Command Center lists it. One report per player pair per day: sending again changes nothing.
 * A report decides nothing by itself: staff read it and act.
 */
export const REPORT_REASONS = {
  cheating: 'Cheating or engine use',
  abuse: 'Abusive or hateful behaviour',
  name: 'Offensive name or profile',
  stalling: 'Stalling or leaving games',
  spam: 'Spam or scams',
  other: 'Something else',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

const UID = /^[A-Za-z0-9_-]{6,128}$/;
const NOTE_MAX = 500;

export type ReportCheck =
  | { ok: true; reason: ReportReason; note: string }
  | { ok: false; status: 400 | 401 | 403; error: string };

export function checkReport(input: { reporterUid: string | null; reporterIsGuest: boolean; targetUid: string; body: unknown }): ReportCheck {
  if (!input.reporterUid) return { ok: false, status: 401, error: 'Sign in to report a player.' };
  if (input.reporterIsGuest) return { ok: false, status: 403, error: 'Guest accounts cannot send reports. Sign in with an account.' };
  if (!UID.test(input.targetUid)) return { ok: false, status: 400, error: 'Invalid player.' };
  if (input.targetUid === input.reporterUid) return { ok: false, status: 400, error: 'You cannot report yourself.' };
  const b = (input.body && typeof input.body === 'object' ? input.body : {}) as { reason?: unknown; note?: unknown };
  if (typeof b.reason !== 'string' || !Object.prototype.hasOwnProperty.call(REPORT_REASONS, b.reason)) {
    return { ok: false, status: 400, error: 'Choose a reason.' };
  }
  const note = typeof b.note === 'string' ? b.note.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, NOTE_MAX) : '';
  return { ok: true, reason: b.reason as ReportReason, note };
}

/** The moderation record id: one per reporter, target and UTC day. */
export const reportId = (reporterUid: string, targetUid: string, now: Date) =>
  `report_${now.toISOString().slice(0, 10)}_${reporterUid}_${targetUid}`.slice(0, 400);

export function reportRecord(reporterUid: string, targetUid: string, reason: ReportReason, note: string) {
  return {
    action: 'report' as const,
    targetUid,
    actorUid: reporterUid,
    reasonId: reason,
    reason: note ? `${REPORT_REASONS[reason]}: ${note}` : REPORT_REASONS[reason],
  };
}
