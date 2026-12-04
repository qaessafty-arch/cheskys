# Usernames

Every signed-in player picks a unique `@username`. Friends find each other by it.

## What players see

- **After signing in:** the login page asks "Choose your username" before going on. It suggests a name from the player's display name and checks it as they type.
- **Players who signed in another way, or have no name yet:** a small window asks once per visit. "Later" hides it until the next visit.
- **Friends → Find players:** search by name or `@username`. Usernames match from the start, across all players.
- **Copy my link:** in the Friends panel. The link (`/?u=name`) opens Find players with that name searched.

## Rules for a name

- 3 to 20 characters: letters, numbers and `_`, with single dots between them (`qays.k`).
- Stored in lowercase; `@` is dropped.
- Reserved names (`admin`, `support`, `sky`, `q.brz` and others) are only for the owner accounts.

The same rules are in `src/utils/username.ts` and `firestore.rules`; a test checks they match.

## How uniqueness is enforced

Each taken name has a document `usernames/<name>` holding `{ uid, createdAt }`. Claiming a name writes, in one batch:

1. the claim,
2. `users/<uid>.username`,
3. the removal of the player's previous claim.

`firestore.rules` accepts a profile username only if its owner holds the claim, and a claim only if the profile points at it in the same batch. A claim can't be edited. It can be released only once the profile has moved to another name, and changing name must release the old one, so nobody can hoard names. Claims can be checked one at a time but not listed.

Names set before this change are claimed for their owners automatically on their next visit, if still free. If someone else got there first, the player is asked to pick another.

**Signing in with a username** (instead of Google) is not offered. It would need a server to look up the account without revealing email addresses, and new accounts use Google anyway.

## Deploying

The new rules must be published, or names are not enforced and claims are refused. Use the GitHub "Deploy Firestore rules" workflow, or paste `firestore.rules` into Firebase console → Firestore → Rules → Publish.

## Tests

- `npx tsx src/utils/username.test.ts` (part of `npm test`)
- `npm run test:firestore` with the emulator running: claims, takeovers, reserved names, releases.
