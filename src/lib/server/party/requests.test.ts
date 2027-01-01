// Run with: npm run test:party
// Requests to change an accepted character, in an empty database in memory.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { addLevel } from '../../builder/edits.ts';
import { entries as library, paladin, picks, spell } from '../../rules/fixtures.ts';
import type { Build, Entry, FeatPick, Item } from '../../rules/types.ts';
import type { EntryData } from '../db/schema.ts';

process.env.DATABASE_PATH = ':memory:';
const { db, schema } = await import('../db/index.ts');
const { loadContent } = await import('../content.ts');
const { removePlayer } = await import('../auth/store.ts');
const { removeEntry } = await import('../library/store.ts');
const { allow, disallow, reviewBuild } = await import('./core.ts');
const { changeItem, setAcBonus } = await import('./equipment.ts');
const { changeBuild, getCharacter, giveCharacter, listParty, setOwner, unclaimed, versionOf } = await import('./store.ts');
const { dayOf, homeRequests, requestFor } = await import('./request-view.ts');
const { acceptRequest, changeRequestBuild, discardRequest, latestSwap, openRequest, returnRequest, saveAsDm, saveRequest, saveSwap, sendRequest, takeBackRequest, waitingRequests } = await import('./requests.ts');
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
/** A swap, which needs no approval. */
const respelled: Build = { ...approved, spells: picks('paladin', 'p3', 'p4', 'p5', 'p7') };
/** A change that does. */
const reskilled: Build = { ...respelled, skills: ['athletics', 'insight'] };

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

/** These two as from a page that has just loaded. */
const discard = (me: typeof sam, id = 'a') => discardRequest(me, id, openRequest(C, id)?.version ?? '');
const giveBack = (me: typeof sam, note: string, id = 'a') => returnRequest(me, id, { note, version: openRequest(C, id)?.version ?? '' });

beforeEach(() => {
	db.delete(characters).run();
	db.delete(entries).run();
	db.delete(users).run();
	for (const u of [dm, sam, kit, otherDm]) db.insert(users).values({ ...u, username: u.id, name: u.id, passwordHash: 'x' }).run();
	library.forEach(entry);
	entry(spell('p7', 1, 'paladin'));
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
	assert.deepEqual(giveBack(dm, ' Pick a spell too. '), { ok: true });
	assert.deepEqual([open()!.state, open()!.dmNote, open()!.playerNote], ['returned', 'Pick a spell too.', 'Dexterity']);

	const third = save({ ...level4, spells: [...level4.spells, ...picks('paladin', 'p7')] });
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
		const saved = saveRequest(me, id, { build: reskilled, note: '', version: V });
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
		giveBack(me, 'No.'),
		acceptRequest(me, 'a', version),
		saveAsDm(me, 'a', { build: respelled, version: V })
	];
	const stages: (() => string)[] = [() => V, () => save(broken), () => send(broken), () => (giveBack(dm, 'Why?'), open()!.version)];
	for (const stage of stages) {
		const version = stage();
		const before = everything();
		for (const r of [...asPlayer(kit, version), ...asDm(kit, version), discard(kit), ...asDm(sam, version), ...asPlayer(dm, version)]) refused(r, 'not-yours');
		// A DM of another campaign doesn't even learn that the character exists.
		for (const r of [...asPlayer(otherDm, version), ...asDm(otherDm, version), discard(otherDm)]) refused(r, 'gone');
		assert.deepEqual(everything(), before);
	}
});

