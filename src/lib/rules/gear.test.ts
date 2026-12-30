// Run with: npm run test:rules
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acLine, armorKind, computeSheet, gearOf, gearReminders, isProficient, makeLookup, trainedArmor, wear } from './index.ts';
import type { Armor, Build, Entry, Item, Scores, Weapon } from './types.ts';

const armor = (id: string, name: string, armor: Armor): Entry => ({ id, type: 'equipment', name, armor });
const weapon = (id: string, name: string, kind: Weapon['kind'], ...properties: string[]): Entry => ({ id, type: 'equipment', name, weapon: { kind, ranged: false, properties, mastery: 'Sap' } });
const lookup = makeLookup([
	{ id: 'orc', type: 'species', name: 'Orc', speed: 30 },
	{ id: 'sage', type: 'background', name: 'Sage' },
	{ id: 'defense', type: 'feat', name: 'Defense', featKind: 'fighting-style', effects: { acInArmor: 1 } },
	{ id: 'medium-master', type: 'feat', name: 'Medium Armor Master', effects: { mediumDexCap: 3 } },
	{ id: 'trained', type: 'feat', name: 'Trained', effects: { training: ['medium', 'shield'], martial: true } },
	armor('leather', 'Leather', { base: 11, dexCap: null }),
	armor('half-plate', 'Half Plate', { base: 15, dexCap: 2 }),
	armor('chain-mail', 'Chain Mail', { base: 16, dexCap: 0, strength: 13 }),
	{ id: 'shield', type: 'equipment', name: 'Shield', shield: true },
	weapon('mace', 'Mace', 'simple'),
	weapon('longsword', 'Longsword', 'martial', 'versatile'),
	weapon('rapier', 'Rapier', 'martial', 'finesse'),
	weapon('scimitar', 'Scimitar', 'martial', 'finesse', 'light'),
	weapon('quarterstaff', 'Quarterstaff', 'simple', 'versatile'),
	{ id: 'staff', type: 'magic-item', name: 'Staff of Storms' },
	{ id: 'moon-blade', type: 'magic-item', name: 'Moon Blade', weapon: { kind: 'martial', ranged: false, properties: [], mastery: 'Vex' } }
]);

const build = (scores: Partial<Scores> = {}, over: Partial<Build> = {}): Build => ({
	version: 2, name: 'Test', speciesId: 'orc', backgroundId: 'sage', abilityMethod: 'manual',
	baseScores: { str: 14, dex: 14, con: 10, int: 10, wis: 10, cha: 10, ...scores }, backgroundBonuses: {},
	classes: [{ classId: 'fighter', level: 3 }], hpMethod: 'average', feats: [], skills: [], expertise: [], options: [], spells: [], ...over
});
const is = (classId: string, level = 3): Partial<Build> => ({ classes: [{ classId, level }] });
const feat = (featId: string): Partial<Build> => ({ feats: [{ featId, from: 'level' }] });
const item = (entryId: string, more: Partial<Item> = {}): Item => ({ id: entryId, entryId, name: lookup(entryId)!.name, count: 1, inUse: true, ...more });
const sheet = (b: Build, ...items: Item[]) => computeSheet(wear(b, items, lookup), lookup);
const ac = (b: Build, ...items: Item[]) => sheet(b, ...items).ac;
const off = { inUse: false };

test('armor class follows what is worn', () => {
	assert.equal(ac(build()), 12);
	assert.equal(ac(build(), item('chain-mail'), item('shield')), 18);
	assert.equal(ac(build(), item('chain-mail', off), item('shield', off)), 12);
	assert.equal(ac(build(), item('chain-mail', { bonus: 1 }), item('shield', { bonus: 1 })), 20);
	assert.equal(ac(build(), item('leather')), 13);
});

test('medium armor counts 2 of Dexterity, or 3 with Medium Armor Master', () => {
	assert.equal(ac(build({ dex: 16 }), item('half-plate')), 17);
	assert.equal(ac(build({ dex: 16 }, feat('medium-master')), item('half-plate')), 18);
	assert.equal(ac(build({ dex: 14 }, feat('medium-master')), item('half-plate')), 17);
	assert.equal(ac(build({ dex: 16 }, feat('medium-master')), item('chain-mail')), 16);
	assert.equal(ac(build({ dex: 8 }), item('half-plate')), 14);
});

test('low Dexterity takes nothing off heavy armor', () => assert.equal(ac(build({ dex: 8 }), item('chain-mail')), 16));

