import assert from 'node:assert/strict';
import { ConfigRelay, isRelayedConfig, toJsonSafe, type WatchDoc } from './configRelay';

let pass = 0;
const test = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS', name); };

function fakes() {
  const next = new Map<string, (d: Record<string, unknown> | null) => void>();
  const err = new Map<string, (e: unknown) => void>();
  let stopped = 0;
  const watch: WatchDoc = (name, n, e) => { next.set(name, n); err.set(name, e); return () => { stopped++; }; };
  return { watch, next, err, stopped: () => stopped };
}

test('timestamps become { __ts }, nested too', () => {
  const ts = { toMillis: () => 42 };
  assert.deepEqual(toJsonSafe({ a: ts, b: [ts, 1], c: { d: ts, e: 'x' }, f: null }), { a: { __ts: 42 }, b: [{ __ts: 42 }, 1], c: { d: { __ts: 42 }, e: 'x' }, f: null });
});

test('only the public settings documents are relayed', () => {
  for (const n of ['maintenance', 'platform', 'locks', 'stickers', 'aboutUs']) assert.ok(isRelayedConfig(n));
  for (const n of ['secrets', 'staff', '', null, '../platform']) assert.ok(!isRelayedConfig(n));
});

test('unknown until the first answer; then the data, and changes are announced', () => {
  const f = fakes();
  const changed: string[] = [];
  const r = new ConfigRelay(f.watch, n => changed.push(n));
  assert.equal(r.get('maintenance'), undefined);
  f.next.get('maintenance')!({ enabled: false });
  assert.deepEqual(r.get('maintenance'), { data: { enabled: false } });
  assert.deepEqual(changed, [], 'the first answer is not a change');
  f.next.get('maintenance')!({ enabled: true, message: 'soon' });
  assert.deepEqual(r.get('maintenance'), { data: { enabled: true, message: 'soon' } });
  assert.deepEqual(changed, ['maintenance']);
  f.next.get('stickers')!(null);
  assert.deepEqual(r.get('stickers'), { data: null }, 'a missing document is known to be missing');
});

test('a failed watch makes the document unknown again (browsers read it directly)', () => {
  const f = fakes();
  const logs: string[] = [];
  const r = new ConfigRelay(f.watch, () => {}, m => logs.push(m));
  f.next.get('platform')!({ version: 3 });
  f.err.get('platform')!(new Error('quota'));
  assert.equal(r.get('platform'), undefined);
  assert.ok(logs.some(l => /platform stopped.*quota/.test(l)));
});

test('stop ends every watch', () => {
  const f = fakes();
  new ConfigRelay(f.watch, () => {}).stop();
  assert.equal(f.stopped(), 5);
});

console.log(`configRelay: ${pass} passed`);