test('an imported draft has no requests, and an open request is not a draft', () => {
	character('b', { build: null });
	db.insert(changeRequests).values({ id: 'import', characterId: 'b', kind: 'import', state: 'submitted', proposed: approved, imported: { key: 'b', from: 'Paper', numbers: {}, toSettle: [] } }).run();
	const before = everything();
	for (const me of [sam, dm, kit])
		for (const r of [saveRequest(me, 'b', { build: level4, note: '', version: V }), sendRequest(me, 'b', V), takeBackRequest(me, 'b'), discard(me, 'b'), giveBack(me, 'No.', 'b'), acceptRequest(me, 'b', V), saveAsDm(me, 'b', { build: level4, version: V }), discard(me, 'nobody')])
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
	discard(sam);
	save({ ...level4, bonuses: { ac: 9 } });
	assert.deepEqual(open()!.proposed.bonuses, { ac: 1 });
	discard(sam);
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
	for (const note of ['', '  ', 'x'.repeat(1001)]) refused(giveBack(dm, note), 'invalid', /1,000/);
	assert.equal(open()!.state, 'submitted');
	assert.equal(giveBack(dm, 'x'.repeat(1000)).ok, true);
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
	for (const r of [saveRequest(sam, 'a', { build: respelled, note: '', version }), sendRequest(sam, 'a', version), discard(sam)]) refused(r, 'gone', /can't be changed now/);
	assert.deepEqual(takeBackRequest(sam, 'a'), { ok: true });
	assert.equal(open()!.state, 'draft');
	refused(takeBackRequest(sam, 'a'), 'gone');
	assert.deepEqual(discard(sam), { ok: true });
	assert.equal(requests().length, 0);
	refused(discard(sam), 'gone');
});

test('accepting and taking back at the same time: one of them wins', () => {
	const version = send();
	takeBackRequest(sam, 'a');
	refused(acceptRequest(dm, 'a', version), 'gone');
	refused(giveBack(dm, 'No.'), 'gone');
	assert.deepEqual(row().build, approved);

	sendRequest(sam, 'a', version);
	assert.equal(acceptRequest(dm, 'a', version).ok, true);
	const after = everything();
	refused(acceptRequest(dm, 'a', version), 'gone');
	refused(takeBackRequest(sam, 'a'), 'gone');
	refused(discard(dm), 'gone');
	assert.deepEqual(everything(), after);
});

test('the DM accepts only what they looked at', () => {
	const seen = send();
	takeBackRequest(sam, 'a');
	send(reskilled);
	refused(acceptRequest(dm, 'a', seen), 'stale', /look again/);
	assert.deepEqual(row().build, approved);
});

test('a request that no longer starts from the approved build is not accepted', () => {
	const version = send();
	db.update(characters).set({ build: respelled }).run(); // nothing in the app does this
	refused(acceptRequest(dm, 'a', version), 'stale');
	assert.deepEqual(row().build, respelled);
	assert.equal(swap(sam, { ...respelled, spells: picks('paladin', 'p3', 'p4', 'p6', 'p7') }).ok, true);
	refused(acceptRequest(dm, 'a', open()!.version), 'stale'); // a swap doesn't hide it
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
	giveBack(dm, 'Take another one.');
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
	save({ ...approved, spells: picks('paladin', 'p7', 'p4', 'p5', 'p6') });
	for (const id of ['p7', 'p3']) assert.equal(removeEntry(C, id).ok, false, id);
	discard(sam);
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

test('the DM can break a rule on purpose, with a reason for exactly that rule', () => {
	const [problem] = reviewBuild(broken, loadContent(C).lookup).problems;
	const { code, message } = problem;
	const as = (allow: unknown) => saveAsDm(dm, 'a', { build: broken, version: V, allow: allow as [] });
	for (const allow of [[], [{ code, message, reason: ' ' }], [{ code, message, reason: 'x'.repeat(301) }], [{ code, message, reason: 5 }], [{ code, message: 'Another problem.', reason: 'Fine' }]]) refused(as(allow), 'blocked');
	assert.deepEqual(row().build, approved);

	assert.deepEqual(as([{ code, message, reason: ' A gift ' }, { code: 'points', message: 'Not a problem here.', reason: 'Fine' }]), { ok: true });
	assert.deepEqual(row().build!.allowed, [{ code, message, reason: 'A gift' }]);
	assert.ok(reviewBuild(row().build!, loadContent(C).lookup).canAccept);
	refused(saveAsDm(sam, 'a', { build: broken, version: versionOf(row().build!), allow: [{ code, message, reason: 'Please' }] }), 'not-yours');
});

test('an open request keeps the approved build as it is', () => {
	for (const state of ['draft', 'submitted', 'returned'] as const) {
		if (state === 'draft') save(level4);
		if (state === 'submitted') sendRequest(sam, 'a', open()!.version);
		if (state === 'returned') giveBack(dm, 'Look again.');
		assert.equal(open()!.state, state);
		assert.equal(changeBuild(C, 'a', () => respelled), false);
		assert.equal(setOwner(C, 'a', kit.id), 'open-request');
		refused(saveAsDm(dm, 'a', { build: respelled, version: V }), 'gone', /open request first/);
		assert.deepEqual(setAcBonus(dm, 'a', 1), { ok: false, message: 'Finish or discard the open request first.' });
		// Only what the DM was sent is theirs to change: anything else would pull the page from under the player.
		assert.equal(changeRequestBuild(C, 'a', (b) => b), state === 'submitted');
	}
	assert.deepEqual([row().build, row().ownerId, row().acChange], [approved, sam.id, null]);
	assert.deepEqual(discard(dm), { ok: true });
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
	refused(giveBack(dm, 'Look again.'), 'gone', /Nobody plays/);
	assert.equal(discard(dm).ok, true);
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

// ---- Swaps, which skip the DM

const SWAPPED = 'A spell or mastery swap changed this request. Check it and send it again.';
const swap = (me: typeof sam, build: unknown = respelled) => saveSwap(me, 'a', { build, version: versionOf(row().build!) });
/** What the latest swap took out and brought in. */
const last = () => latestSwap('a', loadContent(C).lookup)?.swaps.map((s) => [s.out, s.in]) ?? null;
const spellIds = (b: Build) => b.spells.map((p) => p.spellId);

test('the player and the DM swap at once, and nobody else', () => {
	for (const me of [sam, dm]) {
		db.delete(changeRequests).run();
		db.update(characters).set({ build: approved }).run();
		assert.deepEqual(swap(me), { ok: true });
		assert.deepEqual(row().build, respelled);
		assert.deepEqual(requests().map((r) => [r.kind, r.state, r.base, r.proposed]), [['swap', 'approved', approved, respelled]]);
		assert.ok(Math.abs(latestSwap('a', loadContent(C).lookup)!.at.getTime() - Date.now()) < 5000);
		assert.deepEqual([last(), open()], [[[['p6'], ['p7']]], null]);
	}
	const before = everything();
	refused(swap(kit, approved), 'not-yours');
	refused(swap(otherDm, approved), 'gone');
	assert.deepEqual(everything(), before);
});

test('what is not a swap is refused, whoever asks', () => {
	const before = everything();
	for (const me of [sam, dm]) {
		refused(swap(me, level4), 'invalid', /can't be saved as a swap/);
		refused(swap(me, { ...approved, spells: [...approved.spells, ...picks('paladin', 'p7')] }), 'invalid');
		refused(swap(me, reskilled), 'invalid');
		refused(swap(me, 'nonsense'), 'invalid');
		refused(swap(me, approved), 'nothing');
	}
	assert.deepEqual(everything(), before);
	assert.equal(last(), null);
});

test('what can not come from the page stays as it was', () => {
	swap(sam, { ...respelled, name: 'Hacker', bonuses: { ac: 9 }, allowed: [{ code: 'x', message: 'x', reason: 'x' }] });
	assert.deepEqual(row().build, respelled);
});

test('a swap from an old page is refused, and the same one twice is fine', () => {
	assert.equal(saveSwap(sam, 'a', { build: respelled, version: V }).ok, true);
	assert.equal(saveSwap(sam, 'a', { build: respelled, version: V }).ok, true, 'the first answer can get lost');
	assert.equal(requests().length, 1);
	refused(saveSwap(sam, 'a', { build: { ...approved, spells: picks('paladin', 'p3', 'p4', 'p7', 'p6') }, version: V }), 'stale');
});

test('a swap is carried into the open request, which can still be accepted', () => {
	for (const me of [sam, dm]) {
		db.delete(changeRequests).run();
		db.update(characters).set({ build: approved }).run();
		const version = send();
		assert.deepEqual(swap(me), { ok: true });
		const r = open()!;
		assert.deepEqual([r.state, r.kind, r.base, r.dmNote], ['submitted', 'level-up', row().build, null]);
		assert.deepEqual(r.proposed, { ...level4, spells: respelled.spells });
		refused(acceptRequest(dm, 'a', version), 'stale');
		assert.deepEqual(acceptRequest(dm, 'a', r.version), { ok: true });
		assert.deepEqual(row().build, { ...level4, spells: respelled.spells });
		assert.deepEqual(last(), [[['p6'], ['p7']]], 'the level-up is not a swap');
	}
});

test('a request the swap breaks goes back to the player', () => {
	// The request already has another spell where the swapped one was, so now it has one too many.
	entry(spell('p8', 1, 'paladin'));
	const full = { ...level4, spells: picks('paladin', 'p3', 'p4', 'p5', 'p8', 'p1') };
	send(full);
	assert.equal(swap(dm).ok, true);
	assert.deepEqual([open()!.state, open()!.dmNote, spellIds(open()!.proposed)], ['returned', SWAPPED, ['p3', 'p4', 'p5', 'p8', 'p1', 'p7']]);
	assert.deepEqual([shown(sam)!.bySwap, shown(dm)!.bySwap], [true, true]);

	// The player's own work isn't touched by this, and nothing is said about it.
	db.delete(changeRequests).run();
	db.update(characters).set({ build: approved }).run();
	save(full);
	assert.equal(swap(sam).ok, true);
	assert.deepEqual([open()!.state, open()!.dmNote], ['draft', null]);
});

test('without a player there is nobody to give a request back to', () => {
	entry(spell('p8', 1, 'paladin'));
	send({ ...level4, spells: picks('paladin', 'p3', 'p4', 'p5', 'p8', 'p1') });
	removePlayer(C, sam.id);
	assert.equal(swap(dm).ok, true);
	assert.deepEqual([open()!.state, shown(dm)!.review!.canAccept], ['submitted', false]);
});

test('a request with only a swap is saved at once', () => {
	const version = save(respelled, 'For the crypt');
	assert.deepEqual(sendRequest(sam, 'a', version), { ok: true });
	assert.deepEqual(row().build, respelled);
	assert.equal(open(), null);
	assert.deepEqual(requests().map((r) => [r.kind, r.state]), [['swap', 'approved']]);
	assert.deepEqual(home(dm), []);
});

test('the DM who changes only a swap leaves the same note', () => {
	assert.deepEqual(saveAsDm(dm, 'a', { build: respelled, version: V }), { ok: true });
	assert.deepEqual(last(), [[['p6'], ['p7']]]);
	assert.deepEqual(saveAsDm(dm, 'a', { build: reskilled, version: versionOf(respelled) }), { ok: true });
	assert.equal(requests().length, 1, 'another change is no swap');
});

test('a swap drops what the DM allowed and nothing needs any more', () => {
	const strange = { ...approved, spells: picks('paladin', 'p3', 'p4', 'p5', 'w1') }; // w1 isn't a paladin's
	const build = allow(strange, reviewBuild(strange, loadContent(C).lookup).problems[0], 'A gift');
	db.update(characters).set({ build }).run();
	assert.equal(swap(sam, { ...build, spells: approved.spells }).ok, true);
	assert.deepEqual(row().build, approved);
});

test('only the latest swap is shown', () => {
	swap(sam);
	swap(dm, approved);
	assert.deepEqual(last(), [[['p7'], ['p6']]]);
	character('b');
	assert.equal(latestSwap('b', loadContent(C).lookup), null);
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
	const { items, equipment } = row();
	assert.equal(row().acChange!.text, 'put on Leather. Armor class 9 → 10.');
	assert.equal(acceptRequest(dm, 'a', version).ok, true);
	assert.equal(ac(), 11);
	assert.deepEqual([row().items, row().equipment], [items, equipment]);
	assert.equal(row().acChange!.text, 'level-up accepted. Armor class 10 → 11.');
	assert.deepEqual([row().build!.armor, row().build!.shield], [undefined, undefined], 'what is worn never gets into the build');
});

test('the sheet says so when a change by the player or the DM moves armor class', () => {
	const dex = (n: number): Build => ({ ...approved, baseScores: { ...approved.baseScores, dex: approved.baseScores.dex + n } });
	const text = () => row().acChange?.text;
	assert.equal(saveAsDm(dm, 'a', { build: respelled, version: V }).ok, true);
	assert.equal(text(), undefined, 'the number is the same');
	assert.equal(saveAsDm(dm, 'a', { build: dex(3), version: versionOf(respelled) }).ok, true);
	assert.equal(text(), 'changed by the DM. Armor class 9 → 11.');
	assert.equal(acceptRequest(dm, 'a', send(approved)).ok, true);
	assert.equal(text(), 'change accepted. Armor class 11 → 9.');
});

// ---- What must not get lost or slip through

test('a tab that loaded before the note was written can not wipe it', () => {
	const post = { build: level4, note: '' };
	const old = saveRequest(sam, 'a', { ...post, version: V });
	assert.ok(old.ok);
	const noted = saveRequest(sam, 'a', { ...post, note: 'Why I want this', version: old.version });
	assert.ok(noted.ok);
	assert.notEqual(noted.version, old.version);
	refused(saveRequest(sam, 'a', { build: respelled, note: '', version: old.version }), 'stale');
	refused(sendRequest(sam, 'a', old.version), 'stale');
	assert.equal(open()!.playerNote, 'Why I want this');
	assert.deepEqual(saveRequest(sam, 'a', { ...post, note: 'Why I want this', version: old.version }), noted); // the same save again
	assert.equal(open()!.version, noted.version);
});

test('the DM can not accept or return a request whose note has changed', () => {
	const seen = send();
	takeBackRequest(sam, 'a');
	assert.deepEqual(sendRequest(sam, 'a', save(level4, 'Not yet: I have a question')), { ok: true });
	refused(acceptRequest(dm, 'a', seen), 'stale', /look again/);
	refused(returnRequest(dm, 'a', { note: 'Fine, but', version: seen }), 'stale', /look again/);
	assert.equal(open()!.state, 'submitted');
	assert.equal(giveBack(dm, 'Ask away.').ok, true);
});

test('newer work is not discarded from an old page', () => {
	const old = save(level4);
	const now = save(level4, 'Hours of work');
	for (const me of [sam, dm]) refused(discardRequest(me, 'a', old), 'stale', /look again/);
	assert.equal(open()!.playerNote, 'Hours of work');
	assert.deepEqual(discardRequest(sam, 'a', now), { ok: true });
	refused(discardRequest(sam, 'a', now), 'gone');
});

test('a change that nobody would see is not sent, and not saved by the DM', () => {
	const rolls: Build = { ...approved, classes: approved.classes.map((c) => ({ ...c, hpRolls: [10, 9, 8] })) }; // while the average counts
	const unprepared: Build = { ...approved, spells: approved.spells.map((p) => ({ ...p, prepared: false })) };
	for (const build of [rolls, unprepared]) {
		refused(sendRequest(sam, 'a', save(build)), 'nothing', /Nothing has changed yet/);
		discard(sam);
		refused(saveAsDm(dm, 'a', { build, version: V }), 'nothing');
	}
	assert.deepEqual(row().build, approved);
});

test('what the DM allowed goes when the approved build no longer needs it', () => {
	const { lookup } = loadContent(C);
	send(broken);
	const [problem] = reviewBuild(broken, lookup).problems;
	changeRequestBuild(C, 'a', (b) => allow(b, problem, 'For the finale'));
	giveBack(dm, 'On second thought, take another one.');
	acceptRequest(dm, 'a', send(level4));
	assert.equal(row().build!.allowed, undefined);
	refused(saveAsDm(dm, 'a', { build: broken, version: versionOf(row().build!) }), 'blocked');

	const allowed = [{ code: problem.code, message: problem.message, reason: 'Fine' }, { code: 'x', message: 'y', reason: 'Old' }];
	db.update(characters).set({ build: { ...broken, allowed } }).run();
	assert.equal(saveAsDm(dm, 'a', { build: { ...broken, skills: ['athletics', 'insight'] }, version: versionOf({ ...broken, allowed }) }).ok, true);
	assert.deepEqual(row().build!.allowed, allowed.slice(0, 1));
});

test('two problems that read the same are allowed one by one', () => {
	const { lookup } = loadContent(C);
	const problemsOf = () => reviewBuild(open()!.proposed, lookup).problems;
	const three = { asi: { str: 1, con: 1, cha: 1 } };
	send({ ...approved, classes: [{ ...approved.classes[0], level: 8 }], feats: [...approved.feats, feat4('ability-score-improvement', three), { ...feat4('ability-score-improvement', three), classLevel: 8 }] });
	assert.deepEqual(problemsOf().map((i) => i.code), ['asi-shape', 'asi-shape']);
	changeRequestBuild(C, 'a', (b) => allow(b, problemsOf()[0], 'Once'));
	assert.equal(problemsOf().length, 1);
	changeRequestBuild(C, 'a', (b) => allow(b, problemsOf()[0], 'Twice'));
	assert.deepEqual(reviewBuild(open()!.proposed, lookup).allowed.map((i) => i.allowed), ['Once', 'Twice']);
	changeRequestBuild(C, 'a', (b) => disallow(b, reviewBuild(b, lookup).allowed[0]));
	assert.equal(problemsOf().length, 1);
});

test('a draft can still be saved after a feat in the library lost its spells', () => {
	const fey: Build = { ...withFeat(feat4('fey-touched', { asi: { cha: 1 } })), spells: [...approved.spells, { spellId: 'charm', grantedBy: 'fey-touched', prepared: true }] };
	save(fey);
	setEntry('fey-touched', { featKind: 'general', raises: ['int', 'wis', 'cha'] });
	save({ ...fey, skills: ['athletics', 'insight'] });
	assert.equal(open()!.proposed.spells.at(-1)!.spellId, 'charm');
});

// ---- What the pages show

const shown = (me: typeof sam, id = 'a') => requestFor(me, getCharacter(C, id)!, loadContent(C).lookup);
const home = (me: typeof sam) => homeRequests(me, listParty(C), loadContent(C).lookup);

test('nobody but its player and the DM learns that there is a request', () => {
	send(broken);
	for (const me of [kit, { ...kit, campaignId: 'other' }]) assert.deepEqual([shown(me), home(me)], [null, []]);
	assert.ok(shown(sam) && shown(dm));
	discard(dm);
	assert.deepEqual([shown(sam), shown(dm), home(sam), home(dm)], [null, null, [], []]);
});

test('the DM sees what was sent, and only then', () => {
	const version = save(level4, 'Quicker now.');
	assert.deepEqual([shown(dm)!.changes, shown(dm)!.review, shown(dm)!.playerNote, home(dm)], [null, null, '', []], 'unfinished work stays with the player');
	assert.deepEqual([shown(sam)!.state, shown(sam)!.playerNote], ['draft', 'Quicker now.']);
	assert.ok(shown(sam)!.changes);

	sendRequest(sam, 'a', version);
	const r = shown(dm)!;
	assert.deepEqual([r.state, r.title, r.level, r.owner, r.playerNote, r.version], ['submitted', 'level 3 → 4', 4, sam.id, 'Quicker now.', version]);
	assert.ok(r.changes!.choices.some((c) => c.label === 'Classes' && c.after === 'Paladin 4'));
	assert.ok(r.changes!.numbers.some((c) => c.label === 'Dexterity' && c.before === '9' && c.after === '11'));
	assert.deepEqual([r.review!.canAccept, r.review!.problems.length, r.review!.toSettle.length], [true, 0, 1]);
	assert.equal(shown(sam)!.review, null, 'the review is for the DM');

	giveBack(dm, 'Why Dexterity?');
	assert.deepEqual([shown(dm)!.state, shown(dm)!.changes, shown(dm)!.dmNote], ['returned', null, 'Why Dexterity?']);
	assert.deepEqual([shown(sam)!.state, shown(sam)!.dmNote], ['returned', 'Why Dexterity?']);
});

test('a broken rule keeps a request from being accepted until it is allowed', () => {
	send(broken);
	const [problem] = shown(dm)!.review!.problems;
	assert.equal(shown(dm)!.review!.canAccept, false);
	changeRequestBuild(C, 'a', (b) => allow(b, problem, 'A gift.'));
	const { review, version } = shown(dm)!;
	assert.deepEqual([review!.canAccept, review!.allowed.map((i) => i.allowed)], [true, ['A gift.']]);
	assert.equal(acceptRequest(dm, 'a', version).ok, true);
});

test('numbers go by what is worn now, and a change that is no level-up says so', () => {
	save(respelled);
	const { title, level, changes } = shown(sam)!;
	assert.deepEqual([title, level], ['changes', null]);
	assert.deepEqual(changes!.numbers, []);
	entry({ id: 'chain', type: 'equipment', name: 'Chain Shirt', armor: { base: 13, dexCap: 2 } });
	db.update(characters).set({ items: [{ id: 'i', entryId: 'chain', name: 'Chain Shirt', count: 1, inUse: true }] }).run();
	save(level4);
	assert.deepEqual(shown(sam)!.changes!.numbers.filter((c) => c.label === 'Armor class'), [{ label: 'Armor class', before: '12', after: '13' }]);
});

test('the home page lists what waits for the DM, and a player’s own requests', () => {
	character('b', { name: 'Birch' });
	save(broken);
	assert.deepEqual(home(sam).map((r) => [r.id, r.name, r.title, r.state]), [['a', 'Test a', 'level 3 → 4', 'draft']]);
	sendRequest(sam, 'a', open()!.version);
	assert.deepEqual(home(dm).map((r) => [r.id, r.owner, r.state, r.problems, r.toSettle > 0]), [['a', sam.id, 'submitted', 1, true]]);
	assert.deepEqual([home(sam)[0].problems, home(sam)[0].toSettle], [0, 0], 'the counts are for the DM');
	assert.deepEqual(home(sam)[0].state, 'submitted');
	giveBack(dm, 'No.');
	assert.deepEqual([home(dm), home(sam)[0].state], [[], 'returned']);
});

test('an unfinished request of a removed player shows up for the DM, who can only discard it', () => {
	save(level4, 'Secret plan');
	removePlayer(C, sam.id);
	assert.deepEqual(home(dm).map((r) => [r.id, r.owner, r.state]), [['a', null, 'draft']]);
	const r = shown(dm)!;
	assert.deepEqual([r.state, r.owner, r.playerNote, r.changes, r.review], ['draft', null, '', null, null]);
	assert.equal(discardRequest(dm, 'a', r.version).ok, true);
	assert.deepEqual(home(dm), []);
});

test('days read as people say them', () => {
	const now = new Date(2026, 11, 30, 0, 30);
	assert.equal(dayOf(new Date(2026, 11, 30, 0, 5), now), 'today');
	assert.equal(dayOf(new Date(2026, 11, 29, 23, 50), now), 'yesterday');
	assert.equal(dayOf(new Date(2026, 11, 28, 23, 50), now), 'on 28 December');
	assert.equal(dayOf(new Date(2025, 11, 28), now), 'on 28 December 2025');
});
