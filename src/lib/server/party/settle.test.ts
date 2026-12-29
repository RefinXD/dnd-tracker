// Run with: npm run test:party
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBuild, computeSheet, problems, toSettle } from '../../rules/index.ts';
import type { Build, Entry } from '../../rules/types.ts';
import { buildChanges } from '../../builder/changes.ts';
import { applyAnswers, openPoints, type Field } from './settle.ts';
import { reviewBuild } from './core.ts';

const spell = (id: string, level: number, ...classes: string[]): Entry => ({ id, type: 'spell', name: id.toUpperCase(), level, classes });
const catalog: Entry[] = [
	{ id: 'orc', type: 'species', name: 'Orc', speed: 30 },
	{ id: 'human', type: 'species', name: 'Human', speed: 30, skillChoice: { count: 1 }, originFeats: 1 },
	{ id: 'sage', type: 'background', name: 'Sage', abilityOptions: ['con', 'int', 'wis'], originFeat: { id: 'magic-initiate', spellList: 'wizard' }, effects: { skillProficiencies: ['arcana', 'history'] } },
	{ id: 'old', type: 'background', name: 'Old Hand', effects: { skillProficiencies: ['arcana', 'history'] } },
	{ id: 'alert', type: 'feat', name: 'Alert', featKind: 'origin', effects: { initiativeProficiency: true } },
	{ id: 'skilled', type: 'feat', name: 'Skilled', featKind: 'origin', repeatable: true, skillChoice: { count: 3, orTool: true } },
	{ id: 'magic-initiate', type: 'feat', name: 'Magic Initiate', featKind: 'origin', repeatable: true },
	{ id: 'grappler', type: 'feat', name: 'Grappler', featKind: 'general' },
	{ id: 'champion', type: 'subclass', name: 'Champion', classes: ['fighter'] },
	{ id: 'moon', type: 'subclass', name: 'Moon', classes: ['druid'], spells: [{ level: 3, spellId: 'd1' }] },
	{ id: 'evoker', type: 'subclass', name: 'Evoker', classes: ['wizard'] },
	...['c1', 'c2', 'c3', 'c4'].map((id) => spell(id, 0, 'druid', 'wizard', 'cleric')),
	...Array.from({ length: 12 }, (_, i) => spell(`d${i + 1}`, 1, 'druid', 'wizard', 'cleric')),
	spell('big', 3, 'druid', 'wizard'),
	spell('bardic', 1, 'bard')
];
const lookup = (id: string) => catalog.find((e) => e.id === id);
const ctx = { lookup, catalog };
const cast = (classId: string, prepared: boolean, ...ids: string[]) => ids.map((spellId) => ({ classId, spellId, prepared }));

/** A druid whose bonuses, origin feat and prepared spells nobody recorded. */
const druid = (over: Partial<Build> = {}): Build => ({
	version: 2,
	name: 'Test Druid',
	speciesId: 'orc',
	backgroundId: 'old',
	abilityMethod: 'point-buy',
	baseScores: { str: 8, dex: 14, con: 15, int: 8, wis: 17, cha: 12 }, // +2 and +1 are in here somewhere
	backgroundBonuses: {},
	bonusesIncluded: true,
	classes: [{ classId: 'druid', level: 3, subclassId: 'moon' }],
	hpMethod: 'average',
	feats: [],
	skills: ['nature', 'perception'],
	expertise: [],
	options: [{ classId: 'druid', group: 'primal-order', name: 'Warden' }],
	spells: cast('druid', true, 'c1', 'c2'),
	acOverride: 12,
	...over
});
const fighter = (over: Partial<Build> = {}): Build =>
	druid({
		speciesId: 'human', backgroundId: 'sage', baseScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }, abilityMethod: 'standard-array', bonusesIncluded: undefined,
		classes: [{ classId: 'fighter', level: 3 }], feats: [{ featId: 'alert', from: 'species' }], skills: ['perception'], options: [], spells: [], ...over
	});

