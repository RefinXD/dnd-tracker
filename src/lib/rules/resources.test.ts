// Run with: npm run test:rules
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeLookup, placeUses, resourcesOf } from './index.ts';
import type { Build, Entry } from './types.ts';
import { entries, initiate, invocation, s, spell, wizard } from './fixtures.ts';

const sub = (id: string, parent: string): Entry => ({ id, type: 'subclass', name: id, classes: [parent] });
const feat = (id: string, name: string, more: Partial<Entry> = {}): Entry => ({ id, type: 'feat', name, featKind: 'general', ...more });
const catalog: Entry[] = [
	...entries,
	spell('misty-step', 2), spell('faerie-fire', 1), spell('darkness', 2), spell('light', 0), spell('speak-with-animals', 1),
	{ id: 'dwarf', type: 'species', name: 'Dwarf' },
	{ id: 'dragonborn', type: 'species', name: 'Dragonborn' },
	{ id: 'draconic-ancestor-red', type: 'lineage', name: 'Red Dragonborn', parent: 'dragonborn' },
	{ id: 'goliath', type: 'species', name: 'Goliath' },
	{ id: 'giant-ancestry-clouds-jaunt', type: 'lineage', name: "Goliath (Cloud's Jaunt)", parent: 'goliath' },
	{ id: 'gnome', type: 'species', name: 'Gnome' },
	{ id: 'gnomish-lineage-forest-gnome', type: 'lineage', name: 'Forest Gnome', parent: 'gnome', spells: [{ level: 1, spellId: 'speak-with-animals' }, { level: 1, spellId: 'light' }] },
	{ id: 'drow', type: 'lineage', name: 'Drow', parent: 'elf', spells: [{ level: 1, spellId: 'light' }, { level: 3, spellId: 'faerie-fire' }, { level: 5, spellId: 'darkness' }] },
	feat('phb24-lucky', 'Lucky', { featKind: 'origin' }),
	feat('boon-of-fate', 'Boon of Fate', { featKind: 'epic-boon' }),
	feat('fey', 'Fey Touched', { spells: [{ level: 1, spellId: 'misty-step' }], spellChoice: { count: 1, level: 1 } }),
	invocation('option-pact-of-the-tome', 'Pact of the Tome'),
	sub('path-of-the-berserker', 'barbarian'), sub('circle-of-the-land', 'druid'), sub('warrior-of-the-open-hand', 'monk'), sub('oath-of-devotion', 'paladin'),
	sub('draconic-sorcery', 'sorcerer'), sub('fiend-patron', 'warlock')
];
const lookup = makeLookup(catalog);
/** All scores 16: every ability counts for 3. */
const hero = (classId: string, level: number, over: Partial<Build> = {}): Build =>
	wizard({ speciesId: 'human', backgroundId: 'criminal', backgroundBonuses: {}, baseScores: s(16, 16, 16, 16, 16, 16), classes: [{ classId, level }], feats: [], options: [], spells: [], skills: [], expertise: [], ...over });
/** 'Rage 2 one': name, how many, and what a short rest gives back. */
const uses = (b: Build) => resourcesOf(b, lookup).map((r) => [r.name, r.max, r.short].filter((x) => x !== undefined).join(' '));

