// Run with: npm run test:party
// Reading equipment text, and changing the list in an empty database in memory.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { computeSheet, wear } from '../../rules/index.ts';
import type { Build, Entry, Item } from '../../rules/types.ts';
import type { EntryData } from '../db/schema.ts';

process.env.DATABASE_PATH = ':memory:';
const { db, schema } = await import('../db/index.ts');
const { builderEntries, loadContent } = await import('../content.ts');
const { getCharacter, saveDraft, versionOf } = await import('./store.ts');
const { changeItem, itemChoices, itemChangeFrom, readAllEquipment, setAcBonus, setTraining } = await import('./equipment.ts');
const { readItems } = await import('./read-items.ts');
migrate(db, { migrationsFolder: './drizzle' });

const C = 'test';
const { campaigns, users, entries, characters, changeRequests } = schema;
db.insert(campaigns).values({ id: C, name: 'Test', ruleset: '2024', options: { multiclassing: true } }).run();
const [dm, sam, kit] = (['dm', 'player', 'player'] as const).map((role, i) => ({ id: `u${i}`, role, campaignId: C }));
for (const u of [dm, sam, kit]) db.insert(users).values({ ...u, username: u.id, name: u.id, passwordHash: 'x' }).run();

const entry = (id: string, type: Entry['type'], name: string, data: EntryData = {}, status: 'approved' | 'suggested' = 'approved') =>
	db.insert(entries).values({ id, campaignId: C, type, name, source: 'Homebrew', data, status }).run();
const weapon = (kind: 'simple' | 'martial', ...properties: string[]): EntryData => ({ weapon: { kind, ranged: false, properties, mastery: 'Sap' } });
entry('orc', 'species', 'Orc', { speed: 30 });
entry('leather', 'equipment', 'Leather Armor', { armor: { base: 11, dexCap: null } });
entry('padded', 'equipment', 'Padded Armor', { armor: { base: 11, dexCap: null } });
entry('studded', 'equipment', 'Studded Leather Armor', { armor: { base: 12, dexCap: null } });
entry('half-plate', 'equipment', 'Half-Plate Armor', { armor: { base: 15, dexCap: 2 } });
entry('chain-mail', 'equipment', 'Chain Mail', { armor: { base: 16, dexCap: 0, strength: 13 } });
entry('shield', 'equipment', 'Shield', { shield: true });
entry('magic-shield', 'magic-item', 'Shield');
entry('light-hammer', 'equipment', 'Light Hammer', weapon('simple', 'light', 'thrown'));
entry('dagger', 'equipment', 'Dagger', weapon('simple', 'finesse', 'light', 'thrown'));
entry('rapier', 'equipment', 'Rapier', weapon('martial', 'finesse'));
entry('rope', 'equipment', 'Rope');
entry('staff', 'magic-item', 'Staff of Storms');
entry('moon-sword', 'equipment', 'Moon Sword', weapon('martial'), 'suggested');

const build = (over: Partial<Build> = {}): Build => ({
	version: 2, name: 'Ash', speciesId: 'orc', backgroundId: 'sage', abilityMethod: 'manual', baseScores: { str: 14, dex: 14, con: 10, int: 10, wis: 10, cha: 10 },
	backgroundBonuses: {}, classes: [{ classId: 'fighter', level: 3 }], hpMethod: 'average', feats: [], skills: [], expertise: [], options: [], spells: [], ...over
});
const item = (id: string, name: string, more: Partial<Item> = {}): Item => ({ id, entryId: id, name, count: 1, ...more });
const row = (id = 'a') => db.select().from(characters).where(eq(characters.id, id)).get()!;
const itemsOf = (id = 'a') => row(id).items!;
const find = (id: string) => itemsOf().find((i) => i.id === id);
const refused = (r: ReturnType<typeof changeItem>, message: RegExp) => {
	assert.ok(!r.ok, 'expected it to be refused');
	assert.match(r.message, message);
};
const accepted = (items: Item[] | null, over: Partial<typeof characters.$inferInsert> = {}) =>
	db.insert(characters).values({ id: 'a', campaignId: C, name: 'Ash', build: build(), ownerId: sam.id, items, ...over }).run();
