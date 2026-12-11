import assert from 'node:assert/strict';
import { validateLiveFeedback } from './liveFeedback';

const base = { category: 'bug', title: 'Board freezes', message: 'It hangs after e4', rating: 0 };

// Guests: filed under their guest id, or 'guest' when they send none.
{
  const r = validateLiveFeedback(base, null);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.doc.userId, 'guest');
}
{
  const r = validateLiveFeedback({ ...base, userId: 'guest_abc-12' }, null);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.doc.userId, 'guest_abc-12');
}
// A guest cannot claim a real account id.
assert.equal(validateLiveFeedback({ ...base, userId: 'someone-else' }, null).ok, false);

// Signed-in: filed under the session uid, whatever the body says.
{
  const r = validateLiveFeedback({ ...base, userId: 'victim', userEmail: 'me@example.com' }, 'alice');
  assert.equal(r.ok, true);
  if (r.ok) { assert.equal(r.doc.userId, 'alice'); assert.equal(r.doc.userEmail, 'me@example.com'); }
}
// Guests never store an email.
{
  const r = validateLiveFeedback({ ...base, userEmail: 'x@example.com' }, null);
  if (r.ok) assert.equal(r.doc.userEmail, null);
}

// Bounds and categories.
assert.equal(validateLiveFeedback({ ...base, category: 'spam' }, null).ok, false);
assert.equal(validateLiveFeedback({ ...base, rating: 9 }, null).ok, false);
assert.equal(validateLiveFeedback({ ...base, title: '   ' }, null).ok, false);
assert.equal(validateLiveFeedback({ ...base, message: '' }, null).ok, false);
assert.equal(validateLiveFeedback(null, null).ok, false);
assert.equal(validateLiveFeedback([], null).ok, false);
{
  const r = validateLiveFeedback({ ...base, message: 'x'.repeat(9000) }, null);
  if (r.ok) assert.equal(r.doc.message.length, 5000);
}

// Only whitelisted fields are copied: a smuggled status or createdAt is dropped.
{
  const r = validateLiveFeedback({ ...base, status: 'resolved', createdAt: 1, role: 'developer' }, 'alice');
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.doc.status, 'pending');
    assert.equal('createdAt' in r.doc, false);
    assert.equal('role' in r.doc, false);
  }
}

console.log('liveFeedback tests passed');
