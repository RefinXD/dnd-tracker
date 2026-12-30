// Run with: npm run test:party
// Requests to change an accepted character, in an empty database in memory.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { addLevel } from '../../builder/edits.ts';
import { entries as library, paladin, picks } from '../../rules/fixtures.ts';
import type { Build, Entry, FeatPick, Item } from '../../rules/types.ts';
import type { EntryData } from '../db/schema.ts';

process.env.DATABASE_PATH = ':memory:';
const { db, schema } = await import('../db/index.ts');
const { loadContent } = await import('../content.ts');
const { removePlayer } = await import('../auth/store.ts');
const { removeEntry } = await import('../library/store.ts');
const { allow, reviewBuild } = await import('./core.ts');
const { changeItem, setAcBonus } = await import('./equipment.ts');
const { changeBuild, getCharacter, giveCharacter, listParty, setOwner, unclaimed, versionOf } = await import('./store.ts');
const { acceptRequest, changeRequestBuild, discardRequest, openRequest, returnRequest, saveAsDm, saveRequest, sendRequest, takeBackRequest, waitingRequests } = await import('./requests.ts');
migrate(db, { migrationsFolder: './drizzle' });

const C = 'test';
const { campaigns, users, entries, characters, changeRequests } = schema;
for (const id of [C, 'other']) db.insert(campaigns).values({ id, name: id, ruleset: '2024', options: { multiclassing: true } }).run();
const [dm, sam, kit] = (['dm', 'player', 'player'] as const).map((role, i) => ({ id: `u${i}`, role, campaignId: C }));
const otherDm = { id: 'u3', role: 'dm' as const, campaignId: 'other' };

const entry = ({ id, type, name, ...data }: Entry) => db.insert(entries).values({ id, campaignId: C, type, name, source: 'Homebrew', data }).run();
const setEntry = (id: string, data: EntryData) => db.update(entries).set({ data }).where(eq(entries.id, id)).run();

const approved = paladin();
const feat4 = (featId: string, more: Partial<FeatPick> = {}): FeatPick => ({ featId, from: 'level', classId: 'paladin', classLevel: 4, ...more });
const withFeat = (f: FeatPick): Build => ({ ...addLevel(approved, 'paladin'), feats: [...approved.feats, f] });
/** Level 4 with Dexterity from 9 to 11. A prepared spell is still open. */
const level4 = withFeat(feat4('ability-score-improvement', { asi: { dex: 2 } }));
/** A feat for level 19. */
const broken = withFeat(feat4('boon'));
const respelled: Build = { ...approved, spells: picks('paladin', 'p3', 'p4', 'p5', 'p2') };

const V = versionOf(approved);
const row = (id = 'a') => db.select().from(characters).where(eq(characters.id, id)).get()!;
const requests = () => db.select().from(changeRequests).all();
const everything = () => ({ characters: db.select().from(characters).all(), requests: requests() });
const open = () => openRequest(C, 'a');
const character = (id: string, over: Partial<typeof characters.$inferInsert> = {}) => db.insert(characters).values({ id, campaignId: C, name: `Test ${id}`, build: approved, ownerId: sam.id, items: [], ...over }).run();

type Result = { ok: true } | { ok: false; reason: string; message: string };
function refused(r: Result, reason: string, message?: RegExp) {
	assert.ok(!r.ok, 'expected it to be refused');
	assert.equal(r.reason, reason, r.message);
	if (message) assert.match(r.message, message);
}
/** Saves as the player, on top of what is stored now. */
function save(build: unknown, note = '') {
	const r = saveRequest(sam, 'a', { build, note, version: open()?.version ?? versionOf(row().build!) });
	assert.ok(r.ok, r.ok ? '' : r.message);
	return r.version;
}
function send(build: unknown = level4) {
	const version = save(build);
	assert.deepEqual(sendRequest(sam, 'a', version), { ok: true });
	return version;
}

