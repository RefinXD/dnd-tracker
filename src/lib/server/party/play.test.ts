// Run with: npm run test:party
// What a character has spent, in an empty database in memory.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { Build } from '../../rules/types.ts';

process.env.DATABASE_PATH = ':memory:';
const { db, schema } = await import('../db/index.ts');
const { changeItem } = await import('./equipment.ts');
const { readPlay, takeStep } = await import('./play.ts');
const { acceptRequest, openRequest, saveRequest, sendRequest } = await import('./requests.ts');
const { versionOf } = await import('./store.ts');
migrate(db, { migrationsFolder: './drizzle' });

const C = 'test';
const { campaigns, users, entries, characters, changeRequests } = schema;
db.insert(campaigns).values({ id: C, name: 'Test', ruleset: '2024', options: { multiclassing: true } }).run();
const [dm, sam, kit] = (['dm', 'player', 'player'] as const).map((role, i) => ({ id: `u${i}`, role, campaignId: C }));
for (const u of [dm, sam, kit]) db.insert(users).values({ ...u, username: u.id, name: u.id, passwordHash: 'x' }).run();
db.insert(entries).values({ id: 'orc', campaignId: C, type: 'species', name: 'Orc', source: 'SRD', data: { speed: 30 } }).run();

const build = (level = 3): Build => ({
	version: 2, name: 'Ash', speciesId: 'orc', backgroundId: 'none', abilityMethod: 'manual', baseScores: { str: 14, dex: 14, con: 10, int: 10, wis: 10, cha: 10 },
	backgroundBonuses: {}, classes: [{ classId: 'fighter', level }], hpMethod: 'average', feats: [], skills: [], expertise: [], options: [], spells: []
});
const WIND = 'feature-fighter-second-wind';
const SURGE = 'feature-fighter-action-surge';
const row = () => db.select().from(characters).where(eq(characters.id, 'a')).get()!;
const spend = (what: string, from: number, to: number) => ({ kind: 'spend' as const, what, from, to });

beforeEach(() => {
	db.delete(characters).run();
	db.insert(characters).values({ id: 'a', campaignId: C, name: 'Ash', build: build(), ownerId: sam.id, items: [] }).run();
});

test('the player and the DM take steps, and both see the result', () => {
	const first = takeStep(sam, 'a', spend(WIND, 0, 1));
	assert.ok(first.ok);
	assert.deepEqual(first.play.spent, { [WIND]: 1 });
	assert.ok(takeStep(dm, 'a', { kind: 'condition', name: 'stunned', on: true }).ok);
	for (const me of [dm, sam, kit]) {
		const now = readPlay(me, 'a')!;
		assert.deepEqual([now.play.spent, now.play.conditions], [{ [WIND]: 1 }, ['stunned']]);
	}
});

test('another player can look but not touch', () => {
	const r = takeStep(kit, 'a', spend(WIND, 0, 1));
	assert.ok(!r.ok);
	assert.equal(r.status, 403);
	assert.equal(row().play, null);
});

test('the same tap twice spends once', () => {
	assert.ok(takeStep(sam, 'a', spend(SURGE, 0, 1)).ok);
	const r = takeStep(dm, 'a', spend(SURGE, 0, 1));
	assert.ok(!r.ok);
	assert.deepEqual([r.status, r.message], [409, 'Someone changed this first. It now says 1 spent.']);
	assert.deepEqual(row().play?.spent, { [SURGE]: 1 });
	const bad = takeStep(sam, 'a', spend('slot:1', 0, 1));
	assert.ok(!bad.ok);
	assert.equal(bad.status, 400);
});

test('a rest counts only for what the person was looking at', () => {
	takeStep(sam, 'a', spend(WIND, 0, 2));
	const { stamp } = readPlay(sam, 'a')!;
	assert.ok(takeStep(sam, 'a', { kind: 'rest', long: false }, stamp).ok);
	assert.equal(row().play?.spent[WIND], 1);
	const again = takeStep(sam, 'a', { kind: 'rest', long: false }, stamp);
	assert.ok(!again.ok);
	assert.equal(again.status, 409);
	assert.equal(row().play?.spent[WIND], 1, 'a tap that is sent twice gives back one use, not two');
});

test('a draft, and a character that is not there', () => {
	db.update(characters).set({ build: null }).run();
	db.insert(changeRequests).values({ id: 'r', characterId: 'a', kind: 'import', proposed: build(), imported: { key: 'a', from: 'Paper', numbers: {}, toSettle: [] } }).run();
	for (const me of [dm, sam, kit]) {
		const r = takeStep(me, 'a', spend(WIND, 0, 1));
		assert.ok(!r.ok);
		assert.equal(r.status, 404);
		assert.equal(readPlay(me, 'a'), null);
	}
	assert.equal(readPlay(dm, 'nobody'), null);
	// Accepted, as acceptDraft does it.
	db.update(characters).set({ build: build(), ownerId: sam.id }).run();
	db.update(changeRequests).set({ state: 'approved' }).run();
	assert.ok(takeStep(sam, 'a', spend(WIND, 0, 1)).ok);
});

test('a level-up keeps what was spent, and the build keeps its version', () => {
	const version = versionOf(row().build!);
	takeStep(sam, 'a', spend(WIND, 0, 1));
	assert.equal(versionOf(row().build!), version);

	const { stamp, sheet } = readPlay(sam, 'a')!;
	db.update(characters).set({ build: build(4) }).run();
	const now = readPlay(sam, 'a')!;
	assert.deepEqual(now.play.spent, { [WIND]: 1 });
	assert.equal(now.stamp, stamp);
	assert.notEqual(now.sheet, sheet, 'the page has to load its numbers again');
	assert.ok(takeStep(sam, 'a', spend(WIND, 1, 3)).ok, 'level 4 has three');
	db.update(characters).set({ build: build(3) }).run();
	assert.deepEqual(readPlay(sam, 'a')!.play.spent, { [WIND]: 2 });
});

test('accepting a request and changing equipment leave it alone', () => {
	takeStep(sam, 'a', spend(WIND, 0, 1));
	const saved = saveRequest(sam, 'a', { build: { ...build(), baseScores: { ...build().baseScores, str: 15 } }, note: '', version: versionOf(build()) });
	assert.ok(saved.ok);
	assert.ok(sendRequest(sam, 'a', saved.version).ok);
	takeStep(sam, 'a', spend(SURGE, 0, 1));
	acceptRequest(dm, 'a', versionOf(openRequest(C, 'a')!.proposed, ''));
	const before = readPlay(sam, 'a')!.sheet;
	assert.ok(changeItem(sam, 'a', { kind: 'add', name: 'Rope', count: 1 }).ok);
	assert.deepEqual(row().play?.spent, { [WIND]: 1, [SURGE]: 1 });
	assert.notEqual(readPlay(sam, 'a')!.sheet, before);
});