const fields = (before: Build, now = before): Field[] => openPoints(before, now, ctx).flatMap((s) => s.fields);
const names = (before: Build, now = before) => fields(before, now).map((f) => f.name);
const field = (name: string, before: Build, now = before) => fields(before, now).find((f) => f.name === name)!;
const ids = (f: Field) => ('options' in f ? f.options.map((o) => o.id) : []);
/** Posts answers the way the form does: every field that was shown, with the current value unless it's changed. */
function answer(before: Build, now: Build, change: Record<string, string | string[]>) {
	const shown = fields(before, now);
	const form: Record<string, string[]> = { field: shown.map((f) => f.name) };
	for (const f of shown) form[f.name] = [f.kind === 'checks' ? f.picked : f.value].flat();
	for (const [k, v] of Object.entries(change)) form[k] = [v].flat();
	return applyAnswers(before, now, form, ctx);
}
function good(before: Build, now: Build, change: Record<string, string | string[]>): Build {
	const r = answer(before, now, change);
	assert.ok(r.ok, r.ok ? '' : r.problems.join());
	return r.build;
}
function bad(before: Build, change: Record<string, string | string[]>, message: RegExp) {
	const r = answer(before, before, change);
	assert.ok(!r.ok);
	assert.match(r.problems.join(' '), message);
}