beforeEach(() => {
	db.delete(characters).run();
	db.delete(entries).run();
	db.delete(users).run();
	for (const u of [dm, sam, kit, otherDm]) db.insert(users).values({ ...u, username: u.id, name: u.id, passwordHash: 'x' }).run();
	library.forEach(entry);
	character('a');
});

// ---- From the first save to the approved build

test('a level-up is saved, sent, returned, sent again and accepted', () => {
	const first = saveRequest(sam, 'a', { build: addLevel(approved, 'paladin'), note: ' Which feat? ', version: V });
	assert.ok(first.ok);
	assert.deepEqual({ ...open(), id: '' }, {
		id: '', characterId: 'a', kind: 'level-up', state: 'draft', base: approved, proposed: addLevel(approved, 'paladin'),
		playerNote: 'Which feat?', dmNote: null, version: first.version, submittedAt: null
	});
	const second = save(level4, 'Dexterity');
	assert.notEqual(second, first.version);
	assert.equal(requests().length, 1);

	assert.deepEqual(sendRequest(sam, 'a', second), { ok: true });
	assert.equal(open()!.state, 'submitted');
	assert.ok(Math.abs(open()!.submittedAt!.getTime() - Date.now()) < 5000);
	assert.deepEqual(returnRequest(dm, 'a', ' Pick a spell too. '), { ok: true });
	assert.deepEqual([open()!.state, open()!.dmNote, open()!.playerNote], ['returned', 'Pick a spell too.', 'Dexterity']);

	const third = save({ ...level4, spells: [...level4.spells, ...picks('paladin', 'p2')] });
	assert.equal(open()!.state, 'returned');
	assert.deepEqual(sendRequest(sam, 'a', third), { ok: true });
	const { proposed } = open()!;
	assert.deepEqual(row().build, approved, 'nothing changes before the DM accepts');
	assert.deepEqual(acceptRequest(dm, 'a', third), { ok: true });
	assert.deepEqual(row().build, proposed);
	assert.equal(open(), null);
	assert.deepEqual(requests().map((r) => [r.kind, r.state, !!r.decidedAt, r.base]), [['level-up', 'approved', true, approved]]);
});

test('the kind follows the total level', () => {
	save(respelled);
	assert.equal(open()!.kind, 'fix');
	save(addLevel(approved, 'fighter'));
	assert.equal(open()!.kind, 'level-up');
	save(respelled);
	assert.equal(open()!.kind, 'fix');
});

test('an accepted request makes room for the next one', () => {
	acceptRequest(dm, 'a', send());
	save({ ...level4, skills: ['athletics', 'insight'] });
	assert.deepEqual(open()!.base, level4);
	assert.equal(requests().length, 2);
});

test('the DM finds what is waiting, the newest first', () => {
	db.update(characters).set({ name: 'Ash' }).run();
	character('b', { name: 'Birch', ownerId: kit.id });
	character('c', { name: 'Cedar' });
	send();
	for (const [me, id] of [[kit, 'b'], [sam, 'c']] as const) {
		const saved = saveRequest(me, id, { build: respelled, note: '', version: V });
		if (id === 'b') sendRequest(me, id, saved.ok ? saved.version : '');
	}
	db.update(changeRequests).set({ submittedAt: new Date(0) }).where(eq(changeRequests.characterId, 'a')).run();
	assert.deepEqual(waitingRequests(C).map((r) => [r.name, r.owner, r.kind, r.state]), [['Birch', 'u2', 'fix', 'submitted'], ['Ash', 'u1', 'level-up', 'submitted']]);
	assert.deepEqual([waitingRequests('other'), openRequest('other', 'a')], [[], null]);
});

// ---- Who may do what