const LEVELS = [1, 3, 5, 11, 20];
const CLASSES: Record<string, string[][]> = {
	barbarian: [['Rage 2 one'], ['Rage 3 one'], ['Rage 3 one'], ['Rage 4 one'], ['Rage 6 one', 'Persistent Rage 1']],
	bard: [['Bardic Inspiration 3'], ['Bardic Inspiration 3'], ['Bardic Inspiration 3 all'], ['Bardic Inspiration 3 all'], ['Bardic Inspiration 3 all']],
	cleric: [[], ['Channel Divinity 2 one'], ['Channel Divinity 2 one'], ['Channel Divinity 3 one', 'Divine Intervention 1'], ['Channel Divinity 4 one', 'Divine Intervention 1']],
	druid: [[], ['Wild Shape 2 one'], ['Wild Shape 2 one', 'Wild Resurgence 1'], ['Wild Shape 3 one', 'Wild Resurgence 1'], ['Wild Shape 4 one', 'Wild Resurgence 1', 'Nature Magician 1']],
	fighter: [
		['Second Wind 2 one'],
		['Second Wind 2 one', 'Action Surge 1 all'],
		['Second Wind 3 one', 'Action Surge 1 all'],
		['Second Wind 4 one', 'Action Surge 1 all', 'Indomitable 1'],
		['Second Wind 4 one', 'Action Surge 2 all', 'Indomitable 3']
	],
	monk: [[], ['Focus Points 3 all', 'Uncanny Metabolism 1'], ['Focus Points 5 all', 'Uncanny Metabolism 1'], ['Focus Points 11 all', 'Uncanny Metabolism 1'], ['Focus Points 20 all', 'Uncanny Metabolism 1']],
	paladin: [
		['Lay on Hands 5'],
		['Lay on Hands 15', "Paladin's Smite 1", 'Channel Divinity 2 one'],
		['Lay on Hands 25', "Paladin's Smite 1", 'Channel Divinity 2 one', 'Faithful Steed 1'],
		['Lay on Hands 55', "Paladin's Smite 1", 'Channel Divinity 3 one', 'Faithful Steed 1'],
		['Lay on Hands 100', "Paladin's Smite 1", 'Channel Divinity 3 one', 'Faithful Steed 1']
	],
	ranger: [['Favored Enemy 2'], ['Favored Enemy 2'], ['Favored Enemy 3'], ['Favored Enemy 4', 'Tireless 3'], ['Favored Enemy 6', 'Tireless 3', "Nature's Veil 3"]],
	rogue: [[], [], [], [], ['Stroke of Luck 1 all']],
	sorcerer: [
		['Innate Sorcery 2'],
		['Innate Sorcery 2', 'Sorcery Points 3'],
		['Innate Sorcery 2', 'Sorcery Points 5', 'Sorcerous Restoration 1'],
		['Innate Sorcery 2', 'Sorcery Points 11', 'Sorcerous Restoration 1'],
		['Innate Sorcery 2', 'Sorcery Points 20', 'Sorcerous Restoration 1']
	],
	warlock: [
		[],
		['Magical Cunning 1'],
		['Magical Cunning 1'],
		['Magical Cunning 1', 'Contact Patron 1', 'Mystic Arcanum, 6th level 1'],
		['Magical Cunning 1', 'Contact Patron 1', 'Mystic Arcanum, 6th level 1', 'Mystic Arcanum, 7th level 1', 'Mystic Arcanum, 8th level 1', 'Mystic Arcanum, 9th level 1']
	],
	wizard: [['Arcane Recovery 1'], ['Arcane Recovery 1'], ['Arcane Recovery 1'], ['Arcane Recovery 1'], ['Arcane Recovery 1', 'Signature Spells 2 all']]
};
for (const [classId, rows] of Object.entries(CLASSES))
	test(`uses of a ${classId}`, () => LEVELS.forEach((level, i) => assert.deepEqual(uses(hero(classId, level)), rows[i], `level ${level}`)));

test('the levels in between, where a number goes up', () => {
	const first = (classId: string, level: number) => uses(hero(classId, level))[0];
	const list: [string, number, string][] = [
		['barbarian', 2, 'Rage 2 one'], ['barbarian', 6, 'Rage 4 one'], ['barbarian', 12, 'Rage 5 one'], ['barbarian', 17, 'Rage 6 one'], ['cleric', 6, 'Channel Divinity 3 one'], ['cleric', 18, 'Channel Divinity 4 one'],
		['druid', 6, 'Wild Shape 3 one'], ['druid', 17, 'Wild Shape 4 one'], ['fighter', 4, 'Second Wind 3 one'], ['fighter', 10, 'Second Wind 4 one'], ['ranger', 9, 'Favored Enemy 4'], ['ranger', 13, 'Favored Enemy 5'], ['ranger', 17, 'Favored Enemy 6']
	];
	for (const [classId, level, expected] of list) assert.equal(first(classId, level), expected, `${classId} ${level}`);
});

test('an ability gives at least one use', () => {
	assert.deepEqual(uses(hero('bard', 1, { baseScores: s(10, 10, 10, 10, 10, 8) })), ['Bardic Inspiration 1']);
});

test('points are a pool, uses are not', () => {
	const pools = (['paladin', 'monk', 'sorcerer', 'fighter'] as const).map((c) => resourcesOf(hero(c, 2), lookup).filter((r) => r.pool).map((r) => r.name));
	assert.deepEqual(pools, [['Lay on Hands'], ['Focus Points'], ['Sorcery Points'], []]);
});

test('each class of a character has its own', () => {
	const both = hero('cleric', 3, { classes: [{ classId: 'cleric', level: 3 }, { classId: 'paladin', level: 3 }] });
	const list = resourcesOf(both, lookup).filter((r) => r.name.startsWith('Channel Divinity'));
	assert.deepEqual(list.map((r) => [r.name, r.max]), [['Channel Divinity (Cleric)', 2], ['Channel Divinity (Paladin)', 2]]);
	assert.equal(new Set(list.map((r) => r.id)).size, 2);
});

test('uses of the free subclasses', () => {
	const only = (classId: string, level: number, subclassId: string) => uses(hero(classId, level, { classes: [{ classId, level, subclassId }] })).filter((u) => !uses(hero(classId, level)).includes(u));
	assert.deepEqual(only('barbarian', 14, 'path-of-the-berserker'), ['Intimidating Presence 1']);
	assert.deepEqual(only('barbarian', 13, 'path-of-the-berserker'), []);
	assert.deepEqual(only('druid', 6, 'circle-of-the-land'), ['Natural Recovery, a free spell 1', 'Natural Recovery, spell slots 1']);
	assert.deepEqual(only('monk', 6, 'warrior-of-the-open-hand'), ['Wholeness of Body 3']);
	assert.deepEqual(only('paladin', 20, 'oath-of-devotion'), ['Holy Nimbus 1']);
	assert.deepEqual(only('sorcerer', 18, 'draconic-sorcery'), ['Dragon Wings 1', 'Dragon Companion 1']);
	assert.deepEqual(only('warlock', 14, 'fiend-patron'), ["Dark One's Own Luck 3", 'Hurl Through Hell 1']);
});

