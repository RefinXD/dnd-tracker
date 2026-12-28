// Bonuses from library entries reaching the sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBuild, computeSheet } from './index.ts';
import type { Build, Entry } from './types.ts';

const base: Entry[] = [
	{ id: 'human', type: 'race', name: 'Human', speed: 30, effects: { abilityBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 } } },
	{ id: 'sage', type: 'background', name: 'Sage' },
	{ id: 'champion', type: 'subclass', name: 'Champion', classes: ['fighter'] },
	{ id: 'feat', type: 'feat', name: 'Feat' }
];

const build = (over: Partial<Build> = {}): Build => ({
	version: 1,
	name: 'Test',
	raceId: 'human',
	backgroundId: 'sage',
	abilityMethod: 'standard-array',
	baseScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
	racialBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
	customOrigin: false,
	classes: [{ classId: 'fighter', level: 4, subclassId: 'champion' }],
	hpMethod: 'average',
	choices: [{ classId: 'fighter', classLevel: 4, kind: 'feat', featId: 'feat' }],
	skills: ['athletics'],
	expertise: [],
	spells: [],
	...over
});

/** The sheet with one entry's fields changed, next to the plain one. */
function withEntry(id: string, change: Partial<Entry>, over: Partial<Build> = {}) {
	const entries = base.map((e) => (e.id === id ? { ...e, ...change } : e));
	const lookup = (x: string) => entries.find((e) => e.id === x);
	const b = build(over);
	return { sheet: computeSheet(b, lookup), plain: computeSheet(b, (x) => base.find((e) => e.id === x)), issues: checkBuild(b, lookup) };
}

test('feat bonuses to AC, initiative, hit points and speed', () => {
	const { sheet, plain } = withEntry('feat', { effects: { ac: 1, initiative: 5, hpPerLevel: 2, speed: 10 } });
	assert.equal(sheet.acHint, plain.acHint + 1);
	assert.equal(sheet.initiative, plain.initiative + 5);
	assert.equal(sheet.hp, plain.hp + 8);
	assert.equal(sheet.speed, 40);
});

test('bonuses add up across race, background, subclass and feat', () => {
	const entries = base.map((e) => ({ ...e, effects: { ...e.effects, ac: 1 } }));
	const lookup = (x: string) => entries.find((e) => e.id === x);
	const plain = computeSheet(build(), (x) => base.find((e) => e.id === x));
	assert.equal(computeSheet(build(), lookup).acHint, plain.acHint + 4);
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
	const granted = { effects: { skillProficiencies: ['arcana', 'athletics'] } };
	const { sheet, plain, issues } = withEntry('sage', granted, { expertise: ['arcana'] });
	assert.equal(sheet.skills.athletics.bonus, plain.skills.athletics.bonus);
	assert.equal(sheet.skills.arcana.bonus, sheet.mods.int + 4);
	assert.equal(issues.some((i) => i.code === 'expertise-without-proficiency'), false);
});

test('racial ability bonuses are not counted twice', () => {
	assert.equal(withEntry('feat', {}).sheet.scores.str, 16);
});

test('speed is left out when the race has none recorded', () => {
	assert.equal(withEntry('human', { speed: undefined }).sheet.speed, undefined);
});
