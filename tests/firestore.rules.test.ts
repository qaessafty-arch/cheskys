/**
 * Security-rules tests for the social features, run against the Firestore emulator:
 *   java -jar cloud-firestore-emulator.jar --host=127.0.0.1 --port=8085   (or firebase emulators:start)
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npx tsx tests/firestore.rules.test.ts
 */
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, getDocs, collection, query, where, orderBy, limit, collectionGroup, deleteField, increment, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore';
// The test contexts return the compat Firestore type; the modular functions accept it at runtime.
type Firestore = any;

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');

let passed = 0;
let failed = 0;
async function check(name: string, run: () => Promise<unknown>) {
  try {
    await run();
    passed++;
  } catch (e: any) {
    failed++;
    console.error(`FAIL ${name}:`, e?.message || e);
  }
}

const google = (uid: string): any => ({ firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com` });
const password = (uid: string): any => ({ firebase: { sign_in_provider: 'password' }, email: `${uid}@example.com` });

async function main() {
  const env: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-chesskys',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
  await env.clearFirestore();

  const alice = env.authenticatedContext('alice', google('alice')).firestore();
  const bob = env.authenticatedContext('bob', google('bob')).firestore();
  const carol = env.authenticatedContext('carol', google('carol')).firestore();
  const newEmailUser = env.authenticatedContext('dave', password('dave')).firestore();
  const profile = (uid: string) => ({ uid, displayName: uid, elo: 800, respectPoints: 100, gamesPlayed: 0, wins: 0 });

  // Sign-up: any registered account (Google, Apple, email, phone) creates its profile; guests cannot.
  const anonGuest = env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } } as any).firestore();
  await check('google user creates profile', () => assertSucceeds(setDoc(doc(alice, 'users/alice'), profile('alice'))));
  await check('bob creates profile', () => assertSucceeds(setDoc(doc(bob, 'users/bob'), profile('bob'))));
  await check('carol creates profile', () => assertSucceeds(setDoc(doc(carol, 'users/carol'), profile('carol'))));
  await check('email sign-up creates profile', () => assertSucceeds(setDoc(doc(newEmailUser, 'users/dave'), profile('dave'))));
  await check('anonymous guest cannot create profile', () => assertFails(setDoc(doc(anonGuest, 'users/anon1'), profile('anon1'))));
  await check('email sign-up cannot start as owner', () => assertFails(setDoc(doc(newEmailUser, 'users/dave2'), { ...profile('dave2'), role: 'owner' })));

  // Joining an open game fills a free seat only; nobody is pushed out of theirs.
  const openGame = { id: 'seat1', hostId: 'alice', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', pgn: '', moves: [], turn: 'w', status: 'waiting', whitePlayer: { uid: 'alice' } };
  const nobody = env.unauthenticatedContext().firestore();
  await check('host opens a game', () => assertSucceeds(setDoc(doc(alice, 'online_matches/seat1'), openGame)));
  await check('a stranger cannot take the host\'s seat', () => assertFails(updateDoc(doc(carol, 'online_matches/seat1'), { hostId: 'carol', whitePlayer: { uid: 'carol' } })));
  await check('a stranger cannot take the host\'s name while joining', () => assertFails(updateDoc(doc(carol, 'online_matches/seat1'), { hostId: 'carol', blackPlayer: { uid: 'carol' } })));
  await check('a signed-out visitor cannot take it either', () => assertFails(updateDoc(doc(nobody, 'online_matches/seat1'), { whitePlayer: { uid: 'guest_thief' } })));
  await check('a player joins the free seat', () => assertSucceeds(updateDoc(doc(bob, 'online_matches/seat1'), { guestId: 'bob', blackPlayer: { uid: 'bob' }, status: 'in_progress' })));

  // Presence heartbeat on your own profile.
  await check('presence update', () => assertSucceeds(updateDoc(doc(alice, 'users/alice'), { presence: { status: 'online', lastSeen: new Date().toISOString() } })));

  // Unique usernames: a profile name needs a matching claim, made in the same batch.
  const claim = (db: Firestore, uid: string, name: string, old?: string) => {
    const b = writeBatch(db);
    b.set(doc(db, `usernames/${name}`), { uid, createdAt: serverTimestamp() });
    b.update(doc(db, `users/${uid}`), { username: name, usernameClaims: increment(1) });
    if (old) b.delete(doc(db, `usernames/${old}`));
    return b.commit();
  };
  await check('username without a claim rejected', () => assertFails(updateDoc(doc(alice, 'users/alice'), { username: 'alice' })));
  await check('alice claims @alice', () => assertSucceeds(claim(alice, 'alice', 'alice')));
  await check('claim alone (profile not pointing at it) rejected', () =>
    assertFails(setDoc(doc(bob, 'usernames/bobby'), { uid: 'bob', createdAt: serverTimestamp() })));
  await check('bob cannot take @alice', () => assertFails(claim(bob, 'bob', 'alice')));
  await check('bob cannot point at alice\'s claim', () => assertFails(updateDoc(doc(bob, 'users/bob'), { username: 'alice' })));
  await check('claim for someone else rejected', () => assertFails((() => {
    const b = writeBatch(bob);
    b.set(doc(bob, 'usernames/bob_x'), { uid: 'carol', createdAt: serverTimestamp() });
    b.update(doc(bob, 'users/bob'), { username: 'bob_x' });
    return b.commit();
  })()));
  await check('bad format rejected', () => assertFails(claim(bob, 'bob', 'Bob!')));
  await check('dot at the end rejected', () => assertFails(claim(bob, 'bob', 'bob.')));
  await check('reserved name rejected', () => assertFails(claim(bob, 'bob', 'admin')));
  await check('bob claims @bob.k', () => assertSucceeds(claim(bob, 'bob', 'bob.k')));
  await check('anyone signed in can check a name', () => assertSucceeds(getDoc(doc(carol, 'usernames/alice'))));
  await check('names cannot be listed', () => assertFails(getDocs(collection(carol, 'usernames'))));
  await check('claims cannot be edited', () => assertFails(updateDoc(doc(alice, 'usernames/alice'), { uid: 'alice' })));
  await check('cannot release the name still in use', () => assertFails(deleteDoc(doc(alice, 'usernames/alice'))));
  await check('cannot delete another player\'s claim', () => assertFails(deleteDoc(doc(carol, 'usernames/alice'))));
  await check('changing name must give the old one back', () => assertFails(claim(alice, 'alice', 'alice2')));
  await check('alice renames to @alice2, releasing @alice', () => assertSucceeds(claim(alice, 'alice', 'alice2', 'alice')));
  await check('released name is free again', () => assertSucceeds(claim(carol, 'carol', 'alice')));
  await check('other profile edits still work with a username', () =>
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { customStatus: 'hi' })));
  // One username and one change: alice has used both, so a third name is refused.
  await check('a third username is refused (one name and one change only)', () => assertFails(claim(alice, 'alice', 'alice3', 'alice2')));
  await check('the claim count cannot be left unchanged on a rename', () => assertFails((() => {
    const b = writeBatch(alice);
    b.set(doc(alice, 'usernames/alice3'), { uid: 'alice', createdAt: serverTimestamp() });
    b.update(doc(alice, 'users/alice'), { username: 'alice3' });
    b.delete(doc(alice, 'usernames/alice2'));
    return b.commit();
  })()));
  await check('the count cannot be lowered to get a change back', () => assertFails(updateDoc(doc(alice, 'users/alice'), { usernameClaims: 1 })));

  // No friendship without an accepted request.
  await check('cannot add self to friends without request', () => assertFails(setDoc(doc(carol, 'users/alice/friends/carol'), { friendUid: 'carol' })));
  await check('cannot add friend to own list without request', () => assertFails(setDoc(doc(carol, 'users/carol/friends/alice'), { friendUid: 'alice' })));

  // Friend requests.
  const req = { fromUserId: 'alice', toUserId: 'bob', status: 'pending', fromUserName: 'alice', createdAt: new Date().toISOString() };
  await check('wrong request id rejected', () => assertFails(setDoc(doc(alice, 'friend_requests/random'), req)));
  await check('request on behalf of someone else rejected', () => assertFails(setDoc(doc(carol, 'friend_requests/alice_bob'), req)));
  await check('request to a non-player rejected', () => assertFails(setDoc(doc(alice, 'friend_requests/alice_ghost'), { ...req, toUserId: 'ghost' })));
  await check('checking a missing request is allowed', () => assertSucceeds(getDoc(doc(alice, 'friend_requests/bob_alice'))));
  await check('alice sends request to bob', () => assertSucceeds(setDoc(doc(alice, 'friend_requests/alice_bob'), req)));
  await check('sender cannot accept own request', () => assertFails(updateDoc(doc(alice, 'friend_requests/alice_bob'), { status: 'accepted' })));
  await check('outsider cannot read request', () => assertFails(getDoc(doc(carol, 'friend_requests/alice_bob'))));
  await check('chat blocked before friendship', () =>
    assertFails(setDoc(doc(alice, 'direct_messages/alice_bob/messages/m0'), { senderId: 'alice', text: 'hi' })));
  await check('bob accepts', () => assertSucceeds(updateDoc(doc(bob, 'friend_requests/alice_bob'), { status: 'accepted' })));
  await check('bob writes his side', () => assertSucceeds(setDoc(doc(bob, 'users/bob/friends/alice'), { friendUid: 'alice' })));
  await check('bob writes alice side', () => assertSucceeds(setDoc(doc(bob, 'users/alice/friends/bob'), { friendUid: 'bob' })));
  await check('outsider still cannot join', () => assertFails(setDoc(doc(carol, 'users/alice/friends/carol'), { friendUid: 'carol' })));

  // Blocking stops new requests.
  await check('carol blocks alice', () => assertSucceeds(setDoc(doc(carol, 'users/carol/blocked/alice'), { uid: 'alice' })));
  await check('blocked user cannot send request', () =>
    assertFails(setDoc(doc(alice, 'friend_requests/alice_carol'), { ...req, toUserId: 'carol' })));

  // Private chat between friends: text, quick chat and voice.
  const chat = 'alice_bob';
  await check('chat meta', () => assertSucceeds(setDoc(doc(alice, `direct_messages/${chat}`), { lastMessage: 'hi', lastMessageTime: 't', senderId: 'alice' }, { merge: true })));
  await check('text message', () => assertSucceeds(setDoc(doc(alice, `direct_messages/${chat}/messages/m1`), { senderId: 'alice', senderName: 'alice', text: 'hello', type: 'text', createdAt: 't' })));
  await check('quick chat', () => assertSucceeds(setDoc(doc(bob, `direct_messages/${chat}/messages/m2`), { senderId: 'bob', senderName: 'bob', text: 'Good game!', type: 'quick', createdAt: 't' })));
  await check('voice message', () => assertSucceeds(setDoc(doc(bob, `direct_messages/${chat}/messages/m3`), { senderId: 'bob', senderName: 'bob', text: '', type: 'voice', audio: 'data:audio/webm;base64,AAAA', audioMs: 1200, createdAt: 't' })));
  await check('oversized voice rejected', () => assertFails(setDoc(doc(bob, `direct_messages/${chat}/messages/m4`), { senderId: 'bob', text: '', type: 'voice', audio: 'x'.repeat(400001), createdAt: 't' })));
  await check('cannot send as someone else', () => assertFails(setDoc(doc(alice, `direct_messages/${chat}/messages/m5`), { senderId: 'bob', text: 'fake', createdAt: 't' })));
  await check('unknown fields rejected', () => assertFails(setDoc(doc(alice, `direct_messages/${chat}/messages/m6`), { senderId: 'alice', text: 'x', isAdmin: true })));
  await check('friend reads chat', () => assertSucceeds(getDocs(collection(bob, `direct_messages/${chat}/messages`))));
  await check('outsider cannot read chat', () => assertFails(getDocs(collection(carol, `direct_messages/${chat}/messages`))));
  await check('outsider cannot post', () => assertFails(setDoc(doc(carol, `direct_messages/${chat}/messages/m7`), { senderId: 'carol', text: 'spam' })));
  await check('typing indicator', () => assertSucceeds(setDoc(doc(bob, `direct_messages/${chat}/typing/bob`), { at: 't' })));
  await check('cannot fake typing for friend', () => assertFails(setDoc(doc(bob, `direct_messages/${chat}/typing/alice`), { at: 't' })));
  await check('read receipt', () => assertSucceeds(setDoc(doc(bob, `direct_messages/${chat}`), { lastRead_bob: 't' }, { merge: true })));
  await check('cannot edit message text', () => assertFails(updateDoc(doc(bob, `direct_messages/${chat}/messages/m1`), { text: 'changed' })));

  // Unfriending: requests first, then both sides; afterwards chat is closed again.
  await check('remove request', () => assertSucceeds(deleteDoc(doc(alice, 'friend_requests/alice_bob'))));
  await check('remove alice side', () => assertSucceeds(deleteDoc(doc(alice, 'users/alice/friends/bob'))));
  await check('remove bob side', () => assertSucceeds(deleteDoc(doc(alice, 'users/bob/friends/alice'))));
  await check('cannot re-add without new request', () => assertFails(setDoc(doc(bob, 'users/bob/friends/alice'), { friendUid: 'alice' })));
  await check('chat closed after unfriend', () => assertFails(setDoc(doc(alice, `direct_messages/${chat}/messages/m8`), { senderId: 'alice', text: 'still there?' })));

  // Admins: staff role 'admin' (granted in the Command Center). Moderation rights, no owner powers.
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'staff/helin'), { uid: 'helin', role: 'admin' }); });
  const admin = env.authenticatedContext('helin', { firebase: { sign_in_provider: 'google.com' }, email: 'staff-admin@example.com', email_verified: true } as any).firestore();
  // The Sky account (SKY_EMAILS) has owner powers, but only with a verified email.
  const skyToken = (verified: boolean): any => ({ firebase: { sign_in_provider: 'google.com' }, email: 'stargirlllhelin@gmail.com', email_verified: verified });
  const sky = env.authenticatedContext('sky1', skyToken(true)).firestore();
  const unverifiedAdmin = env.authenticatedContext('fake', skyToken(false)).firestore();
  await check('anyone can send feedback', () => assertSucceeds(setDoc(doc(alice, 'feedbacks/f1'), { category: 'bug', rating: 3, title: 'Bug', message: 'bug', userId: 'alice', userName: 'alice', status: 'pending', createdAt: serverTimestamp() })));
  await check('admin reads any feedback', () => assertSucceeds(getDoc(doc(admin, 'feedbacks/f1'))));
  await check('admin resolves feedback', () => assertSucceeds(updateDoc(doc(admin, 'feedbacks/f1'), { status: 'resolved' })));
  await check('player cannot read others\' feedback', () => assertFails(getDoc(doc(bob, 'feedbacks/f1'))));
  await check('player cannot resolve feedback', () => assertFails(updateDoc(doc(bob, 'feedbacks/f1'), { status: 'resolved' })));
  await check('unverified Sky email gets no rights', () => assertFails(updateDoc(doc(unverifiedAdmin, 'feedbacks/f1'), { status: 'reviewed' })));
  await check('unverified Sky email cannot start as owner', () => assertFails(setDoc(doc(unverifiedAdmin, 'users/fake'), { ...profile('fake'), role: 'owner' })));
  await check('admin cannot delete feedback (developer only)', () => assertFails(deleteDoc(doc(admin, 'feedbacks/f1'))));
  await check('Sky has owner powers: creates own owner profile', () => assertSucceeds(setDoc(doc(sky, 'users/sky1'), { ...profile('sky1'), role: 'owner' })));
  await check('Sky has owner powers: deletes feedback', () => assertSucceeds(deleteDoc(doc(sky, 'feedbacks/f1'))));
  // The Sky account saves its own Sky profile (name and role) with the name claim, in one batch.
  const skyNew = env.authenticatedContext('sky3', skyToken(true)).firestore();
  await check('Sky account creates its member profile', () => assertSucceeds(setDoc(doc(skyNew, 'users/sky3'), { ...profile('sky3'), role: 'member', badgeNumber: 10 })));
  await check('Sky account saves the Sky name, role and claim in one batch', () => {
    const batch = writeBatch(skyNew);
    batch.set(doc(skyNew, 'usernames/sky'), { uid: 'sky3', createdAt: serverTimestamp() });
    batch.set(doc(skyNew, 'users/sky3'), { username: 'sky', displayName: 'sky', role: 'grandmaster', badgeNumber: 999, updatedAt: serverTimestamp() }, { merge: true });
    return assertSucceeds(batch.commit());
  });
  await check('an ordinary player cannot claim the Sky name', () => {
    const bob2 = env.authenticatedContext('bob2', google('bob2')).firestore();
    return assertFails(setDoc(doc(bob2, 'usernames/sky'), { uid: 'bob2', createdAt: serverTimestamp() }));
  });


  // Account restrictions: staff-only field, enforced on chat, requests, rooms and online play.
  const day = 86400e3;
  const restricted = async (id: string, restriction: any) => env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `users/${id}`), { ...profile(id), restriction });
  });
  const reason = { category: 'fair-play', reason: 'Engine use in rated games', issuedAt: new Date(Date.now() - day).toISOString() };
  await restricted('banned1', { ...reason, type: 'ban', expiresAt: null, expiresAtMs: null });
  await restricted('susp1', { ...reason, type: 'suspension', expiresAt: new Date(Date.now() + 3 * day).toISOString(), expiresAtMs: Date.now() + 3 * day });
  await restricted('expired1', { ...reason, type: 'suspension', expiresAt: new Date(Date.now() - 60e3).toISOString(), expiresAtMs: Date.now() - 60e3 });
  await restricted('warned1', { ...reason, type: 'warning', expiresAt: null, expiresAtMs: null });
  await restricted('lifted1', { ...reason, type: 'ban', expiresAt: null, expiresAtMs: null, appeal: { status: 'accepted' } });
  const as = (id: string) => env.authenticatedContext(id, google(id)).firestore();
  const fr = (from: string) => ({ fromUserId: from, toUserId: 'bob', status: 'pending', fromUserName: from, createdAt: new Date().toISOString() });

  await check('banned: cannot send friend request', () => assertFails(setDoc(doc(as('banned1'), 'friend_requests/banned1_bob'), fr('banned1'))));
  await check('suspended: cannot send friend request', () => assertFails(setDoc(doc(as('susp1'), 'friend_requests/susp1_bob'), fr('susp1'))));
  await check('expired suspension: can send friend request', () => assertSucceeds(setDoc(doc(as('expired1'), 'friend_requests/expired1_bob'), fr('expired1'))));
  await check('warning: can still send friend request', () => assertSucceeds(setDoc(doc(as('warned1'), 'friend_requests/warned1_bob'), fr('warned1'))));
  await check('accepted appeal lifts the ban', () => assertSucceeds(setDoc(doc(as('lifted1'), 'friend_requests/lifted1_bob'), fr('lifted1'))));
  await check('banned: cannot join matchmaking', () => assertFails(setDoc(doc(as('banned1'), 'matchmaking_queue/t1'), { id: 't', player: { uid: 'banned1', displayName: 'banned1', elo: 1200 }, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: 1, lastPing: 1 })));
  await check('player: can join matchmaking', () => assertSucceeds(setDoc(doc(as('warned1'), 'matchmaking_queue/t2'), { id: 't', player: { uid: 'warned1', displayName: 'warned1', elo: 800 }, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: 1, lastPing: 1 })));
  await check('suspended: cannot chat in a match', () => assertFails(setDoc(doc(as('susp1'), 'online_matches/m1/chat/c1'), { senderId: 'susp1', text: 'gg' })));
  // A warned player still plays and chats in their own match (their seat, not their status, decides).
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'online_matches/chat2'), { id: 'chat2', fen: 'start', status: 'in_progress', turn: 'w', whitePlayer: { uid: 'warned1', displayName: 'warned1' }, blackPlayer: { uid: 'pb', displayName: 'B' }, hostId: 'warned1', guestId: 'pb' });
  });
  await check('player: can chat in their own match', () => assertSucceeds(setDoc(doc(as('warned1'), 'online_matches/chat2/chat/c2'), { senderUid: 'warned1', senderName: 'warned1', text: 'gg', type: 'text', timestamp: serverTimestamp() })));
  await check('banned: cannot chat in a room', () => assertFails(setDoc(doc(as('banned1'), 'rooms/r1/chat/c1'), { senderId: 'banned1', text: 'hi' })));
  // Room chat goes through the game server's socket; players never write these documents.
  await check('player: cannot write room chat documents', () => assertFails(setDoc(doc(as('warned1'), 'rooms/r1/chat/c2'), { senderId: 'warned1', text: 'hi' })));
  await check('banned: cannot rename themselves', () => assertFails(updateDoc(doc(as('banned1'), 'users/banned1'), { displayName: 'new name' })));
  await check('banned: presence still updates', () => assertSucceeds(updateDoc(doc(as('banned1'), 'users/banned1'), { presence: { status: 'online', lastSeen: new Date().toISOString() } })));
  await check('banned: can file an appeal', () => assertSucceeds(updateDoc(doc(as('banned1'), 'users/banned1'), { restrictionAppeal: { submittedAt: new Date().toISOString(), message: 'I did not use an engine, please review my games.' } })));
  await check('appeal text is capped', () => assertFails(updateDoc(doc(as('banned1'), 'users/banned1'), { restrictionAppeal: { submittedAt: new Date().toISOString(), message: 'x'.repeat(2001) } })));
  await check('warned: can acknowledge', () => assertSucceeds(updateDoc(doc(as('warned1'), 'users/warned1'), { restrictionAck: reason.issuedAt })));
  await check('banned: cannot lift own ban', () => assertFails(updateDoc(doc(as('banned1'), 'users/banned1'), { restriction: null })));
  await check('player: cannot restrict themselves or edit it', () => assertFails(updateDoc(doc(as('warned1'), 'users/warned1'), { restriction: { ...reason, type: 'warning', reason: 'edited' } })));
  await check('new profile cannot carry a restriction', () => assertFails(setDoc(doc(as('newbie'), 'users/newbie'), { ...profile('newbie'), restriction: { type: 'warning' } })));
  await check('banned: can still send feedback (appeal inbox)', () => assertSucceeds(setDoc(doc(as('banned1'), 'feedbacks/appeal1'), { category: 'general', rating: 0, title: 'Appeal: ban', message: 'appeal', appealFor: '2026-12-01T00:00:00.000Z', userId: 'banned1', userEmail: null, userName: 'banned1', status: 'pending', createdAt: serverTimestamp() })));
  await check('admin cannot restrict without an audit entry', () => assertFails(updateDoc(doc(admin, 'users/bob'), { restriction: { ...reason, type: 'warning', expiresAt: null, expiresAtMs: null } })));
  await check('anyone can read maintenance status', () => assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'system_configs/maintenance'))));
  await check('only staff can set maintenance', () => assertFails(setDoc(doc(as('warned1'), 'system_configs/maintenance'), { enabled: true })));
  await check('admin cannot set maintenance (developer only)', () => assertFails(setDoc(doc(admin, 'system_configs/maintenance'), { enabled: false })));

  /* ---------------- About Us page ---------------- */
  const page = (over: Record<string, unknown> = {}) => ({ appName: 'Cheskys', tagline: 'More than a game', founderNote: 'Hi', visionParagraphs: 'Play',
    credits: 'Us', announcementBanner: '', socialLinks: { github: 'https://github.com/x' }, lastUpdated: '2026-12-02', ...over });
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'users/promoted'), { uid: 'promoted', displayName: 'promoted', role: 'admin' });
    await setDoc(doc(ctx.firestore(), 'users/member1'), { uid: 'member1', displayName: 'member1', role: 'member' });
  });
  await check('anyone reads the About Us page', () => assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'system_configs/aboutUs'))));
  await check('admin account edits About Us', () => assertSucceeds(setDoc(doc(admin, 'system_configs/aboutUs'), page({ updatedBy: 'helin' }))));
  await check('an old profile "admin" title gives no About Us access', () => assertFails(setDoc(doc(as('promoted'), 'system_configs/aboutUs'), page())));
  await check('player cannot edit About Us', () => assertFails(setDoc(doc(as('member1'), 'system_configs/aboutUs'), page())));
  await check('unverified admin email cannot edit About Us', () => assertFails(setDoc(doc(unverifiedAdmin, 'system_configs/aboutUs'), page())));
  await check('About Us rejects unknown fields', () => assertFails(setDoc(doc(admin, 'system_configs/aboutUs'), page({ isDeveloper: true }))));
  await check('About Us rejects over-long text', () => assertFails(setDoc(doc(admin, 'system_configs/aboutUs'), page({ tagline: 'x'.repeat(121) }))));
  await check('About Us rejects a forged editor', () => assertFails(setDoc(doc(admin, 'system_configs/aboutUs'), page({ updatedBy: 'someone-else' }))));
  await check('admin saves chat stickers', () => assertSucceeds(setDoc(doc(admin, 'system_configs/stickers'), { id: 'stickers', urls: ['https://example.com/a.png'], updatedAt: serverTimestamp() })));
  await check('player cannot save chat stickers', () => assertFails(setDoc(doc(as('member1'), 'system_configs/stickers'), { id: 'stickers', urls: [] })));
  await check('stickers reject unknown fields', () => assertFails(setDoc(doc(admin, 'system_configs/stickers'), { id: 'stickers', urls: [], isDeveloper: true })));
  await check('stickers reject a huge list', () => assertFails(setDoc(doc(admin, 'system_configs/stickers'), { id: 'stickers', urls: Array.from({ length: 201 }, (_, i) => `https://e.com/${i}.png`) })));
  await check('staff cannot invent new config documents', () => assertFails(setDoc(doc(admin, 'system_configs/anything'), { x: 1 })));
  await check('profile admin still cannot set maintenance', () => assertFails(setDoc(doc(as('promoted'), 'system_configs/maintenance'), { enabled: true })));

  /* ---------------- Feedback ---------------- */
  const fb = (over: Record<string, unknown> = {}) => ({ category: 'bug', rating: 4, title: 'Board', message: 'It froze', userName: 'Guest',
    userEmail: null, userBadge: 'Guest', status: 'pending', createdAt: serverTimestamp(), userId: 'guest', ...over });
  const anon = env.unauthenticatedContext().firestore();
  await check('guest sends feedback', () => assertSucceeds(setDoc(doc(anon, 'feedbacks/fb-g'), fb())));
  await check('guest with a guest id sends feedback', () => assertSucceeds(setDoc(doc(anon, 'feedbacks/fb-g2'), fb({ userId: 'guest_abc123' }))));
  await check('signed-in player sends feedback as themselves', () => assertSucceeds(setDoc(doc(alice, 'feedbacks/fb-a'), fb({ userId: 'alice' }))));
  await check('feedback cannot be filed under another account', () => assertFails(setDoc(doc(anon, 'feedbacks/fb-x'), fb({ userId: 'alice' }))));
  await check('feedback rejects a huge message', () => assertFails(setDoc(doc(anon, 'feedbacks/fb-big'), fb({ message: 'x'.repeat(5001) }))));
  await check('feedback rejects unknown fields', () => assertFails(setDoc(doc(anon, 'feedbacks/fb-k'), fb({ developerNote: 'approved' }))));
  await check('feedback cannot be filed as already resolved', () => assertFails(setDoc(doc(anon, 'feedbacks/fb-s'), fb({ status: 'resolved' }))));

  /* ---------------- Matchmaking tickets ---------------- */
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'users/mmuser'), { uid: 'mmuser', displayName: 'mm', elo: 1400 });
  });
  const mm = env.authenticatedContext('mmuser', google('mmuser')).firestore();
  const ticket = (uid: string, elo: number, over: Record<string, unknown> = {}) => ({ id: `ticket_${uid}`, player: { uid, displayName: uid, elo },
    timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: Date.now(), lastPing: Date.now(), colorPreference: 'random', ...over });
  await check('player queues with their own rating', () => assertSucceeds(setDoc(doc(mm, 'matchmaking_queue/t-mm'), ticket('mmuser', 1420))));
  await check('player cannot queue with a fake rating', () => assertFails(setDoc(doc(mm, 'matchmaking_queue/t-mm2'), ticket('mmuser', 2400))));
  await check('player cannot queue as another account', () => assertFails(setDoc(doc(mm, 'matchmaking_queue/t-mm3'), ticket('alice', 1400))));
  await check('guest queues with a guest id', () => assertSucceeds(setDoc(doc(anon, 'matchmaking_queue/t-g'), ticket('guest_q1', 1200))));
  await check('signed-out caller cannot queue as an account', () => assertFails(setDoc(doc(anon, 'matchmaking_queue/t-g2'), ticket('mmuser', 1400))));
  await check('guest heartbeat on a guest ticket', () => assertSucceeds(updateDoc(doc(anon, 'matchmaking_queue/t-g'), { lastPing: Date.now() })));
  await check('stranger cannot edit an account ticket', () => assertFails(updateDoc(doc(anon, 'matchmaking_queue/t-mm'), { lastPing: 1 })));
  await check('stranger cannot change the player on a ticket', () => assertFails(updateDoc(doc(anon, 'matchmaking_queue/t-mm'), { 'player.elo': 100 })));
  await check('stranger cannot delete an account ticket', () => assertFails(deleteDoc(doc(anon, 'matchmaking_queue/t-mm'))));
  await check('another player hands a waiting ticket over as matched', () => assertSucceeds(updateDoc(doc(alice, 'matchmaking_queue/t-g'),
    { status: 'matched', matchId: 'm1', matchedOpponent: { uid: 'alice', displayName: 'alice', elo: 1200 } })));
  await check('owner removes their own ticket', () => assertSucceeds(deleteDoc(doc(mm, 'matchmaking_queue/t-mm'))));
  await check('matched ticket can be cleaned up', () => assertSucceeds(deleteDoc(doc(alice, 'matchmaking_queue/t-g'))));
  await check('deleting a ticket that is already gone is allowed', () => assertSucceeds(deleteDoc(doc(mm, 'matchmaking_queue/never-written'))));

  /* ---------------- Online matches ---------------- */
  const match = (over: Record<string, unknown> = {}) => ({ id: 'x', fen: 'start', status: 'in_progress', turn: 'w',
    whitePlayer: { uid: 'pw', displayName: 'W' }, blackPlayer: { uid: 'pb', displayName: 'B' }, hostId: 'pw', guestId: 'pb', ...over });
  await env.withSecurityRulesDisabled(async ctx => {
    const f = ctx.firestore();
    await setDoc(doc(f, 'online_matches/live1'), match());
    await setDoc(doc(f, 'online_matches/glive'), match({ whitePlayer: { uid: 'guest_a1' }, blackPlayer: { uid: 'guest_b2' }, hostId: 'guest_a1', guestId: 'guest_b2' }));
    await setDoc(doc(f, 'online_matches/open1'), match({ status: 'waiting', blackPlayer: { uid: 'guest_black' }, guestId: 'guest_black' }));
    await setDoc(doc(f, 'online_matches/open2'), match({ status: 'waiting' }));
    await setDoc(doc(f, 'online_matches/chat1'), match({ whitePlayer: { uid: 'alice' }, blackPlayer: { uid: 'bob' }, hostId: 'alice', guestId: 'bob' }));
  });
  const anonDb = env.unauthenticatedContext().firestore();
  // C1: the game server (Admin SDK) is the only writer of a match's game state. Players write lobby fields only.
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  await check('a player cannot write a move to their game', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { fen: 'after-e4', turn: 'b' })));
  await check('a player cannot write the move list or PGN', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { pgn: '1. e4', moves: ['e4'], moveCount: 1 })));
  await check('a player cannot resign by writing the record', () => assertFails(updateDoc(doc(as('pb'), 'online_matches/live1'), { status: 'resigned', winner: 'w' })));
  await check('a player cannot write a winner', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { winner: 'w' })));
  await check('a player cannot end the game by status', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { status: 'completed', reason: 'Executed' })));
  await check('a player cannot write the clocks', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { whiteSecondsRemaining: 9999 })));
  await check('a player cannot write the opponent\'s clock', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { blackSecondsRemaining: 1 })));
  await check('a player cannot write a draw offer or rematch', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { drawOfferFrom: 'pb' })));
  await check('a player cannot forge the server version or metadata', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { serverVersion: 99, serverMeta: { resultRecorded: true } })));
  await check('a player cannot change the time control of a started game', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { timeControl: { initialSeconds: 9999, incrementSeconds: 0 } })));
  await check('a stranger cannot change a live game', () => assertFails(updateDoc(doc(as('stranger1'), 'online_matches/live1'), { winner: 'b', status: 'completed' })));
  await check('a signed-out caller cannot change a game between accounts', () => assertFails(updateDoc(doc(anonDb, 'online_matches/live1'), { fen: 'x2' })));
  await check('a player cannot swap the opponent out of a started game', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { 'blackPlayer.uid': 'pw2' })));
  await check('a guest cannot write moves to their own game', () => assertFails(updateDoc(doc(anonDb, 'online_matches/glive'), { fen: 'g-e4', turn: 'b' })));
  await check('a guest cannot forge a result in any guest game', () => assertFails(updateDoc(doc(anonDb, 'online_matches/glive'), { status: 'resigned', winner: 'w' })));
  await check('a guest cannot write the clocks of a guest game', () => assertFails(updateDoc(doc(anonDb, 'online_matches/glive'), { whiteSecondsRemaining: 0 })));
  await check('a signed-in stranger cannot change a guest game', () => assertFails(updateDoc(doc(as('stranger1'), 'online_matches/glive'), { fen: 'x3' })));
  await check('a player can still touch lobby-only fields of their game', () => assertSucceeds(updateDoc(doc(as('pw'), 'online_matches/live1'), { updatedAt: 'now' })));
  await check('a player can join a free seat', () => assertSucceeds(updateDoc(doc(as('joiner1'), 'online_matches/open1'), { 'blackPlayer.uid': 'joiner1', guestId: 'joiner1', status: 'in_progress' })));
  await check('joining cannot carry a position or result', () => assertFails(updateDoc(doc(as('joiner2'), 'online_matches/open2'), { 'blackPlayer.uid': 'joiner2', guestId: 'joiner2', status: 'in_progress', fen: 'forged' })));
  await check('an organizer can attach a tournament to a waiting game', () => assertSucceeds(updateDoc(doc(as('org1'), 'online_matches/open2'), { tournamentId: 't1', tournamentMatchId: 'r1m1' })));
  await check('an outsider cannot start someone else\'s waiting game', () => assertFails(updateDoc(doc(as('org1'), 'online_matches/open2'), { status: 'in_progress' })));
  await check('the host can cancel a room that has not started', () => assertSucceeds(updateDoc(doc(as('pw'), 'online_matches/open2'), { status: 'aborted', reason: 'Cancelled by host' })));
  await check('a started game cannot be cancelled by a player', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { status: 'aborted', reason: 'Cancelled by host' })));
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'online_matches/fate1'), match({ fen: 'mated', status: 'awaiting_fate', winner: 'w', fateDeadline: Date.now() + 30_000, serverVersion: 7 }));
  });
  await check('the winner cannot write the fate into the record (the server decides it)', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/fate1'), { status: 'completed', reason: 'Spared' })));
  await check('a stranger cannot decide the fate', () => assertFails(updateDoc(doc(as('stranger1'), 'online_matches/fate1'), { status: 'completed', reason: 'Spared' })));
  await check('the loser cannot reopen a decided game', () => assertFails(updateDoc(doc(as('pb'), 'online_matches/fate1'), { status: 'in_progress', winner: null })));
  await check('an unknown status is still refused', () => assertFails(updateDoc(doc(as('pw'), 'online_matches/live1'), { status: 'pending_doom' })));
  // New rooms start at the opening with nothing played.
  const newRoom = (over: Record<string, unknown> = {}) => ({ id: 'nr', fen: START, pgn: '', moves: [], status: 'waiting', turn: 'w', winner: null,
    whitePlayer: { uid: 'pw', displayName: 'W' }, blackPlayer: { uid: 'guest_black' }, hostId: 'pw', whiteSecondsRemaining: 600, blackSecondsRemaining: 600, ...over });
  await check('a player can open a new room at the opening position', () => assertSucceeds(setDoc(doc(as('pw'), 'online_matches/nr1'), newRoom())));
  await check('a new room cannot start from another position', () => assertFails(setDoc(doc(as('pw'), 'online_matches/nr2'), newRoom({ fen: '8/8/8/8/8/8/8/K6k w - - 0 1' }))));
  await check('a new room cannot carry moves', () => assertFails(setDoc(doc(as('pw'), 'online_matches/nr3'), newRoom({ pgn: '1. e4', moves: ['e4'] }))));
  await check('a new room cannot carry a result', () => assertFails(setDoc(doc(as('pw'), 'online_matches/nr4'), newRoom({ status: 'in_progress', winner: 'w' }))));
  await check('a new room cannot claim to be server-written', () => assertFails(setDoc(doc(as('pw'), 'online_matches/nr5'), newRoom({ serverVersion: 1 }))));
  await check('a new room cannot be created as already finished', () => assertFails(setDoc(doc(as('pw'), 'online_matches/nr6'), newRoom({ status: 'completed' }))));

  /* ---------------- Ratings ---------------- */
  // The main rating and record are saved only by the game server (Admin SDK, server/ratings):
  // a player's own write can never move them, even by what one honest game would.
  const raters = ['rw', 'rl', 'rd', 'rbig', 'rnog', 'rwdown', 'rldup', 'rtwo', 'rresp', 'rlossup', 'rexec', 'rspare', 'rspared', 'rpp',
    'mw', 'ml', 'md', 'mg', 'pfirst', 'pfirstbig', 'pnext', 'pfast'];
  await env.withSecurityRulesDisabled(async ctx => { for (const u of raters) await setDoc(doc(ctx.firestore(), `users/${u}`), profile(u)); });
  const stat = (uid: string, d: Record<string, number>) => updateDoc(doc(as(uid), `users/${uid}`), { ...d, updatedAt: serverTimestamp() });
  await check('a player cannot raise their own rating, even with a won game', () => assertFails(stat('mw', { elo: 830, wins: 1, gamesPlayed: 1 })));
  await check('a player cannot record their own loss', () => assertFails(stat('ml', { elo: 780, losses: 1, gamesPlayed: 1 })));
  await check('a player cannot record their own draw', () => assertFails(stat('md', { draws: 1, gamesPlayed: 1 })));
  await check('a player cannot change their games played', () => assertFails(stat('mg', { gamesPlayed: 1 })));
  // Practice (against the computer): the same one-game rules as the rating had.
  await check('a won practice game raises the practice rating', () => assertSucceeds(stat('rw', { practiceRating: 830, practiceWins: 1, practiceGames: 1 })));
  await check('a lost practice game lowers it', () => assertSucceeds(stat('rl', { practiceRating: 780, practiceLosses: 1, practiceGames: 1 })));
  await check('a drawn practice game may move it either way', () => assertSucceeds(stat('rd', { practiceRating: 795, practiceDraws: 1, practiceGames: 1 })));
  await check('more than 50 points for one practice game is refused', () => assertFails(stat('rbig', { practiceRating: 860, practiceWins: 1, practiceGames: 1 })));
  await check('a practice change without a game is refused', () => assertFails(stat('rnog', { practiceRating: 840 })));
  await check('a practice win that lowers it is refused', () => assertFails(stat('rwdown', { practiceRating: 780, practiceWins: 1, practiceGames: 1 })));
  await check('a practice loss that raises it is refused', () => assertFails(stat('rlossup', { practiceRating: 820, practiceLosses: 1, practiceGames: 1 })));
  await check('a practice result without a game is refused', () => assertFails(stat('rldup', { practiceWins: 1 })));
  await check('two results for one practice game are refused', () => assertFails(stat('rtwo', { practiceWins: 1, practiceLosses: 1, practiceGames: 1 })));
  await check('respect points may change without a game', () => assertSucceeds(stat('rresp', { respectPoints: 125 })));
  await check('the first practice game starts from the main rating', () => assertSucceeds(stat('pfirst', { practiceRating: 820, practiceWins: 1, practiceGames: 1 })));
  await check('the first practice game cannot jump away from the main rating', () => assertFails(stat('pfirstbig', { practiceRating: 2000, practiceWins: 1, practiceGames: 1 })));
  // The stats writes src/utils/rating.ts makes for each ending against the computer.
  await check('an Execute win: full change, +10 Respect, one execution', () => assertSucceeds(stat('rexec', { practiceRating: 820, practiceWins: 1, practiceGames: 1, respectPoints: 110, executions: 1 })));
  await check('a Spare win: 75% change, +25 Respect, one mercy', () => assertSucceeds(stat('rspare', { practiceRating: 815, practiceWins: 1, practiceGames: 1, respectPoints: 125, merciesGranted: 1 })));
  await check('the spared side loses less', () => assertSucceeds(stat('rspared', { practiceRating: 785, practiceLosses: 1, practiceGames: 1 })));
  await check('a pass-and-play mercy counts only the mercy', () => assertSucceeds(stat('rpp', { merciesGranted: 1 })));
  await check('practice writes are paced: two in a row are refused', async () => {
    await assertSucceeds(stat('pfast', { practiceRating: 820, practiceWins: 1, practiceGames: 1 }));
    return assertFails(stat('pfast', { practiceRating: 840, practiceWins: 2, practiceGames: 2 }));
  });
  await check('a new profile cannot start above the baseline rating', () => assertFails(setDoc(doc(as('newhigh'), 'users/newhigh'), { uid: 'newhigh', displayName: 'n', elo: 1200 })));
  await check('a new profile cannot bring a practice rating', () => assertFails(setDoc(doc(as('newprac'), 'users/newprac'), { uid: 'newprac', displayName: 'n', elo: 800, practiceRating: 2000 })));
  await check('a new profile at the baseline is fine', () => assertSucceeds(setDoc(doc(as('newok'), 'users/newok'), { uid: 'newok', displayName: 'n', elo: 800, gamesPlayed: 0, wins: 0 })));
  await check('rated game records are server-only', () => assertFails(getDoc(doc(as('rw'), 'rated_games/any'))));
  await check('players cannot write rated game records', () => assertFails(setDoc(doc(as('rw'), 'rated_games/fake'), { winner: 'w' })));
  // KÛRO: the owner reads, nobody writes from a browser (the game server keeps the ledger).
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'academy/rw'), { kuro: 40 });
    await setDoc(doc(ctx.firestore(), 'academy/rw/ledger/e1'), { kind: 'earn', amount: 40 });
  });
  await check('a learner reads their own KÛRO wallet', () => assertSucceeds(getDoc(doc(as('rw'), 'academy/rw'))));
  await check('a learner reads their own KÛRO history', () => assertSucceeds(getDoc(doc(as('rw'), 'academy/rw/ledger/e1'))));
  await check("nobody reads someone else's wallet", () => assertFails(getDoc(doc(as('rb'), 'academy/rw'))));
  await check("nobody reads someone else's KÛRO history", () => assertFails(getDoc(doc(as('rb'), 'academy/rw/ledger/e1'))));
  await check('a learner cannot set their own balance', () => assertFails(setDoc(doc(as('rw'), 'academy/rw'), { kuro: 99999 })));
  await check('a learner cannot change their balance', () => assertFails(updateDoc(doc(as('rw'), 'academy/rw'), { kuro: 99999 })));
  await check('a learner cannot add a history entry', () => assertFails(setDoc(doc(as('rw'), 'academy/rw/ledger/fake'), { kind: 'earn', amount: 500 })));
  await check('a learner cannot create a wallet', () => assertFails(setDoc(doc(as('rnew'), 'academy/rnew'), { kuro: 10 })));
  // A real profile (every stat present, a timestamp from its last write) used to push a counter-only
  // write past Firestore's 1000-expression limit, which refused it.
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'users/rreal'), { ...profile('rreal'), executions: 0, merciesGranted: 0, losses: 0, draws: 0,
      honorRank: 'Zagros Vanguard', rankBadge: 'x', role: 'member', badgeNumber: 18, isOwner: false, isAdmin: false, isDeveloper: false,
      createdAt: Timestamp.fromMillis(Date.now() - 60_000), updatedAt: Timestamp.fromMillis(Date.now() - 60_000),
      presence: { status: 'online', lastSeen: new Date().toISOString(), currentMatchId: null } });
  });
  // Google sign-ins carry email_verified, which makes the founder check cost more: sign in like that.
  const asVerified = (id: string) => env.authenticatedContext(id, { ...google(id), email_verified: true, auth_time: Math.floor(Date.now() / 1000) - 60 } as any).firestore();
  const statVerified = (uid: string, d: Record<string, number>) => updateDoc(doc(asVerified(uid), `users/${uid}`), { ...d, updatedAt: serverTimestamp() });
  await check('a counter-only write on a full profile stays under the limit', () => assertSucceeds(statVerified('rreal', { merciesGranted: 1, executions: 0, elo: 800, respectPoints: 100, wins: 0, losses: 0, draws: 0, gamesPlayed: 0 })));

  /* ---------------- Private rooms ---------------- */
  const room = (over: Record<string, unknown> = {}) => ({ roomId: 'x', roomCode: 'x', creatorId: 'rc1', creatorName: 'C', status: 'waiting', settings: {}, ...over });
  await env.withSecurityRulesDisabled(async ctx => {
    const f = ctx.firestore();
    await setDoc(doc(f, 'rooms/ROOMA'), room());
    await setDoc(doc(f, 'rooms/ROOMB'), room({ opponentId: 'ro1', status: 'ready' }));
    await setDoc(doc(f, 'rooms/ROOMG'), room({ creatorId: 'guest_host1' }));
    await setDoc(doc(f, 'rooms/ROOMD'), room());
  });
  await check('a creator opens a room as themselves', () => assertSucceeds(setDoc(doc(as('rc2'), 'rooms/ROOMN'), room({ creatorId: 'rc2' }))));
  await check('nobody opens a room in someone else\'s name', () => assertFails(setDoc(doc(as('rc2'), 'rooms/ROOMX'), room({ creatorId: 'rc1' }))));
  await check('a player takes the free seat', () => assertSucceeds(updateDoc(doc(as('rj1'), 'rooms/ROOMA'), { opponentId: 'rj1', opponentName: 'J', status: 'ready' })));
  await check('a stranger cannot take a filled seat', () => assertFails(updateDoc(doc(as('rj2'), 'rooms/ROOMB'), { opponentId: 'rj2' })));
  await check('a stranger cannot change a room', () => assertFails(updateDoc(doc(as('rj2'), 'rooms/ROOMB'), { status: 'in_progress', gameId: 'evil' })));
  await check('the creator starts the game', () => assertSucceeds(updateDoc(doc(as('rc1'), 'rooms/ROOMB'), { status: 'in_progress', gameId: 'g1' })));
  await check('the opponent can leave', () => assertSucceeds(updateDoc(doc(as('rj1'), 'rooms/ROOMA'), { opponentId: null, status: 'waiting' })));
  await check('nobody can take over as creator', () => assertFails(updateDoc(doc(as('ro1'), 'rooms/ROOMB'), { creatorId: 'ro1' })));
  await check('a signed-out caller cannot change a room between accounts', () => assertFails(updateDoc(doc(anonDb, 'rooms/ROOMB'), { status: 'waiting' })));
  await check('a signed-out caller cannot delete a room between accounts', () => assertFails(deleteDoc(doc(anonDb, 'rooms/ROOMD'))));
  await check('a guest can join a guest room', () => assertSucceeds(updateDoc(doc(anonDb, 'rooms/ROOMG'), { opponentId: 'guest_j9', status: 'ready' })));
  await check('a stranger cannot delete a room', () => assertFails(deleteDoc(doc(as('rj2'), 'rooms/ROOMD'))));
  await check('the creator can close their room', () => assertSucceeds(deleteDoc(doc(as('rc1'), 'rooms/ROOMD'))));
  await check('only the creator writes room invites', () => assertFails(setDoc(doc(as('rj2'), 'rooms/ROOMB/invites/i1'), { status: 'pending' })));
  await check('anyone could write user_invites before; now they cannot', () => assertFails(setDoc(doc(anonDb, 'user_invites/u1'), { x: 1 })));

  /* ---------------- Notifications ---------------- */
  const note = (over: Record<string, unknown> = {}) => ({ userId: 'bob', type: 'room_invite', title: 'Game invite', message: 'join ABC', actionData: { roomCode: 'ABC' }, isRead: false, createdAt: new Date().toISOString(), ...over });
  await check('a player can invite another player', () => assertSucceeds(setDoc(doc(alice, 'users/bob/notifications/n1'), note())));
  await check('a notification must arrive unread', () => assertFails(setDoc(doc(alice, 'users/bob/notifications/n2'), note({ isRead: true }))));
  await check('a notification cannot carry extra fields', () => assertFails(setDoc(doc(alice, 'users/bob/notifications/n3'), note({ role: 'owner' }))));
  await check('a huge notification is refused', () => assertFails(setDoc(doc(alice, 'users/bob/notifications/n4'), note({ message: 'x'.repeat(2000) }))));
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'users/bob/blocked/carol'), { at: 1 }); });
  await check('a blocked player cannot notify', () => assertFails(setDoc(doc(carol, 'users/bob/notifications/n5'), note())));
  await check('signed-out callers cannot notify', () => assertFails(setDoc(doc(anonDb, 'users/bob/notifications/n6'), note())));

  /* ---------------- Tournaments ---------------- */
  const tp = (uid: string) => ({ uid, displayName: uid, elo: 800 });
  const tourn = (over: Record<string, unknown> = {}) => ({ id: 'T', name: 'Cup', creatorId: 'tc1', creatorName: 'tc1', status: 'registration', maxPlayers: 4,
    players: [tp('tc1')], timeControl: { id: 'r', initialSeconds: 600, incrementSeconds: 0 }, matches: [], createdAt: 'now', ...over });
  await check('a player creates a tournament', () => assertSucceeds(setDoc(doc(as('tc1'), 'tournaments/T1'), tourn({ id: 'T1' }))));
  await check('nobody creates a tournament in someone else\'s name', () => assertFails(setDoc(doc(as('tc2'), 'tournaments/T2'), tourn({ id: 'T2' }))));
  await check('a player cannot join by writing the tournament (the game server does it)', () => assertFails(updateDoc(doc(as('tj1'), 'tournaments/T1'), { players: [tp('tc1'), tp('tj1')] })));
  await check('nobody adds someone else to a tournament', () => assertFails(updateDoc(doc(as('tj2'), 'tournaments/T1'), { players: [tp('tc1'), tp('tj1'), tp('tjx')] })));
  await check('nobody removes players from a tournament', () => assertFails(updateDoc(doc(as('tj2'), 'tournaments/T1'), { players: [tp('tj2')] })));
  await check('nobody renames someone else\'s tournament', () => assertFails(updateDoc(doc(as('tj1'), 'tournaments/T1'), { name: 'Mine now' })));
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'tournaments/T3'), tourn({ id: 'T3', status: 'in_progress', maxPlayers: 2, players: [tp('tc1'), tp('tj1')], matches: [{ id: 'm_1' }] }));
  });
  await check('a player cannot write a tournament result (the game server does it)', () => assertFails(updateDoc(doc(as('tj1'), 'tournaments/T3'), { matches: [{ id: 'm_1', winnerId: 'tj1' }], winnerId: 'tj1', status: 'completed' })));
  await check('a finished tournament cannot be reopened', () => assertFails(updateDoc(doc(as('tj1'), 'tournaments/T3'), { status: 'registration' })));

  /* ---------------- Developer command center ---------------- */
  const nowSec = () => Math.floor(Date.now() / 1000);
  const tok = (email: string, authAgoSec = 0): any => ({ firebase: { sign_in_provider: 'google.com' }, email, email_verified: true, auth_time: nowSec() - authAgoSec });
  const founder = env.authenticatedContext('founder', tok('qaessafty@gmail.com')).firestore();
  const founderStale = env.authenticatedContext('founder', tok('qaessafty@gmail.com', 3600)).firestore();
  const helin = { uid: 'helin', email: 'staff-admin@example.com', role: 'admin' };
  const F = { uid: 'founder', email: 'qaessafty@gmail.com', role: 'super_admin' };
  // Thrones: the leaderboard crowns profiles whose role is 'owner'.
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'users/founder'), { ...profile('founder'), elo: 1200, role: 'member' });
    await setDoc(doc(ctx.firestore(), 'users/throneclimber'), { ...profile('throneclimber'), role: 'member' });
  });
  await check('a founder takes their throne', () => assertSucceeds(updateDoc(doc(founder, 'users/founder'), { role: 'owner', throneSeat: 1, updatedAt: serverTimestamp() })));
  await check('a player cannot crown themselves', () => assertFails(updateDoc(doc(as('throneclimber'), 'users/throneclimber'), { role: 'owner', throneSeat: 1, updatedAt: serverTimestamp() })));
  await check('a player cannot start with an owner profile', () => assertFails(setDoc(doc(as('newthrone'), 'users/newthrone'), { ...profile('newthrone'), role: 'owner', throneSeat: 2 })));

  let n = 0;
  type Actor = { uid: string; email: string; role: string };
  const audited = (db: Firestore, actor: Actor, target: string, category: string, write: (b: ReturnType<typeof writeBatch>, id: string) => void, auditPatch: any = {}) => {
    const id = `t${++n}_${Math.random().toString(36).slice(2, 8)}`;
    const b = writeBatch(db);
    b.set(doc(db, 'admin_audit', id), { actorUid: actor.uid, actorEmail: actor.email, actorRole: actor.role, action: 'test', category, target, reason: 'test', at: serverTimestamp(), result: 'ok', correlationId: id, ...auditPatch });
    write(b, id);
    return { id, commit: () => b.commit() };
  };
  const warn = { ...reason, type: 'warning', expiresAt: null, expiresAtMs: null };

  // Audit-linked moderation.
  await check('admin restricts with an audit entry', () => assertSucceeds(audited(admin, helin, 'users/bob', 'moderation', (b, id) => b.update(doc(admin, 'users/bob'), { restriction: warn, auditId: id })).commit()));
  await check('audit must name the right target', () => assertFails(audited(admin, helin, 'users/carol', 'moderation', (b, id) => b.update(doc(admin, 'users/bob'), { restriction: null, auditId: id })).commit()));
  await check('audit actor must be the signed-in user', () => assertFails(audited(admin, { ...helin, uid: 'someone' }, 'users/bob', 'moderation', (b, id) => b.update(doc(admin, 'users/bob'), { restriction: null, auditId: id })).commit()));
  await check('audit role must be true', () => assertFails(audited(admin, { ...helin, role: 'super_admin' }, 'users/bob', 'moderation', (b, id) => b.update(doc(admin, 'users/bob'), { restriction: null, auditId: id })).commit()));
  const first = audited(admin, helin, 'users/bob', 'moderation', (b, id) => b.update(doc(admin, 'users/bob'), { restriction: null, auditId: id }));
  await check('admin lifts with an audit entry', () => assertSucceeds(first.commit()));
  await check('an audit entry cannot be reused', () => assertFails(updateDoc(doc(admin, 'users/bob'), { restriction: warn, auditId: first.id })));
  await check('admin cannot change roles', () => assertFails(audited(admin, helin, 'users/bob', 'moderation', (b, id) => b.update(doc(admin, 'users/bob'), { role: 'admin', auditId: id })).commit()));
  await check('restriction shape is validated', () => assertFails(audited(admin, helin, 'users/bob', 'moderation', (b, id) => b.update(doc(admin, 'users/bob'), { restriction: { type: 'exile', reason: 'x', issuedAt: 'x' }, auditId: id })).commit()));

  // Audit log is append-only and private.
  await check('nobody can edit an audit entry', () => assertFails(updateDoc(doc(founder, `admin_audit/${first.id}`), { reason: 'changed' })));
  await check('nobody can delete an audit entry', () => assertFails(deleteDoc(doc(founder, `admin_audit/${first.id}`))));
  await check('founder reads any audit entry', () => assertSucceeds(getDoc(doc(founder, `admin_audit/${first.id}`))));
  await check('admin reads own audit entry', () => assertSucceeds(getDoc(doc(admin, `admin_audit/${first.id}`))));
  await check('player cannot read the audit log', () => assertFails(getDoc(doc(bob, `admin_audit/${first.id}`))));
  await check('player cannot write the audit log', () => assertFails(setDoc(doc(bob, 'admin_audit/x1'), { actorUid: 'bob', actorRole: 'admin', action: 'x', category: 'config', target: 'x', at: serverTimestamp(), result: 'ok', correlationId: 'x1' })));

  // Moderators: warnings and chat limits only.
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'staff/mod1'), { uid: 'mod1', role: 'moderator' }); await setDoc(doc(ctx.firestore(), 'staff/dev2'), { uid: 'dev2', role: 'developer' }); });
  const mod = env.authenticatedContext('mod1', tok('mod1@example.com')).firestore();
  const M = { uid: 'mod1', email: 'mod1@example.com', role: 'moderator' };
  await check('moderator warns with audit', () => assertSucceeds(audited(mod, M, 'users/carol', 'moderation', (b, id) => b.update(doc(mod, 'users/carol'), { restriction: warn, auditId: id })).commit()));
  await check('moderator limits chat with audit', () => assertSucceeds(audited(mod, M, 'users/carol', 'moderation', (b, id) => b.update(doc(mod, 'users/carol'), { restriction: { ...warn, type: 'limit', scopes: ['chat'], expiresAtMs: Date.now() + day }, auditId: id })).commit()));
  await check('moderator cannot suspend', () => assertFails(audited(mod, M, 'users/carol', 'moderation', (b, id) => b.update(doc(mod, 'users/carol'), { restriction: { ...warn, type: 'suspension', expiresAtMs: Date.now() + day }, auditId: id })).commit()));
  await check('moderator reads reports', () => assertSucceeds(getDocs(collection(mod, 'feedbacks'))));
  await check('moderator cannot read config history', () => assertFails(getDocs(collection(mod, 'config_history'))));

  // Scoped limit: chat blocked, matchmaking still open.
  await check('chat-limited: cannot chat in a match', () => assertFails(setDoc(doc(as('carol'), 'online_matches/m1/chat/lim1'), { senderId: 'carol', text: 'hi' })));
  await check('chat-limited: can still queue', () => assertSucceeds(setDoc(doc(as('carol'), 'matchmaking_queue/lim2'), { id: 't', player: { uid: 'carol', displayName: 'carol', elo: 800 }, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: 1, lastPing: 1 })));
  await check('moderator lifts the limit', () => assertSucceeds(audited(mod, M, 'users/carol', 'moderation', (b, id) => b.update(doc(mod, 'users/carol'), { restriction: null, auditId: id })).commit()));

  // Moderation history is append-only.
  const ev = audited(admin, helin, 'users/bob', 'moderation', (b, id) => b.set(doc(admin, `moderation_events/ev_${id}`), { targetUid: 'bob', action: 'note', note: 'internal note', actorUid: 'helin', at: serverTimestamp(), auditId: id }));
  await check('staff records a moderation event', () => assertSucceeds(ev.commit()));
  await check('moderation events cannot be edited', () => assertFails(updateDoc(doc(admin, `moderation_events/ev_${ev.id}`), { note: 'rewritten' })));
  await check('players cannot read moderation events', () => assertFails(getDocs(collection(bob, 'moderation_events'))));

  // Maintenance and platform configuration: super admins, audited, versioned.
  await check('founder sets maintenance with audit', () => assertSucceeds(audited(founder, F, 'system_configs/maintenance', 'config', (b, id) => b.set(doc(founder, 'system_configs/maintenance'), { enabled: false, message: '', endsAt: null, auditId: id })).commit()));
  await check('founder cannot set maintenance without audit', () => assertFails(setDoc(doc(founder, 'system_configs/maintenance'), { enabled: true })));
  const switches = (over: any = {}) => ({ matchmaking: true, onlinePlay: true, tournaments: true, chat: true, friendRequests: true, registration: true, guestAccess: true, notifications: true, ...over });
  let version = 0;
  const saveConfig = (db: Firestore, actor: Actor, uid: string, over: any = {}, opts: { version?: number; history?: boolean; emergency?: boolean } = {}) => {
    const v = opts.version ?? version + 1;
    const cfg = { version: v, switches: switches(over), panels: {}, modes: {}, limits: {}, announcement: { text: '', tone: 'info', active: false }, emergency: { active: !!opts.emergency }, updatedBy: uid, updatedAt: serverTimestamp(), reason: 'test' };
    return audited(db, actor, 'system_configs/platform', 'config', (b, id) => {
      b.set(doc(db, 'system_configs/platform'), { ...cfg, auditId: id });
      if (opts.history !== false) b.set(doc(db, `config_history/${v}`), { version: v, config: { switches: cfg.switches }, savedBy: uid, savedAt: serverTimestamp(), auditId: id });
    });
  };
  await check('admin cannot change platform switches', () => assertFails(saveConfig(admin, helin, 'helin').commit()));
  await check('config change needs a history entry', () => assertFails(saveConfig(founder, F, 'founder', {}, { history: false }).commit()));
  await check('config version must advance by one', () => assertFails(saveConfig(founder, F, 'founder', {}, { version: 5 }).commit()));
  await check('founder saves config v1', async () => { await assertSucceeds(saveConfig(founder, F, 'founder').commit()); version = 1; });
  await check('anyone reads the platform config', () => assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'system_configs/platform'))));
  await check('config history cannot be rewritten', () => assertFails(updateDoc(doc(founder, 'config_history/1'), { config: {} })));

  // Guest records: closed to signed-out visitors and to other players.
  await check('guests: a signed-out visitor cannot read a guest record', () => assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'guests/anyone'))));
  await check('guests: a signed-out visitor cannot write a guest record', () => assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'guests/anyone'), { name: 'x' })));
  await check('guests: a player cannot write someone else\'s guest record', () => assertFails(setDoc(doc(as('alice'), 'guests/bob'), { name: 'x' })));
  await check('guests: a player can write their own guest record', () => assertSucceeds(setDoc(doc(as('alice'), 'guests/alice'), { name: 'x' })));

  // Switches are enforced on the server.
  const off = { matchmaking: false, chat: false, friendRequests: false, registration: false, guestAccess: false, tournaments: false, notifications: false };
  await check('founder turns services off (v2)', async () => { await assertSucceeds(saveConfig(founder, F, 'founder', off).commit()); version = 2; });
  await check('off: player cannot queue', () => assertFails(setDoc(doc(as('warned1'), 'matchmaking_queue/off1'), { id: 't', player: { uid: 'warned1', displayName: 'warned1', elo: 800 }, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: 1, lastPing: 1 })));
  await check('off: player cannot chat in a match', () => assertFails(setDoc(doc(as('warned1'), 'online_matches/m1/chat/off2'), { senderId: 'warned1', text: 'hi' })));
  await check('off: player cannot send a friend request', () => assertFails(setDoc(doc(as('warned1'), 'friend_requests/warned1_alice'), { ...req, fromUserId: 'warned1', toUserId: 'alice' })));
  await check('off: new accounts cannot register', () => assertFails(setDoc(doc(as('latecomer'), 'users/latecomer'), profile('latecomer'))));
  await check('off: guests cannot create matches', () => assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'online_matches/g1'), { id: 'g1', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', status: 'waiting', turn: 'w', whitePlayer: { uid: 'guest_off1' }, hostId: 'guest_off1' })));
  await check('off: tournaments cannot be created', () => assertFails(setDoc(doc(as('warned1'), 'tournaments/t1'), { name: 'x', creatorId: 'warned1' })));
  await check('off: notifications cannot be sent', () => assertFails(setDoc(doc(as('warned1'), 'users/alice/notifications/n1'), { text: 'hi' })));
  await check('off: existing players can still update their profile', () => assertSucceeds(updateDoc(doc(as('warned1'), 'users/warned1'), { presence: { status: 'online', lastSeen: new Date().toISOString() } })));
  await check('off: staff are not affected', () => assertSucceeds(setDoc(doc(founder, 'matchmaking_queue/off3'), { id: 't', player: { uid: 'founder', displayName: 'founder', elo: 1200 }, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: 1, lastPing: 1 })));
  await check('rollback turns services back on (v3)', async () => { await assertSucceeds(saveConfig(founder, F, 'founder').commit()); version = 3; });
  await check('on again: player can queue', () => assertSucceeds(setDoc(doc(as('warned1'), 'matchmaking_queue/on1'), { id: 't', player: { uid: 'warned1', displayName: 'warned1', elo: 800 }, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: 1, lastPing: 1 })));
  await check('on again: new accounts register', () => assertSucceeds(setDoc(doc(as('latecomer'), 'users/latecomer'), profile('latecomer'))));

  // Emergency mode needs a fresh sign-in.
  await check('emergency with an old sign-in is refused', () => assertFails(saveConfig(founderStale, F, 'founder', off, { emergency: true }).commit()));
  await check('emergency with a fresh sign-in', async () => { await assertSucceeds(saveConfig(founder, F, 'founder', off, { emergency: true }).commit()); version = 4; });
  await check('emergency lifted with a fresh sign-in', async () => { await assertSucceeds(saveConfig(founder, F, 'founder').commit()); version = 5; });

  // Session revocation.
  const revoke = (db: Firestore, actor: Actor) => audited(db, actor, 'users/warned1', 'session', (b, id) => b.update(doc(db, 'users/warned1'), { sessionsRevokedAt: serverTimestamp(), auditId: id }));
  await check('admin cannot end sessions', () => assertFails(revoke(admin, helin).commit()));
  await check('founder with an old sign-in cannot end sessions', () => assertFails(revoke(founderStale, F).commit()));
  await check('founder ends warned1 sessions', () => assertSucceeds(revoke(founder, F).commit()));
  const oldSession = env.authenticatedContext('warned1', { ...google('warned1'), auth_time: nowSec() - 120 }).firestore();
  const newSession = env.authenticatedContext('warned1', { ...google('warned1'), auth_time: nowSec() + 5 }).firestore();
  await check('revoked session cannot chat', () => assertFails(setDoc(doc(oldSession, 'online_matches/m1/chat/rv1'), { senderId: 'warned1', text: 'hi' })));
  await check('revoked session cannot queue', () => assertFails(setDoc(doc(oldSession, 'matchmaking_queue/rv2'), { id: 't', player: { uid: 'warned1', displayName: 'warned1', elo: 800 }, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: 1, lastPing: 1 })));
  await check('after signing in again, writes work', () => assertSucceeds(setDoc(doc(newSession, 'matchmaking_queue/rv3'), { id: 't', player: { uid: 'warned1', displayName: 'warned1', elo: 800 }, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, status: 'waiting', createdAt: 1, lastPing: 1 })));
  await check('player cannot clear their own revocation', () => assertFails(updateDoc(doc(newSession, 'users/warned1'), { sessionsRevokedAt: null })));

  // Staff roles.
  const grant = (db: Firestore, actor: Actor, target: string, role: string) => audited(db, actor, `staff/${target}`, 'staff', (b, id) =>
    b.set(doc(db, `staff/${target}`), { uid: target, role, displayName: target, grantedBy: actor.uid, grantedAt: serverTimestamp(), auditId: id }));
  await check('player cannot make themselves staff', () => assertFails(setDoc(doc(bob, 'staff/bob'), { uid: 'bob', role: 'developer' })));
  await check('admin cannot grant roles', () => assertFails(grant(admin, helin, 'bob', 'moderator').commit()));
  await check('founder with an old sign-in cannot grant roles', () => assertFails(grant(founderStale, F, 'bob', 'moderator').commit()));
  await check('founder grants moderator', () => assertSucceeds(grant(founder, F, 'bob', 'moderator').commit()));
  await check('founder removes the role', () => assertSucceeds(grant(founder, F, 'bob', 'none').commit()));
  const dev2 = env.authenticatedContext('dev2', tok('dev2@example.com')).firestore();
  await check('staff developer has super admin powers', () => assertSucceeds(audited(dev2, { uid: 'dev2', email: 'dev2@example.com', role: 'super_admin' }, 'system_configs/maintenance', 'config', (b, id) =>
    b.set(doc(dev2, 'system_configs/maintenance'), { enabled: false, message: '', endsAt: null, auditId: id })).commit()));
  const D2 = { uid: 'dev2', email: 'dev2@example.com', role: 'super_admin' };
  await check('staff developer grants moderator', () => assertSucceeds(grant(dev2, D2, 'bob', 'moderator').commit()));
  await check('staff developer cannot make another developer', () => assertFails(grant(dev2, D2, 'bob', 'developer').commit()));
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'staff/dev3'), { uid: 'dev3', role: 'developer' }); });
  await check('staff developer cannot remove another developer', () => assertFails(grant(dev2, D2, 'dev3', 'none').commit()));
  await check('staff developer cannot demote a developer to admin', () => assertFails(grant(dev2, D2, 'dev3', 'admin').commit()));
  await check('founder grants developer', () => assertSucceeds(grant(founder, F, 'bob', 'developer').commit()));
  await check('founder removes developer', () => assertSucceeds(grant(founder, F, 'bob', 'none').commit()));

  // Profile titles: only the founders are owners; nobody hands out owner/admin titles.
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'users/titled'), { ...profile('titled'), role: 'member', badgeNumber: 10 }); });
  const title = (db: Firestore, actor: Actor, patch: Record<string, unknown>) => audited(db, actor, 'users/titled', 'staff', (b, id) =>
    b.update(doc(db, 'users/titled'), { ...patch, updatedAt: serverTimestamp(), auditId: id }));
  await check('founder cannot make a player owner', () => assertFails(title(founder, F, { role: 'owner' }).commit()));
  await check('founder cannot give a player an admin title', () => assertFails(title(founder, F, { role: 'admin' }).commit()));
  await check('staff developer cannot make a player owner', () => assertFails(title(dev2, D2, { role: 'owner' }).commit()));
  await check('nobody gives a player badge #0', () => assertFails(title(founder, F, { badgeNumber: 0 }).commit()));
  await check('nobody gives a player a throne seat', () => assertFails(title(founder, F, { throneSeat: 1 }).commit()));
  await check('founder gives a grandmaster title and badge', () => assertSucceeds(title(founder, F, { role: 'grandmaster', badgeNumber: 7 }).commit()));
  await check('staff developer cannot crown their own profile', () => assertFails(setDoc(doc(dev2, 'users/dev2'), { ...profile('dev2'), role: 'owner', throneSeat: 1 })));
  await check('founder cannot turn their own profile into admin', () => assertFails(updateDoc(doc(founder, 'users/founder'), { role: 'admin', updatedAt: serverTimestamp() })));
  await check('staff developer cannot create an owner profile for someone', () => assertFails(setDoc(doc(dev2, 'users/fakeowner'), { ...profile('fakeowner'), role: 'owner' })));

  // Exports, incidents, security reviews.
  const job = (db: Firestore, actor: Actor, jid: string) => audited(db, actor, `export_jobs/${jid}`, 'export', (b, id) =>
    b.set(doc(db, `export_jobs/${jid}`), { category: 'users', format: 'csv', rows: 3, bytes: 120, sha256: 'a'.repeat(64), createdBy: actor.uid, createdAt: serverTimestamp(), auditId: id }));
  await check('admin cannot record exports', () => assertFails(job(admin, helin, 'j1').commit()));
  await check('founder records an export', () => assertSucceeds(job(founder, F, 'j2').commit()));
  await check('incident opened by staff', () => assertSucceeds(audited(admin, helin, 'incidents/i1', 'incident', (b, id) =>
    b.set(doc(admin, 'incidents/i1'), { title: 'x', status: 'open', severity: 'high', timeline: [], updatedBy: 'helin', updatedAt: serverTimestamp(), auditId: id })).commit()));
  await check('security finding marked false positive', () => assertSucceeds(audited(mod, M, 'security_reviews/f1', 'security', (b, id) =>
    b.set(doc(mod, 'security_reviews/f1'), { status: 'false_positive', note: 'expected', updatedBy: 'mod1', updatedAt: serverTimestamp(), auditId: id })).commit()));

  // App-reported security events: one per player per minute, staff read.
  const minute = Math.floor(Date.now() / 60000);
  await check('player reports a security event', () => assertSucceeds(setDoc(doc(bob, `security_events/bob_${minute}`), { reporterUid: 'bob', kind: 'permission_denied', detail: 'x', page: '/', at: serverTimestamp() })));
  await check('second report in the same minute refused', () => assertFails(setDoc(doc(bob, `security_events/bob_${minute}`), { reporterUid: 'bob', kind: 'permission_denied', detail: 'y', page: '/', at: serverTimestamp() })));
  await check('report under another id refused', () => assertFails(setDoc(doc(bob, 'security_events/whatever'), { reporterUid: 'bob', kind: 'permission_denied', at: serverTimestamp() })));
  await check('players cannot read security events', () => assertFails(getDocs(collection(bob, 'security_events'))));

  // system_health is read-only now.
  await check('anonymous cannot write system_health', () => assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'system_health/x'), { x: 1 })));

  // ---- vibe-security audit -------------------------------------------------------------
  const signedOut = env.unauthenticatedContext().firestore();

  // Emails: never on public profiles (every signed-in account can list those); kept in
  // users/{uid}/private/contact for the player and staff.
  const erin = env.authenticatedContext('erin', google('erin')).firestore();
  await check('new profile cannot carry an email', () => assertFails(setDoc(doc(erin, 'users/erin'), { ...profile('erin'), email: 'erin@example.com' })));
  await check('new profile without an email is fine', () => assertSucceeds(setDoc(doc(erin, 'users/erin'), profile('erin'))));
  await check('player cannot add an email to their profile', () => assertFails(updateDoc(doc(erin, 'users/erin'), { email: 'erin@example.com' })));
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'users/legacy'), { ...profile('legacy'), email: 'legacy@example.com' });
  });
  const legacy = env.authenticatedContext('legacy', google('legacy')).firestore();
  await check('older profile with an email still saves other changes', () => assertSucceeds(updateDoc(doc(legacy, 'users/legacy'), { presence: { status: 'online', lastSeen: new Date().toISOString() } })));
  await check('older profile cannot change its email', () => assertFails(updateDoc(doc(legacy, 'users/legacy'), { email: 'other@example.com' })));
  await check('older profile removes its email', () => assertSucceeds(updateDoc(doc(legacy, 'users/legacy'), { email: deleteField() })));
  await check('player keeps own email privately', () => assertSucceeds(setDoc(doc(erin, 'users/erin/private/contact'), { email: 'erin@example.com', updatedAt: serverTimestamp() })));
  await check('private email must be the signed-in email', () => assertFails(setDoc(doc(erin, 'users/erin/private/contact'), { email: 'someone@example.com', updatedAt: serverTimestamp() })));
  await check('player cannot write another player\'s contact', () => assertFails(setDoc(doc(bob, 'users/erin/private/contact'), { email: 'bob@example.com', updatedAt: serverTimestamp() })));
  await check('player reads own private email', () => assertSucceeds(getDoc(doc(erin, 'users/erin/private/contact'))));
  await check('other player cannot read a private email', () => assertFails(getDoc(doc(bob, 'users/erin/private/contact'))));
  await check('anonymous account cannot read a private email', () => assertFails(getDoc(doc(anonGuest, 'users/erin/private/contact'))));
  await check('player cannot list private emails', () => assertFails(getDocs(collectionGroup(bob, 'private'))));
  await check('staff reads a private email', () => assertSucceeds(getDoc(doc(admin, 'users/erin/private/contact'))));
  await check('staff lists private emails', () => assertSucceeds(getDocs(collectionGroup(admin, 'private'))));

  // Match chat: posted once, as its sender, with bounded text.
  const chatMsg = (senderUid: string, text = 'gg') => ({ senderUid, senderName: 'x', text, type: 'text', timestamp: serverTimestamp() });
  await check('player chats as themselves', () => assertSucceeds(setDoc(doc(alice, 'online_matches/chat1/chat/a1'), { ...chatMsg('alice'), senderName: 'alice' })));
  await check('player cannot chat as another player', () => assertFails(setDoc(doc(alice, 'online_matches/chat1/chat/a2'), chatMsg('bob', 'I resign'))));
  await check('signed-out caller cannot chat as a real account', () => assertFails(setDoc(doc(signedOut, 'online_matches/chat1/chat/a3'), { ...chatMsg('alice'), senderName: 'alice' })));
  await check('oversized chat message refused', () => assertFails(setDoc(doc(alice, 'online_matches/chat1/chat/a4'), { ...chatMsg('alice'), senderName: 'alice', text: 'x'.repeat(501) })));
  await check('chat message with extra fields refused', () => assertFails(setDoc(doc(alice, 'online_matches/chat1/chat/a5'), { ...chatMsg('alice'), senderName: 'alice', html: '<b>x</b>' })));
  await check('chat message cannot be edited', () => assertFails(updateDoc(doc(alice, 'online_matches/chat1/chat/a1'), { text: 'edited' })));
  await check('player cannot delete match chat', () => assertFails(deleteDoc(doc(bob, 'online_matches/chat1/chat/a1'))));
  // Only seat holders post. A spectator, even signed in, is read-only.
  await check('spectator cannot chat in a match', () => assertFails(setDoc(doc(carol, 'online_matches/chat1/chat/s1'), { ...chatMsg('carol'), senderName: 'carol' })));
  await check('spectator cannot post under a seated player\'s uid', () => assertFails(setDoc(doc(carol, 'online_matches/chat1/chat/s2'), { ...chatMsg('alice'), senderName: 'alice' })));
  await check('spectator can still read match chat', () => assertSucceeds(getDoc(doc(carol, 'online_matches/chat1/chat/a1'))));
  // A signed-in player cannot choose their chat name: it must be their profile name.
  await check('player cannot post under a made-up name', () => assertFails(setDoc(doc(alice, 'online_matches/chat1/chat/n1'), { ...chatMsg('alice'), senderName: 'Admin' })));
  // Guests: a seat holder of a guest match may post; a stranger guest may not.
  await check('guest seat can chat in a guest match', () => assertSucceeds(setDoc(doc(anonDb, 'online_matches/glive/chat/g1'), { ...chatMsg('guest_a1'), senderName: 'Guest' })));
  await check('guest who is not seated cannot chat in a guest match', () => assertFails(setDoc(doc(anonDb, 'online_matches/glive/chat/g2'), { ...chatMsg('guest_zz'), senderName: 'Guest' })));

  // Typing: your own id only, two fields.
  await check('player sets own typing status', () => assertSucceeds(setDoc(doc(alice, 'online_matches/vm1/typing/alice'), { isTyping: true, updatedAt: serverTimestamp() })));
  await check('player cannot set another player\'s typing', () => assertFails(setDoc(doc(bob, 'online_matches/vm1/typing/alice'), { isTyping: true, updatedAt: serverTimestamp() })));
  await check('signed-out caller cannot set a player\'s typing', () => assertFails(setDoc(doc(signedOut, 'online_matches/vm1/typing/alice'), { isTyping: true, updatedAt: serverTimestamp() })));
  await check('typing document with extra data refused', () => assertFails(setDoc(doc(alice, 'online_matches/vm1/typing/alice'), { isTyping: true, updatedAt: serverTimestamp(), junk: 'x'.repeat(1000) })));

  // Room chat: written by staff only (the app sends it over the socket).
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'rooms/vr1/chat/m1'), { senderId: 'alice', text: 'hello' });
  });
  await check('player cannot edit room chat', () => assertFails(updateDoc(doc(bob, 'rooms/vr1/chat/m1'), { text: 'edited' })));
  await check('player cannot delete room chat', () => assertFails(deleteDoc(doc(bob, 'rooms/vr1/chat/m1'))));

  // Authored puzzles: in your own name, known fields; others add one like at a time.
  const puzzle = (authorUid: string) => ({ id: 'vp1', title: 'Back rank', description: 'Mate in one', theme: 'mate', difficulty: 'Easy', rating: 900,
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', playerColor: 'w', solutionMoves: ['d1d8'], hints: ['Back rank'], authorUid, authorName: 'Alice',
    authorBadge: '☀️', createdAt: new Date().toISOString(), likesCount: 0, solvesCount: 0, isPublished: true });
  await check('player publishes a puzzle', () => assertSucceeds(setDoc(doc(alice, 'authored_puzzles/vp1'), puzzle('alice'))));
  await check('puzzle in another player\'s name refused', () => assertFails(setDoc(doc(alice, 'authored_puzzles/vp2'), { ...puzzle('bob'), id: 'vp2' })));
  await check('puzzle with unknown fields refused', () => assertFails(setDoc(doc(alice, 'authored_puzzles/vp3'), { ...puzzle('alice'), id: 'vp3', html: '<img src=x onerror=alert(1)>' })));
  await check('puzzle cannot start with likes', () => assertFails(setDoc(doc(alice, 'authored_puzzles/vp4'), { ...puzzle('alice'), id: 'vp4', likesCount: 500 })));
  await check('author edits own puzzle', () => assertSucceeds(updateDoc(doc(alice, 'authored_puzzles/vp1'), { title: 'Back rank mate' })));
  await check('other player likes a puzzle', () => assertSucceeds(updateDoc(doc(bob, 'authored_puzzles/vp1'), { likesCount: increment(1) })));
  await check('other player cannot add many likes', () => assertFails(updateDoc(doc(bob, 'authored_puzzles/vp1'), { likesCount: 50 })));
  await check('other player cannot edit a puzzle', () => assertFails(updateDoc(doc(bob, 'authored_puzzles/vp1'), { title: 'mine now' })));
  await check('other player cannot delete a puzzle', () => assertFails(deleteDoc(doc(bob, 'authored_puzzles/vp1'))));

  // Cloud game history: players save and read only their own games (the query the app runs).
  const log = (id: string, uid: string) => ({ id, userId: uid, date: new Date().toISOString(), mode: 'ai', result: 'win' });
  await check('player saves own game log', () => assertSucceeds(setDoc(doc(alice, 'game_logs/log-a1'), log('log-a1', 'alice'))));
  await check('player cannot save a log for someone else', () => assertFails(setDoc(doc(alice, 'game_logs/log-x'), log('log-x', 'bob'))));
  await check('guest-owned log is refused', () => assertFails(setDoc(doc(alice, 'game_logs/log-g'), log('log-g', 'guest'))));
  await check('player reads own history', () =>
    assertSucceeds(getDocs(query(collection(alice, 'game_logs'), where('userId', '==', 'alice'), orderBy('date', 'desc'), limit(100)))));
  await check("player cannot read another player's history", () =>
    assertFails(getDocs(query(collection(bob, 'game_logs'), where('userId', '==', 'alice'), limit(100)))));
  await check('unfiltered history query is refused', () => assertFails(getDocs(query(collection(alice, 'game_logs'), limit(50)))));

  // Coach records follow the player across devices: only the player, never anyone else.
  const coachMem = () => ({ version: 1, exercises: { mate_back_rank: { attempts: 1, solved: 1, mistakes: 0, bestTimeMs: 4000, lastAttemptAt: 1, lastSolvedAt: 1 } },
    history: [{ id: 'mate_back_rank', theme: 'checkmate', solved: true, mistakes: 0, at: 1 }], movesAnalysed: 3, movesMatchingEngine: 2, sessions: 1, lastSessionAt: 1, updatedAt: serverTimestamp() });
  await check('player saves own coach memory', () => assertSucceeds(setDoc(doc(alice, 'users/alice/coach/memory'), coachMem())));
  await check('player reads own coach memory', () => assertSucceeds(getDoc(doc(alice, 'users/alice/coach/memory'))));
  await check('player saves own mistake log', () => assertSucceeds(setDoc(doc(alice, 'users/alice/coach/mistakes'), { items: [{ fenBefore: 'x', playedSan: 'e4', date: 1 }], updatedAt: serverTimestamp() })));
  await check("another player cannot read someone's coach memory", () => assertFails(getDoc(doc(bob, 'users/alice/coach/memory'))));
  await check("another player cannot write someone's coach memory", () => assertFails(setDoc(doc(bob, 'users/alice/coach/memory'), coachMem())));
  await check('a guest cannot keep coach records on an account', () => assertFails(setDoc(doc(anonGuest, 'users/anon1/coach/memory'), coachMem())));
  await check('unknown coach document is refused', () => assertFails(setDoc(doc(alice, 'users/alice/coach/other'), { updatedAt: serverTimestamp() })));
  await check('unknown field in coach memory is refused', () => assertFails(setDoc(doc(alice, 'users/alice/coach/memory'), { ...coachMem(), role: 'owner' })));
  await check('oversized mistake log is refused', () => assertFails(setDoc(doc(alice, 'users/alice/coach/mistakes'), { items: Array.from({ length: 201 }, (_, i) => ({ date: i })), updatedAt: serverTimestamp() })));
  await check('oversized coach history is refused', () => assertFails(setDoc(doc(alice, 'users/alice/coach/memory'), { ...coachMem(), history: Array.from({ length: 101 }, (_, i) => ({ at: i })) })));
  await check('player can clear own coach records', () => assertSucceeds(deleteDoc(doc(alice, 'users/alice/coach/mistakes'))));

  // Chain locks: public to read, super admins write them audited and versioned.
  const lockBody = (version: number, id: string, extra: any = {}) => ({ version, targets: { learn: { locked: true, roles: ['admin'], note: 'Soon', lockedAt: 1, lockedBy: 'founder' } }, updatedAt: serverTimestamp(), updatedBy: 'founder', auditId: id, ...extra });
  await check('anyone reads the chain locks', () => assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'system_configs/locks'))));
  await check('founder locks a section, audited', () => assertSucceeds(audited(founder, F, 'system_configs/locks', 'config', (b, id) => b.set(doc(founder, 'system_configs/locks'), lockBody(1, id))).commit()));
  await check('a lock save must be the next version', () => assertFails(audited(founder, F, 'system_configs/locks', 'config', (b, id) => b.set(doc(founder, 'system_configs/locks'), lockBody(1, id))).commit()));
  await check('a lock save without an audit entry is refused', () => assertFails(setDoc(doc(founder, 'system_configs/locks'), lockBody(2, 'none'))));
  await check('an unknown lock target is refused', () => assertFails(audited(founder, F, 'system_configs/locks', 'config', (b, id) => b.set(doc(founder, 'system_configs/locks'), { ...lockBody(2, id), targets: { settings: { locked: true } } })).commit()));
  await check('an admin cannot change locks', () => assertFails(audited(admin, helin, 'system_configs/locks', 'config', (b, id) => b.set(doc(admin, 'system_configs/locks'), { ...lockBody(2, id), updatedBy: 'helin' })).commit()));
  await check('a player cannot change locks', () => assertFails(setDoc(doc(bob, 'system_configs/locks'), { version: 2, targets: {}, updatedAt: serverTimestamp(), updatedBy: 'bob' })));
  const lockGrant = (id: string, targets: string[], uid = 'bob') => ({ uid, targets, grantedBy: 'founder', grantedAt: serverTimestamp(), auditId: id });
  await check('founder grants a player access to a locked part, audited', () => assertSucceeds(audited(founder, F, 'lock_grants/bob', 'config', (b, id) => b.set(doc(founder, 'lock_grants/bob'), lockGrant(id, ['learn']))).commit()));
  await check('a grant without an audit entry is refused', () => assertFails(setDoc(doc(founder, 'lock_grants/carol'), lockGrant('none', ['learn'], 'carol'))));
  await check('a grant for an unknown target is refused', () => assertFails(audited(founder, F, 'lock_grants/carol', 'config', (b, id) => b.set(doc(founder, 'lock_grants/carol'), lockGrant(id, ['everything'], 'carol'))).commit()));
  await check('a player reads their own grant', () => assertSucceeds(getDoc(doc(bob, 'lock_grants/bob'))));
  await check("a player cannot read someone else's grant", () => assertFails(getDoc(doc(alice, 'lock_grants/bob'))));
  await check('a player cannot grant themselves access', () => assertFails(setDoc(doc(alice, 'lock_grants/alice'), { uid: 'alice', targets: ['learn'], grantedBy: 'alice', grantedAt: serverTimestamp() })));
  await check('an admin cannot grant access', () => assertFails(audited(admin, helin, 'lock_grants/alice', 'config', (b, id) => b.set(doc(admin, 'lock_grants/alice'), { ...lockGrant(id, ['learn'], 'alice'), grantedBy: 'helin' })).commit()));
  await check('staff read grants', () => assertSucceeds(getDoc(doc(admin, 'lock_grants/bob'))));
  await check('grants cannot be deleted (an empty list removes access)', () => assertFails(deleteDoc(doc(founder, 'lock_grants/bob'))));

  // Profile banners: only the presets the app ships.
  await check('player picks a preset banner', () => assertSucceeds(updateDoc(doc(alice, 'users/alice'), { bannerId: 'summit' })));
  await check('player picks the kurdistan banner', () => assertSucceeds(updateDoc(doc(alice, 'users/alice'), { bannerId: 'kurdistan' })));
  await check('unknown banner id is refused', () => assertFails(updateDoc(doc(alice, 'users/alice'), { bannerId: 'https://evil.example/x.png' })));
  await check('non-string banner id is refused', () => assertFails(updateDoc(doc(alice, 'users/alice'), { bannerId: 3 })));
  await check("another player cannot set someone's banner", () => assertFails(updateDoc(doc(bob, 'users/alice'), { bannerId: 'night' })));
  await check('player resets to the default banner', () => assertSucceeds(updateDoc(doc(alice, 'users/alice'), { bannerId: 'default' })));

  await env.cleanup();
  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
