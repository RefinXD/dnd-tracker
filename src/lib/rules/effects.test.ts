// Bonuses from library entries and class features reaching the sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSheet } from './index.ts';
import type { Build, Entry } from './types.ts';

const base: Entry[] = [
	{ id: 'orc', type: 'species', name: 'Orc', speed: 30 },
	{ id: 'sage', type: 'background', name: 'Sage' },
	{ id: 'champion', type: 'subclass', name: 'Champion', classes: ['fighter'] },
	{ id: 'feat', type: 'feat', name: 'Feat' }
];

const build = (over: Partial<Build> = {}): Build => ({
	version: 2,
	name: 'Test',
	speciesId: 'orc',
	backgroundId: 'sage',
	abilityMethod: 'standard-array',
	baseScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
	backgroundBonuses: { str: 2, con: 1 },
	classes: [{ classId: 'fighter', level: 4, subclassId: 'champion' }],
	hpMethod: 'average',
	feats: [{ featId: 'feat', from: 'level', classId: 'fighter', classLevel: 4 }],
	skills: ['athletics'],
	expertise: [],
	options: [],
	spells: [],
	...over
});

/** The sheet with one entry's fields changed, next to the plain one. */
function withEntry(id: string, change: Partial<Entry>, over: Partial<Build> = {}) {
	const entries = base.map((e) => (e.id === id ? { ...e, ...change } : e));
	const b = build(over);
	return { sheet: computeSheet(b, (x) => entries.find((e) => e.id === x)), plain: computeSheet(b, (x) => base.find((e) => e.id === x)) };
}
const sheetOf = (over: Partial<Build>) => withEntry('feat', {}, over).sheet;
const only = (classId: string, level: number, over: Partial<Build> = {}) => sheetOf({ classes: [{ classId, level }], feats: [], ...over });

test('feat bonuses to AC, initiative, hit points and speed', () => {
	const { sheet, plain } = withEntry('feat', { effects: { ac: 1, initiative: 5, hpPerLevel: 2, speed: 10 } });
	assert.equal(sheet.acHint, plain.acHint + 1);
	assert.equal(sheet.initiative, plain.initiative + 5);
	assert.equal(sheet.hp, plain.hp + 8);
	assert.equal(sheet.speed, 40);
});

test('a subclass adds hit points for its own class levels only', () => {
	const classes = [{ classId: 'fighter', level: 3, subclassId: 'champion' }, { classId: 'wizard', level: 2 }];
	const { sheet, plain } = withEntry('champion', { effects: { hpPerLevel: 1 } }, { classes });
	assert.equal(sheet.hp, plain.hp + 3);
});

test('bonuses add up across species, background, subclass and feat', () => {
	const entries = base.map((e) => ({ ...e, effects: { ac: 1 } }));
	const plain = computeSheet(build(), (x) => base.find((e) => e.id === x));
	assert.equal(computeSheet(build(), (x) => entries.find((e) => e.id === x)).acHint, plain.acHint + 4);
});

test('an AC confirmed by the DM is not changed by bonuses', () => {
	assert.equal(withEntry('feat', { effects: { ac: 1 } }, { acOverride: 18 }).sheet.ac, 18);
});

test('save bonus and save proficiency', () => {
	const { sheet, plain } = withEntry('feat', { effects: { saves: { wis: 1 }, saveProficiencies: ['wis'] } });
	assert.equal(sheet.saves.wis.proficient, true);
	assert.equal(sheet.saves.wis.bonus, plain.saves.wis.bonus + 1 + 2);
	assert.equal(sheet.saves.str.bonus, plain.saves.str.bonus);
});

test('a skill bonus also raises the passive score; a passive bonus does not raise the skill', () => {
	const { sheet, plain } = withEntry('feat', { effects: { skills: { perception: 2 }, passive: { perception: 5 } } });
	assert.equal(sheet.skills.perception.bonus, plain.skills.perception.bonus + 2);
	assert.equal(sheet.passive.perception, plain.passive.perception + 7);
});