test('Defense counts only while wearing armor', () => {
	assert.equal(ac(build({}, feat('defense')), item('chain-mail')), 17);
	assert.equal(ac(build({}, feat('defense')), item('shield')), 14);
});

test('a shield takes a monk’s extra armor class and speed away, and not a barbarian’s', () => {
	const monk = build({ wis: 16 }, is('monk'));
	assert.deepEqual([sheet(monk).ac, sheet(monk).speed], [15, 40]);
	assert.deepEqual([sheet(monk, item('shield')).ac, sheet(monk, item('shield')).speed], [12, 30]); // not trained, so no +2 either
	assert.equal(ac(build({ con: 16 }, is('barbarian')), item('shield')), 17);
});

test('heavy armor without the Strength for it costs 10 feet of speed', () => {
	assert.equal(sheet(build({ str: 12 }), item('chain-mail')).speed, 20);
	assert.deepEqual(gearReminders(build({ str: 12 }), [item('chain-mail')], lookup), [
		{ code: 'gear-strength', message: "Chain Mail needs Strength 13, so this character's speed is 10 feet lower.", severity: 'warning' }
	]);
	assert.equal(sheet(build({ str: 13 }), item('chain-mail')).speed, 30);
	assert.deepEqual(gearReminders(build({ str: 13 }), [item('chain-mail')], lookup), []);
});

test('a reminder for armor and a shield without training, only while worn', () => {
	const wizard = build({}, is('wizard'));
	const messages = (b: Build, ...items: Item[]) => gearReminders(b, items, lookup).map((i) => i.message);
	assert.deepEqual(messages(wizard, item('chain-mail')), ["Chain Mail: this character isn't trained with heavy armor, so they have disadvantage on Strength and Dexterity rolls and can't cast spells."]);
	assert.deepEqual(messages(wizard, item('shield')), ["Shield: this character isn't trained with shields, so it adds nothing to their armor class."]);
	assert.equal(ac(wizard, item('shield')), ac(wizard));
	assert.equal(ac(wizard, item('shield', { bonus: 1 })), ac(wizard));
	assert.deepEqual(messages(wizard, item('chain-mail', off), item('shield', off)), []);
	assert.deepEqual(messages(build({}, { ...is('wizard'), ...feat('trained') }), item('half-plate'), item('shield')), []);
	assert.deepEqual(gearReminders(wizard, null, lookup), []);
});

test('armor class in words adds up to the number', () => {
	const line = (b: Build, ...items: Item[]) => acLine(b, items, lookup);
	assert.equal(line(build(), item('chain-mail'), item('shield')), 'Chain Mail 16, shield 2');
	assert.equal(line(build(), item('chain-mail', { bonus: 1 }), item('shield', { bonus: 2 })), 'Chain Mail 16 + 1, shield 2 + 2');
	assert.equal(line(build({ dex: 16 }, feat('defense')), item('half-plate')), 'Half Plate 15, Dexterity 2, Defense 1');
	assert.equal(line(build({ wis: 16 }, is('monk'))), 'No armor 10, Dexterity 2, Wisdom 3');
	assert.equal(line(build({ dex: 8 }, { bonuses: { ac: 1 } }), item('leather')), 'Leather 11, Dexterity −1, other bonus 1');
	assert.equal(acLine(build({}, { armor: { base: 16, dexCap: 0 }, shield: true }), null, lookup), 'Armor 16, shield 2');

	for (const b of [build(), build({ dex: 7, wis: 16 }, is('monk')), build({ con: 16 }, is('barbarian')), build({ dex: 18 }, { ...feat('medium-master'), bonuses: { ac: -1 } })])
		for (const items of [[], [item('leather')], [item('half-plate', { bonus: 2 }), item('shield')], [item('chain-mail'), item('shield', { bonus: 1 })]]) {
			const numbers = acLine(b, items, lookup).replaceAll('−', '-').match(/-?\d+/g)!.map(Number);
			assert.equal(numbers.reduce((x, y) => x + y, 0), ac(b, ...items), acLine(b, items, lookup));
		}
});

test('wearing leaves the build alone, and a list not read yet changes nothing', () => {
	const b = build({}, { armor: { base: 11, dexCap: null }, shield: true });
	const before = structuredClone(b);
	assert.equal(wear(b, null, lookup), b);
	const worn = wear(b, [item('chain-mail')], lookup);
	assert.deepEqual([worn.armor?.base, worn.shield], [16, undefined]);
	assert.equal(computeSheet(wear(b, [], lookup), lookup).ac, 12);
	assert.deepEqual(b, before);
	assert.deepEqual(wear(worn, [item('chain-mail')], lookup), worn);
});