test('only the player changes a request, and only the DM decides', () => {
	const asPlayer = (me: typeof sam, version: string) => [
		saveRequest(me, 'a', { build: respelled, note: '', version }),
		sendRequest(me, 'a', version),
		takeBackRequest(me, 'a')
	];
	const asDm = (me: typeof sam, version: string) => [
		returnRequest(me, 'a', 'No.'),
		acceptRequest(me, 'a', version),
		saveAsDm(me, 'a', { build: respelled, version: V })
	];
	const stages: (() => string)[] = [() => V, () => save(broken), () => send(broken), () => (returnRequest(dm, 'a', 'Why?'), open()!.version)];
	for (const stage of stages) {
		const version = stage();
		const before = everything();
		for (const r of [...asPlayer(kit, version), ...asDm(kit, version), discardRequest(kit, 'a'), ...asDm(sam, version), ...asPlayer(dm, version)]) refused(r, 'not-yours');
		// A DM of another campaign doesn't even learn that the character exists.
		for (const r of [...asPlayer(otherDm, version), ...asDm(otherDm, version), discardRequest(otherDm, 'a')]) refused(r, 'gone');
		assert.deepEqual(everything(), before);
	}
});

test('an imported draft has no requests, and an open request is not a draft', () => {
	character('b', { build: null });
	db.insert(changeRequests).values({ id: 'import', characterId: 'b', kind: 'import', state: 'submitted', proposed: approved, imported: { key: 'b', from: 'Paper', numbers: {}, toSettle: [] } }).run();
	const before = everything();
	for (const me of [sam, dm, kit])
		for (const r of [saveRequest(me, 'b', { build: level4, note: '', version: V }), sendRequest(me, 'b', V), takeBackRequest(me, 'b'), discardRequest(me, 'b'), returnRequest(me, 'b', 'No.'), acceptRequest(me, 'b', V), saveAsDm(me, 'b', { build: level4, version: V }), discardRequest(me, 'nobody')])
			refused(r, 'gone');
	assert.equal(changeRequestBuild(C, 'b', () => level4), false);
	assert.deepEqual([openRequest(C, 'b'), waitingRequests(C)], [null, []]);
	assert.deepEqual(everything(), before);

	const listed = getCharacter(C, 'a');
	send();
	assert.deepEqual(getCharacter(C, 'a'), listed, 'what everyone sees stays the same');
	assert.equal(listParty(C).length, 2);
});

test('a player whose character went to someone else is refused', () => {
	db.update(characters).set({ ownerId: kit.id }).run();
	refused(saveRequest(sam, 'a', { build: level4, note: '', version: V }), 'not-yours');
	assert.equal(saveRequest(kit, 'a', { build: level4, note: '', version: V }).ok, true);
});

// ---- What the page sends

test('allowed rules, bonuses and the name come from the stored build', () => {
	const reason = [{ code: 'x', message: 'y', reason: 'z' }];
	save({ ...broken, name: 'Boss', allowed: reason, bonuses: { ac: 9 } });
	assert.deepEqual(open()!.proposed, broken);
	db.update(characters).set({ build: { ...approved, bonuses: { ac: 1 } } }).run();
	discardRequest(sam, 'a');
	save({ ...level4, bonuses: { ac: 9 } });
	assert.deepEqual(open()!.proposed.bonuses, { ac: 1 });
	discardRequest(sam, 'a');
	assert.deepEqual(saveAsDm(dm, 'a', { build: { ...level4, allowed: reason, name: 'Boss' }, version: versionOf(row().build!) }), { ok: true });
	assert.deepEqual([row().build!.allowed, row().build!.name, row().build!.bonuses], [undefined, approved.name, { ac: 1 }]);
});