test('a skill granted by the background counts once and allows expertise', () => {
	const { sheet, plain } = withEntry('sage', { effects: { skillProficiencies: ['arcana', 'athletics'] } }, { expertise: ['arcana'] });
	assert.equal(sheet.skills.athletics.bonus, plain.skills.athletics.bonus);
	assert.equal(sheet.skills.arcana.bonus, sheet.mods.int + 4);
});

test('speed is left out when the species has none recorded', () => {
	assert.equal(withEntry('orc', { speed: undefined }).sheet.speed, undefined);
});

test('Alert adds the proficiency bonus to initiative', () => {
	const { sheet, plain } = withEntry('feat', { effects: { initiativeProficiency: true } });
	assert.equal(sheet.initiative, plain.initiative + 2);
});

test('Jack of All Trades adds half proficiency to the other skills only', () => {
	const bard = only('bard', 5, { expertise: ['athletics'] });
	assert.equal(bard.skills.stealth.bonus, bard.mods.dex + 1); // half of 3, rounded down
	assert.equal(bard.skills.stealth.half, true);
	assert.equal(bard.skills.athletics.bonus, bard.mods.str + 6);
	assert.equal(bard.initiative, bard.mods.dex);
	assert.equal(only('bard', 1).skills.stealth.bonus, bard.mods.dex);
});

test('Magician and Thaumaturge add Wisdom, at least 1, to their two skills', () => {
	const order = (classId: string, group: string, name: string, wis: number) =>
		only(classId, 1, { options: [{ classId, group, name }], baseScores: { str: 8, dex: 10, con: 10, int: 10, wis, cha: 10 }, backgroundBonuses: {}, skills: [] }).skills;
	const druid = order('druid', 'primal-order', 'Magician', 16);
	assert.deepEqual([druid.arcana.bonus, druid.nature.bonus, druid.religion.bonus], [3, 3, 0]);
	assert.equal(order('druid', 'primal-order', 'Magician', 8).arcana.bonus, 1);
	assert.equal(order('druid', 'primal-order', 'Warden', 16).arcana.bonus, 0);
	const cleric = order('cleric', 'divine-order', 'Thaumaturge', 16);
	assert.deepEqual([cleric.arcana.bonus, cleric.nature.bonus, cleric.religion.bonus], [3, 0, 3]);
});

test('unarmored AC: monks without a shield, barbarians with or without one', () => {
	const scores = { baseScores: { str: 10, dex: 14, con: 16, int: 10, wis: 16, cha: 10 }, backgroundBonuses: {} };
	assert.equal(only('monk', 1, scores).acHint, 15);
	assert.equal(only('monk', 1, { ...scores, shield: true }).acHint, 14);
	assert.equal(only('barbarian', 1, { ...scores, shield: true }).acHint, 17);
	assert.equal(only('monk', 1, { ...scores, armor: { base: 11, dexCap: null } }).acHint, 13);
	const classes = [{ classId: 'fighter', level: 3, subclassId: 'champion' }];
	assert.equal(withEntry('champion', { effects: { unarmoredAbility: 'con' } }, { ...scores, classes }).sheet.acHint, 15);
});

test('monks and barbarians speed up at the right levels, unless their armor stops it', () => {
	const chain = { base: 16, dexCap: 0 };
	assert.deepEqual([1, 2, 6, 10, 18].map((l) => only('monk', l).speed), [30, 40, 45, 50, 60]);
	assert.equal(only('monk', 2, { shield: true }).speed, 30);
	assert.deepEqual([4, 5].map((l) => only('barbarian', l).speed), [30, 40]);
	assert.equal(only('barbarian', 5, { armor: { base: 14, dexCap: 2 } }).speed, 40);
	assert.equal(only('barbarian', 5, { armor: chain }).speed, 30);
	assert.equal(only('ranger', 6).speed, 40);
});
