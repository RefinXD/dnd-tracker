import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	authorizeUrl,
	displayName,
	hashToken,
	inviteState,
	randomToken,
	readConfig,
	resolveLogin,
	safeEqual,
	type LoginStore,
	type Role,
	type StoredInvite
} from './core.ts';

const DM = '111111111111111111';
const NOW = new Date('2027-01-10T12:00:00Z');
const LATER = new Date('2027-01-12T12:00:00Z');
const EARLIER = new Date('2027-01-08T12:00:00Z');

function memoryStore() {
	const users = new Map<string, { id: string; discordId: string; name: string; role: Role; campaignId: string }>();
	const invites = new Map<string, StoredInvite>();
	const campaigns = new Set<string>(['main']);
	let n = 0;
	let raceOnClaim = false;
	const store: LoginStore = {
		findUserByDiscordId: (d) => [...users.values()].find((u) => u.discordId === d),
		findInvite: (h) => invites.get(h),
		createUser(u) {
			const id = `u${++n}`;
			users.set(id, { id, ...u });
			return id;
		},
		updateUser(id, patch) {
			Object.assign(users.get(id)!, patch);
		},
		claimInvite(h, userId) {
			const inv = invites.get(h);
			if (!inv || inv.usedBy || raceOnClaim) return false;
			inv.usedBy = userId;
			return true;
		},
		ensureCampaign: (c) => void campaigns.add(c)
	};
	return { store, users, invites, campaigns, setRace: () => (raceOnClaim = true) };
}

const player = { id: '222222222222222222', username: 'rogue_main', global_name: 'Vex' };
const opts = (inviteHash?: string) => ({ dmDiscordId: DM, campaignId: 'main', inviteHash, now: NOW });

test('the DM_DISCORD_ID account becomes the DM on first login, with no invite', () => {
	const m = memoryStore();
	m.campaigns.clear();
	const r = resolveLogin(m.store, { id: DM, username: 'dungeon_master' }, opts());
	assert.deepEqual(r, { ok: true, userId: 'u1', created: true });
	assert.equal(m.users.get('u1')!.role, 'dm');
	assert.ok(m.campaigns.has('main'), 'creates the campaign row if the seed has not run');
});

test('an unknown account without an invite is turned away', () => {
	const m = memoryStore();
	assert.deepEqual(resolveLogin(m.store, player, opts()), { ok: false, reason: 'not-invited' });
	assert.equal(m.users.size, 0);
});

test('a valid invite creates a player and is used up', () => {
	const m = memoryStore();
	m.invites.set('h1', { campaignId: 'main', usedBy: null, expiresAt: LATER });
	const r = resolveLogin(m.store, player, opts('h1'));
	assert.deepEqual(r, { ok: true, userId: 'u1', created: true });
	assert.equal(m.users.get('u1')!.role, 'player');
	assert.equal(m.users.get('u1')!.name, 'Vex');
	assert.equal(m.invites.get('h1')!.usedBy, 'u1');

	const second = resolveLogin(m.store, { id: '333333333333333333', username: 'other' }, opts('h1'));
	assert.deepEqual(second, { ok: false, reason: 'invite-used' });
});

test('expired, unknown and other-campaign invites are refused', () => {
	const m = memoryStore();
	m.invites.set('old', { campaignId: 'main', usedBy: null, expiresAt: EARLIER });
	m.invites.set('elsewhere', { campaignId: 'other', usedBy: null, expiresAt: LATER });
	assert.deepEqual(resolveLogin(m.store, player, opts('old')), { ok: false, reason: 'invite-expired' });
	assert.deepEqual(resolveLogin(m.store, player, opts('nope')), { ok: false, reason: 'not-invited' });
	assert.deepEqual(resolveLogin(m.store, player, opts('elsewhere')), { ok: false, reason: 'not-invited' });
	assert.equal(m.users.size, 0);
});

test('a returning player signs in without an invite and their name is refreshed', () => {
	const m = memoryStore();
	const id = m.store.createUser({ discordId: player.id, name: 'Old name', role: 'player', campaignId: 'main' });
	const r = resolveLogin(m.store, player, opts());
	assert.deepEqual(r, { ok: true, userId: id, created: false });
	assert.equal(m.users.get(id)!.name, 'Vex');
});