const draft = (id: string, b: Build, over: Partial<typeof characters.$inferInsert> = {}) => {
	db.insert(characters).values({ id, campaignId: C, name: b.name, ...over }).run();
	db.insert(changeRequests).values({ id: `r-${id}`, characterId: id, kind: 'import', proposed: b, imported: { key: id, from: 'Paper', numbers: {}, toSettle: [] } }).run();
};

beforeEach(() => db.delete(characters).run());

// ---- Reading the text

const read = (text: string, over: Partial<Build> = {}) => readItems(text, build(over), { lookup: loadContent(C).lookup, catalog: loadContent(C).catalog() });
const studded = { base: 12, dexCap: null };
/** Without the ids, which are random. */
const plain = (items: Item[]) => items.map(({ id, ...i }) => (assert.ok(id), i));

test('equipment text becomes items, with what the build wears ticked', () => {
	const { items, rest } = read('Light Hammer, +1\n2 × Dagger\nStudded Leather\nShield\nOdd Stone\n\nMoney: 5 gp', { armor: studded });
	assert.deepEqual(plain(items), [
		{ entryId: 'light-hammer', name: 'Light Hammer', count: 1, inUse: true, bonus: 1 },
		{ entryId: 'dagger', name: 'Dagger', count: 2, inUse: true },
		{ entryId: 'studded', name: 'Studded Leather Armor', count: 1, inUse: true },
		{ entryId: 'shield', name: 'Shield', count: 1 },
		{ name: 'Odd Stone', count: 1 }
	]);
	assert.equal(rest, 'Money: 5 gp');
	assert.equal(new Set(items.map((i) => i.id)).size, 5);
});

test('names match in any case, with or without "Armor" and hyphens', () => {
	for (const name of ['Half Plate', 'half-plate', 'HALF PLATE ARMOR', 'Half-Plate Armor']) assert.equal(read(name).items[0].entryId, 'half-plate', name);
	assert.equal(read('leather').items[0].entryId, 'leather');
	assert.equal(read('Moon Sword').items[0].entryId, undefined, 'a suggestion is not in the library yet');
	assert.deepEqual(plain(read('Armor').items), [{ name: 'Armor', count: 1 }]);
});

test('nothing in the text is lost', () => {
	assert.deepEqual(plain(read('Odd Stone, +1\n3 x Torch\n0 × Dagger\n5000 × Arrow\nRope, +2').items), [
		{ name: 'Odd Stone, +1', count: 1 },
		{ name: 'Torch', count: 3 },
		{ name: '0 × Dagger', count: 1 },
		{ name: '5000 × Arrow', count: 1 },
		{ name: 'Rope, +2', count: 1 }
	]);
	assert.deepEqual(read(''), { items: [], rest: '' });
	assert.equal(read('Rope\nMoney: 5 gp\nOwes Kit 2 gp').rest, 'Money: 5 gp\nOwes Kit 2 gp');
	assert.equal(read('Rope\r\n\r\nMoney: 5 gp\r\n\r\nA map').rest, 'Money: 5 gp\n\nA map');
});

test('worn armor and a shield that the text does not mention are added', () => {
	const added = (over: Partial<Build>, text = 'Rope') => plain(read(text, over).items).slice(1);
	assert.deepEqual(added({ armor: { base: 16, dexCap: 0 }, shield: true }), [
		{ entryId: 'chain-mail', name: 'Chain Mail', count: 1, inUse: true },
		{ entryId: 'shield', name: 'Shield', count: 1, inUse: true }
	]);
	assert.deepEqual(added({ armor: { base: 11, dexCap: null } }), [{ entryId: 'leather', name: 'Leather Armor or Padded Armor', count: 1, inUse: true }]);
	assert.deepEqual(added({ armor: { base: 17, dexCap: 2 } }), [{ entryId: 'half-plate', name: 'Half-Plate Armor', count: 1, inUse: true, bonus: 2 }]);
	assert.deepEqual(added({ armor: { base: 40, dexCap: 0 } }), [], 'nothing in the library is like it');
});

