// Run with: npm run test:builder
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Build, Entry } from '../rules/types.ts';
import { openPoints } from '../server/party/settle.ts';

const spell = (id: string, name: string, level: number, ...classes: string[]): Entry => ({ id, type: 'spell', name, level, classes });
// Not in alphabetical order, so the sorting shows.
const catalog: Entry[] = [
	{ id: 'orc', type: 'species', name: 'Orc', speed: 30 },
	{ id: 'old', type: 'background', name: 'Old Hand' },
	{ id: 'skilled', type: 'feat', name: 'Skilled', featKind: 'origin', repeatable: true },
	{ id: 'magic-initiate', type: 'feat', name: 'Magic Initiate', featKind: 'origin', repeatable: true },
	{ id: 'grappler', type: 'feat', name: 'Grappler', featKind: 'general' },
	{ id: 'alert', type: 'feat', name: 'Alert', featKind: 'origin' },
	spell('moonbeam', 'Moonbeam', 2, 'druid'),
	spell('barkskin', 'Barkskin', 2, 'druid', 'ranger'),
	spell('entangle', 'Entangle', 1, 'druid', 'ranger'),
	spell('cure-wounds', 'Cure Wounds', 1, 'cleric', 'druid'),
	spell('shillelagh', 'Shillelagh', 0, 'druid'),
	spell('guidance', 'Guidance', 0, 'cleric', 'druid'),
	spell('fire-bolt', 'Fire Bolt', 0, 'wizard'),
	spell('magic-missile', 'Magic Missile', 1, 'wizard'),
	spell('call-lightning', 'Call Lightning', 3, 'druid')
];
const lookup = (id: string) => catalog.find((e) => e.id === id);

const druid: Build = {
	version: 2,
	name: 'Test Druid',
	speciesId: 'orc',
	backgroundId: 'old',
	abilityMethod: 'standard-array',
	baseScores: { str: 8, dex: 13, con: 14, int: 10, wis: 15, cha: 12 },
	backgroundBonuses: {},
	classes: [{ classId: 'druid', level: 3 }],
	hpMethod: 'average',
	feats: [],
	skills: [],
	expertise: [],
	options: [],
	spells: []
};
function options(name: string) {
	const field = openPoints(druid, druid, { lookup, catalog }).flatMap((s) => s.fields).find((f) => f.name === name);
	assert.ok(field && 'options' in field, name);
	return field.options;
}

test("a druid's cantrips", () => {
	assert.deepEqual(options('cantrips.druid'), [
		{ id: 'guidance', name: 'Guidance', level: 0 },
		{ id: 'shillelagh', name: 'Shillelagh', level: 0 }
	]);
});

test("a druid's level 1 and 2 spells, by level and then by name", () => {
	assert.deepEqual(options('prepared.druid'), [
		{ id: 'cure-wounds', name: 'Cure Wounds', level: 1 },
		{ id: 'entangle', name: 'Entangle', level: 1 },
		{ id: 'barkskin', name: 'Barkskin', level: 2 },
		{ id: 'moonbeam', name: 'Moonbeam', level: 2 }
	]);
});

test('the origin feats, with Magic Initiate once for each spell list', () => {
	assert.deepEqual(options('feat.background'), [
		{ id: 'alert', name: 'Alert' },
		{ id: 'magic-initiate:cleric', name: 'Magic Initiate (Cleric)' },
		{ id: 'magic-initiate:druid', name: 'Magic Initiate (Druid)' },
		{ id: 'magic-initiate:wizard', name: 'Magic Initiate (Wizard)' },
		{ id: 'skilled', name: 'Skilled' }
	]);
});

