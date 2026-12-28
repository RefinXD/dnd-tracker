import { test } from 'node:test';
import { scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
	InviteRace,
	Throttle,
	cleanName,
	hashPassword,
	hashToken,
	linkState,
	needsRehash,
	passwordProblem,
	randomToken,
	readConfig,
	signupWithInvite,
	usernameOf,
	verifyPassword,
	type Role,
	type SignupStore,
	type StoredInvite
} from './core.ts';

const NOW = new Date('2027-01-10T12:00:00Z');
const LATER = new Date('2027-01-12T12:00:00Z');
const EARLIER = new Date('2027-01-08T12:00:00Z');

test('passwords hash with a fresh salt and verify only with the right password', async () => {
	const a = await hashPassword('correct horse battery');
	const b = await hashPassword('correct horse battery');
	assert.match(a, /^scrypt\$32768\$8\$3\$[^$]+\$[^$]+$/);
	assert.notEqual(a, b, 'each hash gets its own salt');
	assert.equal(await verifyPassword('correct horse battery', a), true);
	assert.equal(await verifyPassword('correct horse batterY', a), false);
	assert.equal(await verifyPassword('', a), false);
});

test('a password hashed with the older, cheaper setting still works and is marked for an upgrade', async () => {
	const salt = Buffer.alloc(16, 7);
	const key = scryptSync('correct horse battery', salt, 32, { N: 32768, r: 8, p: 1, maxmem: 2 ** 26 });
	const old = ['scrypt', 32768, 8, 1, salt.toString('base64'), key.toString('base64')].join('$');
	assert.equal(await verifyPassword('correct horse battery', old), true);
	assert.equal(await verifyPassword('wrong horse battery', old), false);
	assert.equal(needsRehash(old), true);
	assert.equal(needsRehash(await hashPassword('correct horse battery')), false);
});

test('verifyPassword turns down malformed stored values instead of throwing', async () => {
	assert.equal(await verifyPassword('x', ''), false);
	assert.equal(await verifyPassword('x', 'bcrypt$whatever'), false);
	assert.equal(await verifyPassword('x', 'scrypt$abc$8$1$c2FsdA==$aGFzaA=='), false);
});

test('usernames match whatever their capitals and spacing, and look-alike spellings are one name', () => {
	assert.equal(usernameOf('  Vex   the Rogue '), 'vex the rogue');
	assert.equal(usernameOf('VEX'), usernameOf('vex'));
	assert.equal(usernameOf('Élan'), 'élan');
	assert.equal(usernameOf('\uFF36ex'), 'vex'); // a full-width V
	assert.equal(usernameOf('   '), undefined);
	assert.equal(usernameOf(undefined), undefined);
});