test('uses of species go by the level of the character', () => {
	const of = (speciesId: string, level: number, lineageId?: string) => uses(hero('rogue', level, { speciesId, lineageId }));
	assert.deepEqual(of('dragonborn', 4, 'draconic-ancestor-red'), ['Breath Weapon 2']);
	assert.deepEqual(of('dragonborn', 5, 'draconic-ancestor-red'), ['Breath Weapon 3', 'Draconic Flight 1']);
	assert.deepEqual(of('dwarf', 9), ['Stonecunning 4']);
	assert.deepEqual(of('goliath', 5, 'giant-ancestry-clouds-jaunt'), ["Cloud's Jaunt 3", 'Large Form 1']);
	assert.deepEqual(of('goliath', 1), ['Giant Ancestry 2']);
	assert.deepEqual(of('orc', 1), ['Adrenaline Rush 2 all', 'Relentless Endurance 1']);
	assert.deepEqual(of('gnome', 5, 'gnomish-lineage-forest-gnome'), ['speak-with-animals 3']);
});

test('a spell from a lineage or a feat can be cast once without a slot', () => {
	const drow = (level: number) => uses(hero('rogue', level, { speciesId: 'elf', lineageId: 'drow' }));
	assert.deepEqual(drow(2), []);
	assert.deepEqual(drow(3), ['faerie-fire 1']);
	assert.deepEqual(drow(5), ['faerie-fire 1', 'darkness 1']);

	const touched = wizard({ feats: [{ featId: 'fey', from: 'level' }], spells: [{ spellId: 'w1', grantedBy: 'fey' }] });
	assert.deepEqual(resourcesOf(touched, lookup).filter((r) => r.spellId).map((r) => [r.name, r.max, r.from]), [['misty-step', 1, 'Fey Touched'], ['w1', 1, 'Fey Touched']]);
});

test('Magic Initiate gives its spell of level 1, once for each time it was taken', () => {
	const twice = hero('rogue', 3, {
		feats: [{ featId: 'magic-initiate', from: 'background', spellList: 'wizard' }, { featId: 'magic-initiate', from: 'species', spellList: 'cleric' }],
		spells: [...initiate('wizard', 'c1', 'w1'), ...initiate('cleric', 'rite1')]
	});
	assert.deepEqual(uses(twice), ['w1 1', 'rite1 1']);
});

test('spells of Ritual Caster and an invocation have no uses', () => {
	const b = hero('rogue', 3, {
		feats: [{ featId: 'ritual-caster', from: 'level' }],
		options: [{ classId: 'warlock', group: 'invocation', name: 'Pact of the Tome' }],
		spells: [{ spellId: 'rite1', grantedBy: 'ritual-caster' }, { spellId: 'rite2', grantedBy: 'Pact of the Tome' }]
	});
	assert.deepEqual(uses(b), []);
});

test('feats with uses', () => {
	assert.deepEqual(uses(hero('rogue', 5, { feats: [{ featId: 'phb24-lucky', from: 'background' }] })), ['Lucky 3']);
	assert.deepEqual(uses(hero('rogue', 19, { feats: [{ featId: 'boon-of-fate', from: 'level' }] })), ['Boon of Fate 1 all']);
});

test('uses stand with the action they belong to, and the rest is listed apart', () => {
	const act = (name: string, more: object = {}) => ({ name, from: '', ...more });
	const b = hero('paladin', 3, { speciesId: 'orc' });
	const { at, rest } = placeUses(resourcesOf(b, lookup), {
		action: [],
		bonus: [
			act('Lay on Hands', { entryId: 'feature-paladin-lay-on-hands' }), act('Divine Sense', { entryId: 'feature-paladin-channel-divinity' }), act('Sacred Weapon', { entryId: 'feature-paladin-channel-divinity' }),
			act('Divine Smite', { spellId: 'divine-smite' }), act('Adrenaline Rush', { entryId: 'orc' })
		],
		reaction: []
	});
	assert.deepEqual(Object.fromEntries(Object.entries(at).map(([k, list]) => [k, list.map((r) => r.name)])), { 'bonus.0': ['Lay on Hands'], 'bonus.1': ['Channel Divinity'], 'bonus.3': ["Paladin's Smite"], 'bonus.4': ['Adrenaline Rush'] });
	assert.deepEqual(rest.map((r) => r.name), ['Relentless Endurance']);
});