test('every split of the background bonuses, with its name', () => {
	assert.deepEqual(options('split').map((o) => [o.id, o.name]), [
		['str:2,dex:1', '+2 Strength, +1 Dexterity'],
		['str:2,con:1', '+2 Strength, +1 Constitution'],
		['str:2,int:1', '+2 Strength, +1 Intelligence'],
		['str:2,wis:1', '+2 Strength, +1 Wisdom'],
		['str:2,cha:1', '+2 Strength, +1 Charisma'],
		['str:1,dex:2', '+2 Dexterity, +1 Strength'],
		['dex:2,con:1', '+2 Dexterity, +1 Constitution'],
		['dex:2,int:1', '+2 Dexterity, +1 Intelligence'],
		['dex:2,wis:1', '+2 Dexterity, +1 Wisdom'],
		['dex:2,cha:1', '+2 Dexterity, +1 Charisma'],
		['str:1,con:2', '+2 Constitution, +1 Strength'],
		['dex:1,con:2', '+2 Constitution, +1 Dexterity'],
		['con:2,int:1', '+2 Constitution, +1 Intelligence'],
		['con:2,wis:1', '+2 Constitution, +1 Wisdom'],
		['con:2,cha:1', '+2 Constitution, +1 Charisma'],
		['str:1,int:2', '+2 Intelligence, +1 Strength'],
		['dex:1,int:2', '+2 Intelligence, +1 Dexterity'],
		['con:1,int:2', '+2 Intelligence, +1 Constitution'],
		['int:2,wis:1', '+2 Intelligence, +1 Wisdom'],
		['int:2,cha:1', '+2 Intelligence, +1 Charisma'],
		['str:1,wis:2', '+2 Wisdom, +1 Strength'],
		['dex:1,wis:2', '+2 Wisdom, +1 Dexterity'],
		['con:1,wis:2', '+2 Wisdom, +1 Constitution'],
		['int:1,wis:2', '+2 Wisdom, +1 Intelligence'],
		['wis:2,cha:1', '+2 Wisdom, +1 Charisma'],
		['str:1,cha:2', '+2 Charisma, +1 Strength'],
		['dex:1,cha:2', '+2 Charisma, +1 Dexterity'],
		['con:1,cha:2', '+2 Charisma, +1 Constitution'],
		['int:1,cha:2', '+2 Charisma, +1 Intelligence'],
		['wis:1,cha:2', '+2 Charisma, +1 Wisdom'],
		['str:1,dex:1,con:1', '+1 Strength, +1 Dexterity, +1 Constitution'],
		['str:1,dex:1,int:1', '+1 Strength, +1 Dexterity, +1 Intelligence'],
		['str:1,dex:1,wis:1', '+1 Strength, +1 Dexterity, +1 Wisdom'],
		['str:1,dex:1,cha:1', '+1 Strength, +1 Dexterity, +1 Charisma'],
		['str:1,con:1,int:1', '+1 Strength, +1 Constitution, +1 Intelligence'],
		['str:1,con:1,wis:1', '+1 Strength, +1 Constitution, +1 Wisdom'],
		['str:1,con:1,cha:1', '+1 Strength, +1 Constitution, +1 Charisma'],
		['str:1,int:1,wis:1', '+1 Strength, +1 Intelligence, +1 Wisdom'],
		['str:1,int:1,cha:1', '+1 Strength, +1 Intelligence, +1 Charisma'],
		['str:1,wis:1,cha:1', '+1 Strength, +1 Wisdom, +1 Charisma'],
		['dex:1,con:1,int:1', '+1 Dexterity, +1 Constitution, +1 Intelligence'],
		['dex:1,con:1,wis:1', '+1 Dexterity, +1 Constitution, +1 Wisdom'],
		['dex:1,con:1,cha:1', '+1 Dexterity, +1 Constitution, +1 Charisma'],
		['dex:1,int:1,wis:1', '+1 Dexterity, +1 Intelligence, +1 Wisdom'],
		['dex:1,int:1,cha:1', '+1 Dexterity, +1 Intelligence, +1 Charisma'],
		['dex:1,wis:1,cha:1', '+1 Dexterity, +1 Wisdom, +1 Charisma'],
		['con:1,int:1,wis:1', '+1 Constitution, +1 Intelligence, +1 Wisdom'],
		['con:1,int:1,cha:1', '+1 Constitution, +1 Intelligence, +1 Charisma'],
		['con:1,wis:1,cha:1', '+1 Constitution, +1 Wisdom, +1 Charisma'],
		['int:1,wis:1,cha:1', '+1 Intelligence, +1 Wisdom, +1 Charisma']
	]);
});