test('password rules: length and a matching confirmation', () => {
	assert.match(passwordProblem('short', 'short')!, /at least 10/);
	assert.match(passwordProblem('long enough pw', 'long enough pW')!, /don't match/);
	assert.match(passwordProblem('x'.repeat(201), 'x'.repeat(201))!, /at most 200/);
	assert.equal(passwordProblem('long enough pw', 'long enough pw'), undefined);
	assert.match(passwordProblem(null, null)!, /at least/);
});

test('names are trimmed and limited to 64 characters', () => {
	assert.equal(cleanName('  Vex   the  Rogue '), 'Vex the Rogue');
	assert.equal(cleanName('   '), undefined);
	assert.equal(cleanName('x'.repeat(65)), undefined);
	assert.equal(cleanName('Ve\u200Bx'), undefined); // an invisible character would let someone pass as Vex
});

test('linkState covers unknown, used, expired and good links', () => {
	assert.equal(linkState(undefined, NOW), 'not-found');
	assert.equal(linkState({ usedBy: 'u1', expiresAt: LATER }, NOW), 'used');
	assert.equal(linkState({ usedBy: null, expiresAt: NOW }, NOW), 'expired');
	assert.equal(linkState({ expiresAt: LATER }, NOW), 'ok');
});

function memoryStore() {
	const users = new Map<string, { id: string; username: string; passwordHash: string; name: string; role: Role; campaignId: string }>();
	const invites = new Map<string, StoredInvite>();
	let n = 0;
	let race = false;
	const store: SignupStore = {
		findInvite: (h) => invites.get(h),
		usernameTaken: (n) => [...users.values()].some((u) => u.username === n),
		createUser(u) {
			const id = `u${++n}`;
			users.set(id, { id, ...u });
			return id;
		},
		claimInvite(h, userId) {
			const inv = invites.get(h);
			if (!inv || inv.usedBy || race) return false;
			inv.usedBy = userId;
			return true;
		}
	};
	return { store, users, invites, setRace: () => (race = true) };
}

const input = (inviteHash: string, name = 'Vex') => ({ inviteHash, passwordHash: 'h', name, campaignId: 'main', now: NOW });

test('a valid invite creates a player and is used up', () => {
	const m = memoryStore();
	m.invites.set('h1', { campaignId: 'main', usedBy: null, expiresAt: LATER });
	assert.deepEqual(signupWithInvite(m.store, input('h1')), { ok: true, userId: 'u1' });
	assert.equal(m.users.get('u1')!.role, 'player');
	assert.deepEqual([m.users.get('u1')!.name, m.users.get('u1')!.username], ['Vex', 'vex']);
	assert.equal(m.invites.get('h1')!.usedBy, 'u1');
	assert.deepEqual(signupWithInvite(m.store, input('h1', 'Other')), { ok: false, reason: 'invite-used' });
});

test('expired, unknown and other-campaign invites are refused without creating anyone', () => {
	const m = memoryStore();
	m.invites.set('old', { campaignId: 'main', usedBy: null, expiresAt: EARLIER });
	m.invites.set('elsewhere', { campaignId: 'other', usedBy: null, expiresAt: LATER });
	assert.deepEqual(signupWithInvite(m.store, input('old')), { ok: false, reason: 'invite-expired' });
	assert.deepEqual(signupWithInvite(m.store, input('nope')), { ok: false, reason: 'invite-not-found' });
	assert.deepEqual(signupWithInvite(m.store, input('elsewhere')), { ok: false, reason: 'invite-not-found' });
	assert.equal(m.users.size, 0);
});

test('a username already in use is refused, capitals or not, and the invite stays unused', () => {
	const m = memoryStore();
	m.store.createUser({ username: 'vex', passwordHash: 'h', name: 'Vex', role: 'player', campaignId: 'main' });
	m.invites.set('h1', { campaignId: 'main', usedBy: null, expiresAt: LATER });
	assert.deepEqual(signupWithInvite(m.store, input('h1', 'VEX')), { ok: false, reason: 'username-taken' });
	assert.equal(m.invites.get('h1')!.usedBy, null);
});

test('losing a race for the same invite throws InviteRace, so the transaction rolls back', () => {
	const m = memoryStore();
	m.invites.set('h1', { campaignId: 'main', usedBy: null, expiresAt: LATER });
	m.setRace();
	assert.throws(() => signupWithInvite(m.store, input('h1')), InviteRace);
});

test('the throttle blocks after the limit and forgets failures outside the window', () => {
	const t = new Throttle(3, 60_000);
	t.fail('k', 0);
	t.fail('k', 1_000);
	assert.equal(t.blocked('k', 2_000), false);
	t.fail('k', 2_000);
	assert.equal(t.blocked('k', 2_000), true);
	assert.equal(t.blocked('other', 2_000), false);
	assert.equal(t.blocked('k', 61_500), false, 'the first two failures have aged out');
	t.fail('k', 61_500);
	t.fail('k', 61_600);
	assert.equal(t.blocked('k', 61_700), true);
	t.clear('k');
	assert.equal(t.blocked('k', 61_700), false);
});

test('tokens are random and URL-safe; hashes depend on the secret', () => {
	const a = randomToken();
	assert.match(a, /^[A-Za-z0-9_-]{43}$/);
	assert.notEqual(a, randomToken());
	assert.equal(hashToken(a, 's1'), hashToken(a, 's1'));
	assert.notEqual(hashToken(a, 's1'), hashToken(a, 's2'));
});

test('readConfig needs a SESSION_SECRET of at least 32 characters', () => {
	assert.match(readConfig({}).missing[0], /SESSION_SECRET/);
	assert.match(readConfig({ SESSION_SECRET: 'short' }).missing[0], /SESSION_SECRET/);
	assert.deepEqual(readConfig({ SESSION_SECRET: 'x'.repeat(64) }), { config: { sessionSecret: 'x'.repeat(64) }, missing: [] });
});

test('pages with a private link keep it from other sites without breaking their own form', () => {
	for (const page of ['invite', 'reset']) {
		const text = readFileSync(new URL(`../../../routes/${page}/[token]/+page.svelte`, import.meta.url), 'utf8');
		// 'no-referrer' makes browsers send `Origin: null` with the form, which SvelteKit refuses as cross-site.
		assert.match(text, /<meta name="referrer" content="same-origin" \/>/, page);
	}
});