test('a complete build has nothing to fill in', () => {
	const done = druid({ baseScores: { str: 8, dex: 14, con: 14, int: 8, wis: 15, cha: 12 }, backgroundBonuses: { wis: 2, con: 1 }, bonusesIncluded: undefined, feats: [{ featId: 'alert', from: 'background' }], spells: [...cast('druid', true, 'c1', 'c2', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7')] });
	assert.deepEqual(toSettle(checkBuild(done, lookup)), []);
	assert.deepEqual(names(done), []);
});

test('only the open points get a field', () => {
	assert.deepEqual(names(druid()), ['split', 'feat.background', 'prepared.druid']);
	assert.deepEqual(names(fighter()), ['split', 'feat.background', 'subclass.fighter', 'skill.0', 'skill.1']);
});

test('unknown bonuses: only splits that fit the scores, and the final scores stay the same', () => {
	const split = field('split', druid());
	assert.ok(ids(split).includes('con:1,wis:2'));
	assert.ok(!ids(split).includes('con:2,str:1')); // would need Strength 7 and Wisdom 17 before bonuses
	const b = good(druid(), druid(), { split: 'con:1,wis:2' });
	assert.deepEqual([b.backgroundBonuses, b.baseScores.wis, b.bonusesIncluded], [{ con: 1, wis: 2 }, 15, undefined]);
	assert.deepEqual(computeSheet(b, lookup).scores, computeSheet(druid(), lookup).scores);
	assert.deepEqual(good(druid(), b, { split: '' }), druid()); // and back again
	bad(druid(), { split: 'str:2,cha:1' }, /Background bonuses/);
});

test('bonuses that were never applied are added to the scores', () => {
	assert.ok(!ids(field('split', fighter())).some((id) => /str|dex|cha/.test(id)));
	const b = good(fighter(), fighter(), { split: 'con:1,int:2' });
	assert.deepEqual([b.baseScores.int, computeSheet(b, lookup).scores.int], [12, 14]);
});

test('scores that break the method can be changed, once the bonuses are placed', () => {
	const over = druid({ baseScores: { str: 10, dex: 14, con: 15, int: 9, wis: 17, cha: 12 }, backgroundId: 'sage', feats: [{ featId: 'magic-initiate', from: 'background', spellList: 'wizard' }] });
	assert.ok(problems(checkBuild(over, lookup)).some((i) => i.code === 'point-buy-cost'));
	assert.ok(!names(over).includes('base.str'));
	const placed = good(over, over, { split: 'con:1,wis:2' });
	assert.equal(field('base.str', over, placed).kind, 'number');
	const fixed = good(over, placed, { 'base.str': '8', 'base.int': '8' });
	assert.ok(!problems(checkBuild(fixed, lookup)).some((i) => i.code === 'point-buy-cost'));
	assert.ok(names(over, fixed).includes('base.str')); // still there to change again
	assert.equal(good(over, placed, { split: 'con:2,wis:1' }).baseScores.wis, 16); // a different split keeps the final scores
	const r = answer(over, placed, { 'base.str': 'x' });
	assert.ok(!r.ok && /Strength/.test(r.problems[0]));
});

test('origin feat: origin feats only, and its spells follow', () => {
	const f = field('feat.background', druid());
	assert.deepEqual(ids(f), ['alert', 'magic-initiate:cleric', 'magic-initiate:druid', 'magic-initiate:wizard', 'skilled']);
	bad(druid(), { 'feat.background': 'grappler' }, /Origin feat/);
	const b = good(druid(), druid(), { 'feat.background': 'magic-initiate:cleric' });
	assert.deepEqual(names(druid(), b).slice(2, 4), ['mi.cleric.cantrips', 'mi.cleric.spell']);
	const offered = field('mi.cleric.cantrips', druid(), b);
	assert.deepEqual('options' in offered && offered.options.map((o) => o.name), ['C1 (you already have it)', 'C2 (you already have it)', 'C3', 'C4']);
	const c = good(druid(), b, { 'mi.cleric.cantrips': ['c3', 'c4'], 'mi.cleric.spell': 'd9' });
	assert.equal(toSettle(checkBuild(c, lookup)).some((i) => i.code === 'feat-spells'), false);
	const r = answer(druid(), b, { 'mi.cleric.cantrips': ['c1', 'c2', 'c3'] });
	assert.ok(!r.ok && /at most 2/.test(r.problems[0]));
	const d = good(druid(), c, { 'feat.background': 'alert' }); // changing the feat takes its spells away
	assert.deepEqual(d.spells, druid().spells);
});

test("a background's own feat is the only choice there", () => {
	assert.deepEqual(ids(field('feat.background', fighter())), ['magic-initiate:wizard']);
});

test('one origin feat too many: the player says which to drop', () => {
	const two = fighter({ feats: [{ featId: 'magic-initiate', from: 'background', spellList: 'wizard' }, { featId: 'alert', from: 'species' }, { featId: 'skilled', from: 'species' }] });
	assert.ok(names(two).includes('feat.species.0') && names(two).includes('feat.species.1'));
	assert.ok(!ids(field('feat.species.1', two)).includes('alert')); // already taken
	const b = good(two, two, { 'feat.species.1': '' });
	assert.deepEqual(b.feats.map((x) => x.featId), ['magic-initiate', 'alert']);
	assert.ok(!problems(checkBuild(b, lookup)).some((i) => i.code === 'feat-count'));
	const issue = problems(checkBuild(two, lookup)).find((i) => i.code === 'feat-count')!;
	assert.ok(!names(two, { ...two, allowed: [{ code: issue.code, message: issue.message, reason: 'ok' }] }).includes('feat.species.0')); // the DM allowed it
});

test('subclass of the class only', () => {
	assert.deepEqual(ids(field('subclass.fighter', fighter())), ['champion']);
	assert.equal(good(fighter(), fighter(), { 'subclass.fighter': 'champion' }).classes[0].subclassId, 'champion');
	bad(fighter(), { 'subclass.fighter': 'moon' }, /Subclass/);
});

test('skills: only what a free pick allows, and what was known stays', () => {
	const f = field('skill.0', fighter());
	assert.ok(!ids(f).includes('arcana') && !ids(f).includes('perception')); // already has them
	assert.deepEqual(good(fighter(), fighter(), { 'skill.0': 'athletics', 'skill.1': 'stealth' }).skills, ['perception', 'athletics', 'stealth']);
	bad(fighter(), { 'skill.0': 'stealth', 'skill.1': 'deception' }, /no pick left/); // only the human pick allows either
	bad(fighter(), { 'skill.0': 'stealth', 'skill.1': 'stealth' }, /twice/);
});

test('Skilled opens optional skill picks, and dropping it takes them away', () => {
	const b = good(druid(), druid(), { 'feat.background': 'skilled' });
	assert.deepEqual(names(druid(), b).filter((n) => n.startsWith('skill')), ['skill.0', 'skill.1', 'skill.2']);
	const c = good(druid(), b, { 'skill.0': 'stealth' });
	assert.deepEqual(c.skills, ['nature', 'perception', 'stealth']);
	assert.deepEqual(good(druid(), c, { 'feat.background': 'alert' }).skills, ['nature', 'perception']);
});

test('prepared spells: the class list up to the right level, without the ones always prepared', () => {
	const f = field('prepared.druid', druid());
	assert.equal(f.kind === 'checks' && f.count, 6);
	for (const no of ['d1', 'big', 'bardic', 'c3']) assert.ok(!ids(f).includes(no), no);
	const b = good(druid(), druid(), { 'prepared.druid': ['d2', 'd3'] });
	assert.deepEqual(b.spells.map((p) => p.spellId), ['c1', 'c2', 'd2', 'd3']);
	assert.deepEqual((field('prepared.druid', druid(), b) as { picked: string[] }).picked, ['d2', 'd3']);
	bad(druid(), { 'prepared.druid': ['big'] }, /not on the list/);
	bad(druid(), { 'prepared.druid': ['d2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8'] }, /at most 6/);
});

test('a wizard fills the spellbook, and prepares from it', () => {
	const wiz = druid({ classes: [{ classId: 'wizard', level: 3, subclassId: 'evoker' }], options: [], skills: ['nature', 'insight'], spells: [...cast('wizard', true, 'c1', 'c2', 'c3'), ...cast('wizard', false, 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9')] });
	assert.equal((field('book.wizard', wiz) as { count: number }).count, 1);
	const b = good(wiz, wiz, { 'book.wizard': ['d10'], 'prepared.wizard': ['d1', 'd2'] });
	assert.deepEqual(b.spells.filter((p) => p.prepared).map((p) => p.spellId), ['c1', 'c2', 'c3', 'd1', 'd2']);
	const c = good(wiz, b, { 'prepared.wizard': ['d1', 'd10'] });
	assert.equal(c.spells.find((p) => p.spellId === 'd10')!.prepared, true);
	const d = good(wiz, c, { 'book.wizard': ['d11'] }); // swapping the book spell drops it from the prepared ones
	assert.deepEqual(d.spells.filter((p) => p.prepared && lookup(p.spellId)!.level).map((p) => p.spellId), ['d1']);
});

test('fields that were not shown change nothing', () => {
	const r = applyAnswers(druid(), druid(), { field: ['classes', 'base.wis'], 'base.wis': ['20'], split: ['con:1,wis:2'], name: ['Hacked'] }, ctx);
	assert.ok(r.ok);
	assert.deepEqual(r.build, druid());
});

test('armor class follows the answers only if the calculation agreed before', () => {
	const armored = (acOverride: number) => fighter({ baseScores: { str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8 }, backgroundId: 'old', acOverride });
	const ac = (n: number) => good(armored(n), armored(n), { split: 'str:2,dex:1' }).acOverride;
	assert.equal(ac(11), 12);
	assert.equal(ac(15), 15);
});

test('changes list choices and numbers, before and after', () => {
	let b = good(druid(), druid(), { split: 'con:1,wis:2', 'feat.background': 'alert', 'prepared.druid': ['d2', 'd3'] });
	assert.deepEqual(buildChanges(druid(), b, lookup), {
		choices: [
			{ label: 'Background bonuses', before: '', after: '+2 Wisdom, +1 Constitution' },
			{ label: 'Origin feats', before: '', after: 'Alert' },
			{ label: 'Druid prepared spells', before: '', after: 'D2, D3' }
		],
		numbers: [{ label: 'Initiative', before: '+2', after: '+4' }]
	});
	b = good(fighter(), fighter(), { split: 'con:1,int:2' });
	const { numbers } = buildChanges(fighter(), b, lookup);
	assert.deepEqual(numbers.slice(0, 2), [{ label: 'Constitution', before: '13', after: '14' }, { label: 'Intelligence', before: '12', after: '14' }]);
	assert.deepEqual(buildChanges(druid(), druid(), lookup), { choices: [], numbers: [] });
});

test('answers never count as a difference from D&D Beyond', () => {
	const numbers = { initiative: 2 };
	const b = good(druid(), druid(), { 'feat.background': 'alert' });
	assert.equal(reviewBuild(b, lookup, { key: 'x', from: 'D&D Beyond', numbers, toSettle: [] }).differences.length, 1);
	assert.equal(reviewBuild(b, lookup, { key: 'x', from: 'D&D Beyond', numbers, toSettle: [], before: druid() }).differences.length, 0);
});