test('a returning user who matches DM_DISCORD_ID keeps or regains the DM role', () => {
	const m = memoryStore();
	const id = m.store.createUser({ discordId: DM, name: 'DM', role: 'player', campaignId: 'main' });
	resolveLogin(m.store, { id: DM, username: 'dm' }, opts());
	assert.equal(m.users.get(id)!.role, 'dm');
});

test('a returning player does not use up an invite they happen to carry', () => {
	const m = memoryStore();
	m.store.createUser({ discordId: player.id, name: 'Vex', role: 'player', campaignId: 'main' });
	m.invites.set('h1', { campaignId: 'main', usedBy: null, expiresAt: LATER });
	resolveLogin(m.store, player, opts('h1'));
	assert.equal(m.invites.get('h1')!.usedBy, null);
});

test('losing a race for the same invite throws, so the transaction rolls back', () => {
	const m = memoryStore();
	m.invites.set('h1', { campaignId: 'main', usedBy: null, expiresAt: LATER });
	m.setRace();
	assert.throws(() => resolveLogin(m.store, player, opts('h1')));
});

test('inviteState matches what login would do', () => {
	assert.equal(inviteState(undefined, NOW), 'not-invited');
	assert.equal(inviteState({ campaignId: 'main', usedBy: 'u1', expiresAt: LATER }, NOW), 'invite-used');
	assert.equal(inviteState({ campaignId: 'main', usedBy: null, expiresAt: NOW }, NOW), 'invite-expired');
	assert.equal(inviteState({ campaignId: 'main', usedBy: null, expiresAt: LATER }, NOW), 'ok');
});

test('tokens are random and URL-safe; hashes depend on the secret', () => {
	const a = randomToken();
	assert.match(a, /^[A-Za-z0-9_-]{43}$/);
	assert.notEqual(a, randomToken());
	assert.equal(hashToken(a, 's1'), hashToken(a, 's1'));
	assert.notEqual(hashToken(a, 's1'), hashToken(a, 's2'));
	assert.notEqual(hashToken(a, 's1'), a);
});

test('safeEqual compares state values without short-circuiting on undefined', () => {
	assert.equal(safeEqual('abc', 'abc'), true);
	assert.equal(safeEqual('abc', 'abd'), false);
	assert.equal(safeEqual('abc', 'abcd'), false);
	assert.equal(safeEqual(undefined, 'abc'), false);
	assert.equal(safeEqual('', ''), false);
});

test('the authorize URL asks for the identify scope only', () => {
	const u = new URL(authorizeUrl('123', 'http://localhost:5173/auth/discord/callback', 'st'));
	assert.equal(u.origin + u.pathname, 'https://discord.com/oauth2/authorize');
	assert.equal(u.searchParams.get('scope'), 'identify');
	assert.equal(u.searchParams.get('client_id'), '123');
	assert.equal(u.searchParams.get('redirect_uri'), 'http://localhost:5173/auth/discord/callback');
	assert.equal(u.searchParams.get('state'), 'st');
	assert.equal(u.searchParams.get('response_type'), 'code');
});

test('readConfig names every missing or weak setting', () => {
	assert.deepEqual(readConfig({}).missing.length, 4);
	const good = { DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: 's', DM_DISCORD_ID: DM, SESSION_SECRET: 'x'.repeat(64) };
	const r = readConfig(good);
	assert.deepEqual(r.missing, []);
	assert.equal(r.config!.dmDiscordId, DM);
	assert.match(readConfig({ ...good, DM_DISCORD_ID: 'my_username' }).missing[0], /DM_DISCORD_ID/);
	assert.match(readConfig({ ...good, SESSION_SECRET: 'short' }).missing[0], /SESSION_SECRET/);
});

test('displayName prefers the Discord display name over the username', () => {
	assert.equal(displayName({ id: '1', username: 'u', global_name: 'Shown' }), 'Shown');
	assert.equal(displayName({ id: '1', username: 'u', global_name: null }), 'u');
	assert.equal(displayName({ id: '1', username: 'u', global_name: '  ' }), 'u');
});