test('what is read gives the armor class of the build', () => {
	const { lookup } = loadContent(C);
	const text = 'Leather\nHalf Plate, +1\nChain Mail\nShield';
	for (const armor of [undefined, { base: 11, dexCap: null }, { base: 16, dexCap: 2 }, { base: 16, dexCap: 0 }, { base: 15, dexCap: 2 }])
		for (const shield of [undefined, true]) {
			const b = build({ armor, shield });
			assert.equal(computeSheet(wear(b, read(text, b).items, lookup), lookup).ac, computeSheet(b, lookup).ac);
		}
});

// ---- Reading everyone's

test('reading everyone’s equipment, once', () => {
	accepted(null, { equipment: 'Studded Leather\nShield\n\nMoney: 1 gp', build: build({ armor: studded }) });
	draft('b', build({ name: 'Birch' }), { equipment: 'Rope' });
	draft('c', build({ name: 'Cedar' }), { equipment: 'Money: 2 gp', items: [] });
	const version = versionOf(row().build!);
	assert.deepEqual(readAllEquipment(C), { ok: true, read: 2 });
	assert.deepEqual([itemsOf().length, row().equipment, versionOf(row().build!)], [2, 'Money: 1 gp', version]);
	assert.deepEqual(plain(itemsOf('b')), [{ entryId: 'rope', name: 'Rope', count: 1 }]);
	assert.equal(row('c').equipment, 'Money: 2 gp');
	const before = itemsOf();
	assert.deepEqual(readAllEquipment(C), { ok: true, read: 0 });
	assert.deepEqual(itemsOf(), before);
});

test('one armor class that would change stops the reading for everyone', () => {
	draft('b', build({ name: 'Birch' }), { equipment: 'Rope' });
	accepted(null, { build: build({ armor: { base: 40, dexCap: 0 } }), equipment: 'Rope' });
	draft('c', { ...build({ name: 'Cedar' }), acOverride: 19 } as Build); // confirmed by hand in an older version
	assert.deepEqual(readAllEquipment(C), { ok: false, names: ['Ash', 'Cedar'] });
	assert.deepEqual(['a', 'b', 'c'].map((id) => [row(id).items, row(id).equipment]), [[null, 'Rope'], [null, 'Rope'], [null, '']]);
});

test('importing a character reads its equipment', () => {
	const imported = { key: 'k', from: 'Paper', numbers: {}, toSettle: [] };
	const save = (equipment: string) => saveDraft(C, { build: build({ armor: studded }), equipment, notes: '', imported });
	assert.equal(save('Studded Leather\n\nMoney: 5 gp'), 'added');
	const saved = () => db.select().from(characters).get()!;
	assert.deepEqual([plain(saved().items!), saved().equipment], [[{ entryId: 'studded', name: 'Studded Leather Armor', count: 1, inUse: true }], 'Money: 5 gp']);
	assert.equal(save('Studded Leather\nRope'), 'updated');
	assert.deepEqual([saved().items!.length, saved().equipment], [2, '']);
});

// ---- Changing the list