test('what can not be read, and a note that is too long, are refused', () => {
	const before = everything();
	for (const build of [null, 'x', {}, { ...level4, speciesId: 'nope' }, { ...level4, version: 1 }]) {
		refused(saveRequest(sam, 'a', { build, note: '', version: V }), 'invalid', /couldn't be read/);
		refused(saveAsDm(dm, 'a', { build, version: V }), 'invalid', /couldn't be read/);
	}
	refused(saveRequest(sam, 'a', { build: level4, note: 'x'.repeat(1001), version: V }), 'invalid', /1,000/);
	assert.deepEqual(everything(), before);
	send();
	for (const note of ['', '  ', 'x'.repeat(1001)]) refused(returnRequest(dm, 'a', note), 'invalid', /1,000/);
	assert.equal(open()!.state, 'submitted');
	assert.equal(returnRequest(dm, 'a', 'x'.repeat(1000)).ok, true);
});

test('going back to scores nobody knew the split of', () => {
	const unsplit: Build = { ...approved, baseScores: { ...approved.baseScores, con: 16, dex: 9 }, backgroundBonuses: {}, bonusesIncluded: true };
	db.update(characters).set({ build: unsplit }).run();
	save(level4);
	save({ ...unsplit, skills: ['athletics', 'insight'] });
	assert.equal(open()!.proposed.bonusesIncluded, true);
});

// ---- Two tabs, two people

test('saving over newer work is refused', () => {
	const first = save(addLevel(approved, 'paladin'));
	refused(saveRequest(sam, 'a', { build: level4, note: '', version: V }), 'stale', /another tab/); // a second first save
	save(level4);
	refused(saveRequest(sam, 'a', { build: respelled, note: '', version: first }), 'stale', /another tab/);
	refused(sendRequest(sam, 'a', first), 'stale');
	assert.deepEqual(open()!.proposed, level4);
});

test('a first save has to start from the build as it is now', () => {
	assert.equal(saveAsDm(dm, 'a', { build: respelled, version: V }).ok, true);
	refused(saveRequest(sam, 'a', { build: level4, note: '', version: V }), 'stale');
	assert.equal(open(), null);
});

test('the same save twice is fine, since the first answer can get lost', () => {
	const post = { build: level4, note: 'Dexterity', version: V };
	const [first, second] = [saveRequest(sam, 'a', post), saveRequest(sam, 'a', post)];
	assert.ok(first.ok);
	assert.deepEqual(second, first);
	assert.equal(requests().length, 1);
	refused(saveRequest(sam, 'a', { ...post, note: 'Another note' }), 'stale');
});

test('what the DM has, the player can not change until they take it back', () => {
	refused(sendRequest(sam, 'a', V), 'gone');
	refused(takeBackRequest(sam, 'a'), 'gone');
	const version = send();
	for (const r of [saveRequest(sam, 'a', { build: respelled, note: '', version }), sendRequest(sam, 'a', version), discardRequest(sam, 'a')]) refused(r, 'gone', /can't be changed now/);
	assert.deepEqual(takeBackRequest(sam, 'a'), { ok: true });
	assert.equal(open()!.state, 'draft');
	refused(takeBackRequest(sam, 'a'), 'gone');
	assert.deepEqual(discardRequest(sam, 'a'), { ok: true });
	assert.equal(requests().length, 0);
	refused(discardRequest(sam, 'a'), 'gone');
});

test('accepting and taking back at the same time: one of them wins', () => {
	const version = send();
	takeBackRequest(sam, 'a');
	refused(acceptRequest(dm, 'a', version), 'gone');
	refused(returnRequest(dm, 'a', 'No.'), 'gone');
	assert.deepEqual(row().build, approved);

	sendRequest(sam, 'a', version);
	assert.equal(acceptRequest(dm, 'a', version).ok, true);
	const after = everything();
	refused(acceptRequest(dm, 'a', version), 'gone');
	refused(takeBackRequest(sam, 'a'), 'gone');
	refused(discardRequest(dm, 'a'), 'gone');
	assert.deepEqual(everything(), after);
});

test('the DM accepts only what they looked at', () => {
	const seen = send();
	takeBackRequest(sam, 'a');
	send(respelled);
	refused(acceptRequest(dm, 'a', seen), 'stale', /look again/);
	assert.deepEqual(row().build, approved);
});

test('a request that no longer starts from the approved build is not accepted', () => {
	const version = send();
	db.update(characters).set({ build: respelled }).run(); // nothing in the app does this
	refused(acceptRequest(dm, 'a', version), 'stale');
	assert.deepEqual(row().build, respelled);
});

// ---- Nothing to send

test('a request without changes is not sent', () => {
	const nothing = (build: Build) => refused(sendRequest(sam, 'a', save(build)), 'nothing', /Nothing has changed yet/);
	nothing(approved);
	save(level4);
	nothing(approved);
	// Taking something out and putting it back leaves it at the end, and can turn the parts around.
	const { version: v, ...rest } = approved;
	nothing({ ...rest, version: v, spells: [...approved.spells.slice(1), approved.spells[0]], skills: [...approved.skills].reverse(), feats: [...approved.feats].reverse() });
	assert.equal(sendRequest(sam, 'a', save({ ...approved, skills: ['athletics', 'insight'] })).ok, true);
});

test('something picked twice is not the same as two things', () => {
	const twice = (...ids: string[]): Build => ({ ...approved, spells: picks('paladin', ...ids) });
	db.update(characters).set({ build: twice('p3', 'p3', 'p4') }).run();
	assert.equal(sendRequest(sam, 'a', save(twice('p3', 'p4', 'p4'))).ok, true);
});

test('what the DM allowed is not a change by the player', () => {
	send(broken);
	assert.equal(changeRequestBuild(C, 'a', (b) => allow(b, { code: 'x', message: 'y' }, 'Fine')), true);
	returnRequest(dm, 'a', 'Take another one.');
	refused(sendRequest(sam, 'a', save(approved)), 'nothing');
	assert.equal(open()!.proposed.allowed!.length, 1, 'what the DM allowed stays while the player goes on');
});

// ---- The rules

test('a broken rule stops the DM until it is allowed, and an open choice does not', () => {
	const { lookup } = loadContent(C);
	refused(acceptRequest(dm, 'a', send(broken)), 'blocked');
	assert.deepEqual(row().build, approved);
	const [problem, ...more] = reviewBuild(broken, lookup).problems;
	assert.equal(more.length, 0);
	assert.equal(changeRequestBuild(C, 'a', (b) => allow(b, problem, 'A reward')), true);
	const { version, proposed } = open()!;
	assert.ok(reviewBuild(proposed, lookup).toSettle.length);
	assert.deepEqual(acceptRequest(dm, 'a', version), { ok: true });
	assert.deepEqual(row().build!.allowed, [{ code: problem.code, message: problem.message, reason: 'A reward' }]);
});

test('the library can change between sending and accepting', () => {
	const version = send(withFeat(feat4('grappler', { asi: { str: 1 } })));
	setEntry('grappler', { featKind: 'general', raises: ['str', 'dex'], prereq: { minLevel: 4, anyAbility: { str: 20 } } });
	refused(acceptRequest(dm, 'a', version), 'blocked');
	setEntry('grappler', { featKind: 'general', raises: ['str', 'dex'], prereq: { minLevel: 4 } });
	assert.equal(acceptRequest(dm, 'a', version).ok, true);
});

test('what a request adds or takes out stays in the library while it is open', () => {
	entry({ id: 'p7', type: 'spell', name: 'p7', level: 1, classes: ['paladin'] });
	save({ ...approved, spells: picks('paladin', 'p7', 'p4', 'p5', 'p6') });
	for (const id of ['p7', 'p3']) assert.equal(removeEntry(C, id).ok, false, id);
	discardRequest(sam, 'a');
	assert.equal(removeEntry(C, 'p7').ok, true);
});

// ---- What the DM changes themselves

test('the DM changes a character at once', () => {
	refused(saveAsDm(dm, 'a', { build: { ...approved, spells: [...approved.spells].reverse() }, version: V }), 'nothing');
	refused(saveAsDm(dm, 'a', { build: broken, version: V }), 'blocked');
	assert.deepEqual(row().build, approved);
	assert.deepEqual(saveAsDm(dm, 'a', { build: level4, version: V }), { ok: true });
	assert.deepEqual(row().build, level4);
	refused(saveAsDm(dm, 'a', { build: respelled, version: V }), 'stale');
	assert.equal(requests().length, 0);
});

test('an open request keeps the approved build as it is', () => {
	for (const state of ['draft', 'submitted', 'returned'] as const) {
		if (state === 'draft') save(level4);
		if (state === 'submitted') sendRequest(sam, 'a', open()!.version);
		if (state === 'returned') returnRequest(dm, 'a', 'Look again.');
		assert.equal(open()!.state, state);
		assert.equal(changeBuild(C, 'a', () => respelled), false);
		assert.equal(setOwner(C, 'a', kit.id), 'open-request');
		refused(saveAsDm(dm, 'a', { build: respelled, version: V }), 'gone', /open request first/);
		assert.deepEqual(setAcBonus(dm, 'a', 1), { ok: false, message: 'Finish or discard the open request first.' });
		// Only what the DM was sent is theirs to change: anything else would pull the page from under the player.
		assert.equal(changeRequestBuild(C, 'a', (b) => b), state === 'submitted');
	}
	assert.deepEqual([row().build, row().ownerId, row().acChange], [approved, sam.id, null]);
	assert.deepEqual(discardRequest(dm, 'a'), { ok: true });
	assert.equal(changeRequestBuild(C, 'a', (b) => b), false);
	assert.equal(setOwner(C, 'a', kit.id), 'saved');
	assert.equal(setAcBonus(dm, 'a', 1).ok, true);
	assert.equal(changeBuild(C, 'a', () => respelled), true);
});

test('a request outlives its player, and nobody inherits it', () => {
	const version = send();
	assert.equal(removePlayer(C, sam.id), true);
	assert.deepEqual([open()!.state, waitingRequests(C)[0].owner], ['submitted', null]);
	refused(takeBackRequest(sam, 'a'), 'not-yours');
	assert.deepEqual(unclaimed(C), []);
	assert.equal(giveCharacter(C, 'a', kit.id), 'gone');
	assert.equal(row().ownerId, null);
	refused(returnRequest(dm, 'a', 'Look again.'), 'gone', /Nobody plays/);
	assert.equal(discardRequest(dm, 'a').ok, true);
	assert.deepEqual(unclaimed(C).map((c) => c.id), ['a']);
	assert.equal(giveCharacter(C, 'a', kit.id), 'given');
	refused(sendRequest(kit, 'a', version), 'gone');
});

test('the DM can still accept what a removed player sent', () => {
	const version = send();
	removePlayer(C, sam.id);
	assert.equal(acceptRequest(dm, 'a', version).ok, true);
	assert.deepEqual(row().build, level4);
});

// ---- What the character carries

test('accepting leaves the equipment alone, and armor class follows what is worn then', () => {
	const leather: Item = { id: 'i1', entryId: 'leather', name: 'Leather', count: 1 };
	entry({ id: 'leather', type: 'equipment', name: 'Leather', armor: { base: 11, dexCap: null } });
	db.update(characters).set({ items: [leather], equipment: 'Money: 5 gp' }).run();
	const ac = () => reviewBuild(row().build!, loadContent(C).lookup, null, row().items).sheet.ac;
	assert.equal(ac(), 9);
	const version = send();
	assert.equal(changeItem(sam, 'a', { kind: 'use', id: 'i1', on: true }).ok, true);
	assert.equal(changeItem(dm, 'a', { kind: 'add', name: 'Rope', count: 1 }).ok, true);
	assert.equal(ac(), 10);
	const { items, acChange, equipment } = row();
	assert.equal(acChange!.text, 'put on Leather. Armor class 9 → 10.');
	assert.equal(acceptRequest(dm, 'a', version).ok, true);
	assert.equal(ac(), 11);
	assert.deepEqual([row().items, row().acChange, row().equipment], [items, acChange, equipment]);
	assert.deepEqual([row().build!.armor, row().build!.shield], [undefined, undefined], 'what is worn never gets into the build');
});
