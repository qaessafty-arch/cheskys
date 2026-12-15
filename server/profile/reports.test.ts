import assert from 'node:assert/strict';
import { checkReport, reportId, reportRecord, REPORT_REASONS } from './reports';

const base = { reporterUid: 'reporter_uid_1', reporterIsGuest: false, targetUid: 'target_uid_1' };
let n = 0;
const ok = (c: boolean, m: string) => { assert.ok(c, m); n++; };

ok(checkReport({ ...base, reporterUid: null, body: { reason: 'abuse' } }).ok === false, 'signed out refused');
const g = checkReport({ ...base, reporterIsGuest: true, body: { reason: 'abuse' } });
ok(g.ok === false && g.status === 403, 'guest refused');
const self = checkReport({ ...base, targetUid: 'reporter_uid_1', body: { reason: 'abuse' } });
ok(self.ok === false && self.status === 400, 'cannot report yourself');
ok(!checkReport({ ...base, body: { reason: 'made_up' } }).ok, 'unknown reason refused');
ok(!checkReport({ ...base, body: { reason: 'toString' } }).ok, 'prototype keys are not reasons');
ok(!checkReport({ ...base, targetUid: '../x', body: { reason: 'abuse' } }).ok, 'bad target id refused');
const good = checkReport({ ...base, body: { reason: 'cheating', note: '  x'.repeat(400) + '\u0007' } });
ok(good.ok && good.note.length <= 500 && !good.note.includes('\u0007'), 'note trimmed, bounded, control characters removed');
const d = new Date('2026-12-15T23:00:00Z');
ok(reportId('a_uid_123', 'b_uid_456', d) === reportId('a_uid_123', 'b_uid_456', new Date('2026-12-15T01:00:00Z')), 'one report per pair per day');
ok(reportId('a_uid_123', 'b_uid_456', d) !== reportId('a_uid_123', 'b_uid_456', new Date('2026-12-16T01:00:00Z')), 'a new day is a new report');
const r = reportRecord('a_uid_123', 'b_uid_456', 'abuse', '');
ok(r.action === 'report' && r.reason === REPORT_REASONS.abuse && r.actorUid === 'a_uid_123', 'record shape');
console.log(`reports: ${n} passed`);