test('the player and the DM can change the list, and nobody else', () => {
	accepted([item('rope', 'Rope')]);
	assert.equal(changeItem(sam, 'a', { kind: 'count', id: 'rope', count: 2 }).ok, true);
	assert.equal(changeItem(dm, 'a', { kind: 'count', id: 'rope', count: 3 }).ok, true);
	refused(changeItem(kit, 'a', { kind: 'count', id: 'rope', count: 4 }), /Only this character's player and the DM/);
	refused(changeItem({ ...dm, campaignId: 'other' }, 'a', { kind: 'remove', id: 'rope' }), /isn't there/);
	refused(changeItem(dm, 'nobody', { kind: 'remove', id: 'rope' }), /isn't there/);
	assert.equal(find('rope')!.count, 3);
});

test('a draft and a list that has not been read yet can not be changed', () => {
	draft('b', build({ name: 'Birch' }), { items: [item('rope', 'Rope')], ownerId: sam.id });
	for (const who of [sam, dm]) refused(changeItem(who, 'b', { kind: 'remove', id: 'rope' }), /once the DM has accepted/);
	refused(changeItem(kit, 'b', { kind: 'remove', id: 'rope' }), /isn't there/);
	assert.equal(itemsOf('b').length, 1);
	accepted(null, { equipment: 'Studded Leather' });
	refused(changeItem(dm, 'a', { kind: 'add', name: 'Rope', count: 1 }), /hasn't been made into a list/);
	assert.deepEqual([row().items, row().equipment], [null, 'Studded Leather']);
});

test('putting on armor takes the other suit off, and says what changed', () => {
	accepted([item('leather', 'Leather', { inUse: true }), item('chain-mail', 'Chain Mail'), item('shield', 'Shield')]);
	const version = versionOf(row().build!);
	assert.deepEqual(changeItem(sam, 'a', { kind: 'use', id: 'chain-mail', on: true }), { ok: true, message: 'Leather came off.' });
	assert.deepEqual(itemsOf().map((i) => !!i.inUse), [false, true, false]);
	assert.equal(row().acChange!.text, 'put on Chain Mail. Armor class 13 → 16.');
	assert.ok(Math.abs(row().acChange!.at - Date.now()) < 5000);

	changeItem(sam, 'a', { kind: 'use', id: 'shield', on: true });
	assert.equal(row().acChange!.text, 'put on Shield. Armor class 16 → 18.');
	assert.equal(find('chain-mail')!.inUse, true);
	changeItem(sam, 'a', { kind: 'bonus', id: 'shield', bonus: 1 });
	assert.equal(row().acChange!.text, 'set the bonus of Shield to +1. Armor class 18 → 19.');
	changeItem(sam, 'a', { kind: 'remove', id: 'chain-mail' });
	assert.equal(row().acChange!.text, 'removed Chain Mail. Armor class 19 → 15.');
	const last = row().acChange;
	changeItem(sam, 'a', { kind: 'use', id: 'shield', on: true }); // already worn
	changeItem(sam, 'a', { kind: 'count', id: 'leather', count: 2 });
	assert.deepEqual(row().acChange, last);
	assert.equal(versionOf(row().build!), version);
});

test('adding from the library, and by name', () => {
	accepted([]);
	assert.deepEqual(changeItem(sam, 'a', { kind: 'add', entryId: 'dagger', name: 'ignored', count: 2 }), { ok: true, message: 'Added Dagger.' });
	changeItem(sam, 'a', { kind: 'add', entryId: 'chain-mail', name: '', count: 1 });
	changeItem(sam, 'a', { kind: 'add', name: '  Lucky \n coin ', count: 1 });
	assert.deepEqual(plain(itemsOf()), [
		{ entryId: 'dagger', name: 'Dagger', count: 2, inUse: true },
		{ entryId: 'chain-mail', name: 'Chain Mail', count: 1 },
		{ name: 'Lucky coin', count: 1 }
	]);
	assert.equal(row().acChange, null);
	for (const entryId of ['orc', 'moon-sword', 'nope']) refused(changeItem(sam, 'a', { kind: 'add', entryId, name: '', count: 1 }), /Pick something from the library/);
	for (const name of ['', '   ', 'x'.repeat(101)]) refused(changeItem(sam, 'a', { kind: 'add', name, count: 1 }), /name.*100 characters/);
	assert.equal(itemsOf().length, 3);
});

test('at most 100 items, and between 1 and 999 of each', () => {
	accepted(Array.from({ length: 100 }, (_, i) => ({ id: `i${i}`, name: 'Pebble', count: 1 })));
	refused(changeItem(sam, 'a', { kind: 'add', name: 'One more', count: 1 }), /at most 100/);
	changeItem(sam, 'a', { kind: 'remove', id: 'i0' });
	for (const count of [0, 1000, -1, 1.5, NaN]) {
		refused(changeItem(sam, 'a', { kind: 'add', name: 'One more', count }), /from 1 to 999/);
		refused(changeItem(sam, 'a', { kind: 'count', id: 'i1', count }), /from 1 to 999/);
	}
	refused(changeItem(sam, 'a', { kind: 'count', id: 'i0', count: 2 }), /no longer on the list/);
	assert.equal(changeItem(sam, 'a', { kind: 'count', id: 'i1', count: 999 }).ok, true);
	assert.equal(itemsOf().length, 99);
});

test('a bonus and a tick are for weapons, armor and shields', () => {
	accepted([item('rope', 'Rope'), item('dagger', 'Dagger'), item('staff', 'Staff of Storms')]);
	for (const id of ['rope', 'staff']) {
		refused(changeItem(sam, 'a', { kind: 'bonus', id, bonus: 1 }), /Only weapons, armor and shields/);
		refused(changeItem(sam, 'a', { kind: 'use', id, on: true }), /Only weapons, armor and shields/);
	}
	refused(changeItem(sam, 'a', { kind: 'bonus', id: 'dagger', bonus: 4 as 3 }), /from \+1 to \+3/);
	changeItem(sam, 'a', { kind: 'bonus', id: 'dagger', bonus: 2 });
	changeItem(sam, 'a', { kind: 'use', id: 'dagger', on: true });
	assert.deepEqual(find('dagger'), item('dagger', 'Dagger', { bonus: 2, inUse: true }));
	changeItem(sam, 'a', { kind: 'bonus', id: 'dagger', bonus: 0 });
	changeItem(sam, 'a', { kind: 'use', id: 'dagger', on: false });
	assert.deepEqual(find('dagger'), item('dagger', 'Dagger'));
});

test('a magic item can act as a weapon or armor', () => {
	accepted([item('staff', 'Staff of Storms'), item('rope', 'Rope'), item('leather', 'Leather', { inUse: true })]);
	changeItem(sam, 'a', { kind: 'actsAs', id: 'staff', entryId: 'light-hammer' });
	assert.deepEqual(find('staff'), item('staff', 'Staff of Storms', { actsAs: 'light-hammer', inUse: true }));
	changeItem(sam, 'a', { kind: 'bonus', id: 'staff', bonus: 2 });
	refused(changeItem(sam, 'a', { kind: 'actsAs', id: 'rope', entryId: 'dagger' }), /Only magic items/);
	for (const entryId of ['rope', 'staff', 'orc', 'nope']) refused(changeItem(sam, 'a', { kind: 'actsAs', id: 'staff', entryId }), /Pick a weapon, armor or a shield/);
	changeItem(sam, 'a', { kind: 'actsAs', id: 'staff', entryId: 'chain-mail' }); // armor isn't put on by itself
	assert.deepEqual([find('staff')!.inUse, find('leather')!.inUse], [undefined, true]);
	changeItem(sam, 'a', { kind: 'actsAs', id: 'staff', entryId: null });
	assert.deepEqual(find('staff'), item('staff', 'Staff of Storms'));
});

test('the DM’s other armor class bonus', () => {
	accepted([]);
	refused(setAcBonus(sam, 'a', 1), /Only the DM/);
	for (const n of [-11, 11, 0.5, NaN]) refused(setAcBonus(dm, 'a', n), /from −10 to 10/);
	assert.equal(row().acChange, null);
	const version = versionOf(row().build!);
	assert.equal(setAcBonus(dm, 'a', 1).ok, true);
	assert.deepEqual([row().build!.bonuses, row().acChange!.text], [{ ac: 1 }, 'set the other bonus to +1. Armor class 12 → 13.']);
	setAcBonus(dm, 'a', 0);
	assert.equal(row().acChange!.text, 'took the other bonus off. Armor class 13 → 12.');
	assert.equal(versionOf(row().build!), version);
	draft('b', build({ name: 'Birch' }), { items: [] });
	refused(setAcBonus(dm, 'b', 1), /once the DM has accepted/);
	assert.equal(getCharacter(C, 'b')!.draft!.bonuses, undefined);
});

test('the DM can train a character with a weapon their class does not give', () => {
	accepted([], { build: build({ classes: [{ classId: 'bard', level: 3 }] }) });
	const version = versionOf(row().build!);
	refused(setTraining(sam, 'a', 'rapier', true), /Only the DM/);
	for (const id of ['', 'nope', 'rope', 'staff', 'moon-sword']) refused(setTraining(dm, 'a', id, true), /Pick a weapon/);
	refused(setTraining(dm, 'a', 'dagger', true), /already so/); // simple
	refused(setTraining(dm, 'a', 'rapier', false), /already so/);
	assert.equal(versionOf(row().build!), version);

	assert.deepEqual(setTraining(dm, 'a', 'rapier', true), { ok: true, message: 'Now trained with Rapier.' });
	refused(setTraining(dm, 'a', 'rapier', true), /already so/);
	setAcBonus(dm, 'a', 1);
	assert.deepEqual(row().build!.bonuses, { weapons: ['rapier'], ac: 1 });
	setAcBonus(dm, 'a', 0);
	assert.deepEqual(row().build!.bonuses, { weapons: ['rapier'] });
	assert.equal(setTraining(dm, 'a', 'rapier', false).ok, true);
	assert.equal(versionOf(row().build!), version);
});

test('searching for something to add', () => {
	assert.deepEqual(itemChoices(C, 'shield').map((c) => [c.id, c.name, c.type]).sort(), [['magic-shield', 'Shield', 'magic-item'], ['shield', 'Shield', 'equipment']]);
	for (const q of ['', '  ', 'orc', 'moon', '%']) assert.deepEqual(itemChoices(C, q), [], q);
	for (let i = 0; i < 25; i++) entry(`bead-${i}`, 'equipment', `Bead ${i}`);
	assert.equal(itemChoices(C, 'BEAD').length, 20);
});

test('the builder’s page gets what can be worn, and no magic weapons to master', () => {
	entry('moon-blade', 'magic-item', 'Moon Blade', weapon('martial'));
	entry('moon-mail', 'magic-item', 'Moon Mail', { armor: { base: 13, dexCap: 2 } });
	const ids = builderEntries(C).filter((e) => e.type === 'equipment' || e.type === 'magic-item').map((e) => e.id);
	assert.deepEqual(ids.sort(), ['chain-mail', 'dagger', 'half-plate', 'leather', 'light-hammer', 'moon-mail', 'padded', 'rapier', 'shield', 'studded']);
});

test('a posted form becomes a change', () => {
	const from = (o: Record<string, string>) => itemChangeFrom(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v]])));
	assert.deepEqual(from({ kind: 'add', entryId: 'rope', count: '2' }), { kind: 'add', entryId: 'rope', name: '', count: 2 });
	assert.deepEqual(from({ kind: 'add', name: 'Coin' }), { kind: 'add', entryId: undefined, name: 'Coin', count: 1 });
	assert.deepEqual(from({ kind: 'use', id: 'x', on: 'yes' }), { kind: 'use', id: 'x', on: true });
	assert.deepEqual(from({ kind: 'use', id: 'x', on: '' }), { kind: 'use', id: 'x', on: false });
	assert.deepEqual(from({ kind: 'bonus', id: 'x', bonus: '2' }), { kind: 'bonus', id: 'x', bonus: 2 });
	assert.deepEqual(from({ kind: 'actsAs', id: 'x', entryId: '' }), { kind: 'actsAs', id: 'x', entryId: null });
	assert.deepEqual(from({ kind: 'count', id: 'x', count: '' }), { kind: 'count', id: 'x', count: NaN });
	assert.deepEqual(from({ kind: 'remove', id: 'x' }), { kind: 'remove', id: 'x' });
	assert.equal(from({ kind: 'steal', id: 'x' }), undefined);
});