test('a magic item is the weapon or armor it acts as, or has fields of its own', () => {
	const quarterstaff = lookup('quarterstaff')!.weapon;
	assert.deepEqual(gearOf(item('staff', { actsAs: 'quarterstaff' }), lookup), { weapon: quarterstaff });
	assert.deepEqual(gearOf(item('staff'), lookup), {});
	assert.deepEqual(gearOf(item('moon-blade'), lookup), { weapon: lookup('moon-blade')!.weapon });
	assert.deepEqual(gearOf(item('moon-blade', { actsAs: 'quarterstaff' }), lookup), { weapon: quarterstaff });
	assert.deepEqual(gearOf(item('shield'), lookup), { shield: true });
	assert.deepEqual(gearOf({ id: 'x', name: 'Odd Stone', count: 1 }, lookup), {});
	assert.equal(ac(build(), item('staff', { name: 'Bark Coat', actsAs: 'half-plate', bonus: 1 })), 18);
	assert.equal(lookup('option:weapon-mastery:moon blade'), undefined, 'a magic item is not a kind of weapon to master');
});

test('kinds of armor', () => {
	assert.deepEqual(['leather', 'half-plate', 'chain-mail'].map((id) => armorKind(lookup(id)!.armor!)), ['light', 'medium', 'heavy']);
});

test('what each class is trained with, as the first class and added later', () => {
	// Armor as the first class, armor when added later, then martial weapons: Mace, Longsword, Rapier, Scimitar for both.
	const table: Record<string, [string, string, string, string]> = {
		barbarian: ['light medium shield', 'shield', 'MLRS', 'MLRS'],
		bard: ['light', 'light', 'M', 'M'],
		cleric: ['light medium shield', 'light medium shield', 'M', 'M'],
		druid: ['light shield', 'light shield', 'M', 'M'],
		fighter: ['heavy light medium shield', 'light medium shield', 'MLRS', 'MLRS'],
		monk: ['', '', 'MS', 'M'],
		paladin: ['heavy light medium shield', 'light medium shield', 'MLRS', 'MLRS'],
		ranger: ['light medium shield', 'light medium shield', 'MLRS', 'MLRS'],
		rogue: ['light', 'light', 'MRS', 'M'],
		sorcerer: ['', '', 'M', 'M'],
		warlock: ['light', 'light', 'M', 'M'],
		wizard: ['', '', 'M', 'M']
	};
	const training = (b: Build) => [...trainedArmor(b, lookup)].sort().join(' ');
	const weapons = (b: Build) => ['mace', 'longsword', 'rapier', 'scimitar'].filter((id) => isProficient(b, id, lookup)).map((id) => id[0].toUpperCase()).join('');
	for (const [classId, [first, later, own, added]] of Object.entries(table)) {
		const starting = build({}, is(classId));
		const second = build({}, { classes: [{ classId: 'wizard', level: 1 }, { classId, level: 1 }] });
		assert.deepEqual([training(starting), training(second), weapons(starting), weapons(second)], [first, later, own, added], classId);
	}
});

test('Protector, Warden and feats add training', () => {
	const order = (classId: string, group: string, name: string) => build({}, { ...is(classId, 1), options: [{ classId, group, name }] });
	const both = (b: Build) => [[...trainedArmor(b, lookup)].sort().join(' '), isProficient(b, 'longsword', lookup)];
	assert.deepEqual(both(order('cleric', 'divine-order', 'Protector')), ['heavy light medium shield', true]);
	assert.deepEqual(both(order('cleric', 'divine-order', 'Thaumaturge')), ['light medium shield', false]);
	assert.deepEqual(both(order('druid', 'primal-order', 'Warden')), ['light medium shield', true]);
	assert.deepEqual(both(build({}, { ...is('wizard'), ...feat('trained') })), ['medium shield', true]);
});

test('the DM can add training with one weapon', () => {
	const bard = build({}, { ...is('bard'), bonuses: { weapons: ['rapier'] } });
	assert.deepEqual(['rapier', 'longsword', 'mace', 'leather', 'gone'].map((id) => isProficient(bard, id, lookup)), [true, false, true, false, false]);
});
