import assert from 'node:assert/strict';
import { RevocationWatch, type Subscribe, type WatchSnapshot } from './revocationWatch';

let pass = 0;
const test = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS', name); };

function fakeWatch() {
  let next: ((s: WatchSnapshot) => void) | null = null;
  let error: ((e: unknown) => void) | null = null;
  let stopped = false;
  const sub: Subscribe = (n, e) => { next = n; error = e; return () => { stopped = true; }; };
  const snap = (rows: Record<string, unknown>) => ({ docs: Object.entries(rows).map(([id, v]) => ({ id, get: (f: string) => (v as any)?.[f] })) });
  return { sub, push: (rows: Record<string, unknown>) => next!(snap(rows)), fail: (e: unknown) => error!(e), stopped: () => stopped };
}
const ts = (ms: number) => ({ toMillis: () => ms });

test('before the first answer, nothing is known (the caller reads directly)', () => {
  const u = fakeWatch(), s = fakeWatch();
  const w = new RevocationWatch(u.sub, s.sub);
  assert.equal(w.sessionsRevokedAtMs('a'), undefined);
  assert.equal(w.sidRevoked('x'), undefined);
});

test('ended sessions and signed-out ids come from the watches', () => {
  const u = fakeWatch(), s = fakeWatch();
  const w = new RevocationWatch(u.sub, s.sub);
  u.push({ a: { sessionsRevokedAt: ts(1000) }, b: { sessionsRevokedAt: '2026-12-15T10:00:00Z' } });
  s.push({ sid1: {} });
  assert.equal(w.sessionsRevokedAtMs('a'), 1000);
  assert.equal(w.sessionsRevokedAtMs('b'), Date.parse('2026-12-15T10:00:00Z'));
  assert.equal(w.sessionsRevokedAtMs('c'), null);
  assert.equal(w.sidRevoked('sid1'), true);
  assert.equal(w.sidRevoked('sid2'), false);
});

test('a later change replaces the earlier picture', () => {
  const u = fakeWatch(), s = fakeWatch();
  const w = new RevocationWatch(u.sub, s.sub);
  u.push({});
  assert.equal(w.sessionsRevokedAtMs('a'), null);
  u.push({ a: { sessionsRevokedAt: ts(5) } });
  assert.equal(w.sessionsRevokedAtMs('a'), 5);
});

test('a sign-out on this server counts before the watch reports it', () => {
  const u = fakeWatch(), s = fakeWatch();
  const w = new RevocationWatch(u.sub, s.sub);
  s.push({});
  w.noteSidRevoked('mine');
  assert.equal(w.sidRevoked('mine'), true);
});

test('a failed watch falls back to direct reads, and says so', () => {
  const u = fakeWatch(), s = fakeWatch();
  const logs: string[] = [];
  const w = new RevocationWatch(u.sub, s.sub, m => logs.push(m));
  u.push({ a: { sessionsRevokedAt: ts(1) } });
  s.push({ x: {} });
  u.fail(new Error('quota'));
  s.fail(new Error('quota'));
  assert.equal(w.sessionsRevokedAtMs('a'), undefined);
  assert.equal(w.sidRevoked('x'), undefined);
  assert.ok(logs.some(l => /reading directly: quota/.test(l)));
});

test('stop ends both watches', () => {
  const u = fakeWatch(), s = fakeWatch();
  new RevocationWatch(u.sub, s.sub).stop();
  assert.ok(u.stopped() && s.stopped());
});

console.log(`revocationWatch: ${pass} passed`);
