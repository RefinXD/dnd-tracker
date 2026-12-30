// Run with: npm run test:party
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSheet, makeLookup } from '../../rules/index.ts';
import type { Build, Entry } from '../../rules/types.ts';
import type { Imported } from '../db/schema.ts';
import { allow, compareNumbers, disallow, mergeAllowed, readReason, remapIds, reviewBuild } from './core.ts';

const entries: Entry[] = [
	{ id: 'orc', type: 'species', name: 'Orc', speed: 30 },
	{ id: 'old', type: 'background', name: 'Old Hand', originFeat: { id: 'alert' } },
	{ id: 'alert', type: 'feat', name: 'Alert', featKind: 'origin', effects: { initiativeProficiency: true } },
	{ id: 'thief', type: 'subclass', name: 'Thief', classes: ['rogue'] },
	{ id: 'dagger', type: 'equipment', name: 'Dagger', weapon: { kind: 'simple', ranged: false, properties: ['finesse', 'light', 'thrown'], mastery: 'Nick' } },
	{ id: 'shortbow', type: 'equipment', name: 'Shortbow', weapon: { kind: 'simple', ranged: true, properties: ['ammunition', 'two-handed'], mastery: 'Vex' } },
	{ id: 'chain-mail', type: 'equipment', name: 'Chain Mail', armor: { base: 16, dexCap: 0 } }
];
const lookup = makeLookup(entries);

const build = (over: Partial<Build> = {}): Build => ({
	version: 2,
	name: 'Test Rogue',
	speciesId: 'orc',
	backgroundId: 'old',
	abilityMethod: 'standard-array',
	baseScores: { str: 8, dex: 15, con: 14, int: 13, wis: 12, cha: 10 },
	backgroundBonuses: { dex: 2, con: 1 },
	classes: [{ classId: 'rogue', level: 3, subclassId: 'thief' }],
	hpMethod: 'average',
	feats: [{ featId: 'alert', from: 'background' }],
	skills: ['stealth', 'acrobatics', 'perception', 'insight'],
	expertise: ['stealth', 'perception'],
	options: [{ classId: 'rogue', group: 'weapon-mastery', name: 'Dagger' }, { classId: 'rogue', group: 'weapon-mastery', name: 'Shortbow' }],
	spells: [],
	...over
});
const imported = (numbers: Imported['numbers'] = {}, toSettle: string[] = []): Imported => ({ key: 'test', from: 'D&D Beyond', numbers, toSettle });
const messages = (list: { message: string }[]) => list.map((i) => i.message);

test('numbers that match, or that the other sheet leaves out, are not differences', () => {
	const sheet = computeSheet(build(), lookup);
	assert.deepEqual(compareNumbers({}, sheet, 'D&D Beyond'), []);
	const same = { scores: { str: 8, dex: 17, con: 15, int: 13, wis: 12, cha: 10 }, hp: 24, ac: 13, initiative: 5, speed: 30, proficiency: 2, saves: { dex: 5 }, skills: { stealth: 7 }, passive: { perception: 15 } };
	assert.deepEqual(messages(compareNumbers(same, sheet, 'D&D Beyond')), []);
});

test('every kind of number is compared, with both values in the message', () => {
	const sheet = computeSheet(build(), lookup);
	const theirs = { scores: { str: 9, dex: 17, con: 15, int: 13, wis: 12, cha: 10 }, hp: 21, ac: 15, initiative: 3, speed: 35, proficiency: 3, saves: { dex: 6 }, skills: { 'sleight-of-hand': 5 }, passive: { insight: 14 }, saveDc: { rogue: 13 }, spellAttack: { rogue: 5 }, slots: [2], pact: { count: 1, level: 1 } };
	assert.deepEqual(messages(compareNumbers(theirs, sheet, 'D&D Beyond')), [
		'Strength: 9 on D&D Beyond, 8 here.',
		'Hit points: 21 on D&D Beyond, 24 here.',
		'Armor class: 15 on D&D Beyond, 13 here.',
		'Initiative: +3 on D&D Beyond, +5 here.',
		'Speed: 35 on D&D Beyond, 30 here.',
		'Proficiency bonus: +3 on D&D Beyond, +2 here.',
		'Dexterity saving throw: +6 on D&D Beyond, +5 here.',
		'Sleight of hand: +5 on D&D Beyond, +3 here.',
		'Passive Insight: 14 on D&D Beyond, 13 here.',
		'Rogue spell save DC: 13 on D&D Beyond, none here.',
		'Rogue spell attack: +5 on D&D Beyond, none here.',
		'Spell slots: 2 on D&D Beyond, none here.',
		'Pact slots: 1 of level 1 on D&D Beyond, none here.'
	]);
});

test('a complete matching draft can be accepted', () => {
	const r = reviewBuild(build(), lookup, imported({ hp: 24 }));
	assert.deepEqual([r.differences, r.problems, r.toSettle, r.canAccept], [[], [], [], true]);
});

test('a review counts what is worn, also in the build it was imported as', () => {
	const items = [{ id: '1', entryId: 'chain-mail', name: 'Chain Mail', count: 1, inUse: true }];
	const now = build({ feats: [] });
	const theirs = { ...imported({ ac: 16 }), before: build() };
	const r = reviewBuild(now, lookup, theirs, items);
	assert.deepEqual([r.sheet.ac, r.differences], [16, []]);
	assert.deepEqual(messages(reviewBuild(now, lookup, theirs, []).differences), ['Armor class: 16 on D&D Beyond, 13 here.']);
	assert.equal(reviewBuild(now, lookup, theirs).sheet.ac, 13);
});

test('a weapon mastery the library does not know is a reminder, and does not stop it', () => {
	assert.deepEqual(reviewBuild(build(), lookup).warnings, []);
	const r = reviewBuild(build({ options: build().options.map((o) => ({ ...o, name: `Old ${o.name}` })) }), lookup, imported());
	assert.deepEqual([r.warnings.map((i) => i.code), r.toSettle, r.canAccept], [['option-unknown', 'option-unknown'], [], true]);
});

test('open choices do not stop it, but differences and rule problems do', () => {
	const open = reviewBuild(build({ options: [], classes: [{ classId: 'rogue', level: 3 }] }), lookup, imported({}, ['Ask about the hat.']));
	assert.deepEqual(open.toSettle, ['Choose a Rogue subclass.', 'Rogue: choose 2 weapon masteries.', 'Ask about the hat.']);
	assert.equal(open.canAccept, true);
	assert.equal(reviewBuild(build(), lookup, imported({ hp: 23 })).canAccept, false);
	assert.equal(reviewBuild(build({ backgroundBonuses: { dex: 3 } }), lookup, imported()).canAccept, false);
});

test('allowing a difference or a problem clears the way, and taking it back blocks it again', () => {
	const info = imported({ hp: 23 });
	let b = build({ backgroundBonuses: { dex: 3 } });
	for (const i of [...reviewBuild(b, lookup, info).differences, ...reviewBuild(b, lookup, info).problems]) b = allow(b, i, 'Boon from the DM');
	const r = reviewBuild(b, lookup, info);
	assert.deepEqual([r.differences, r.problems, r.canAccept], [[], [], true]);
	assert.deepEqual(r.allowed.map((i) => i.allowed), ['Boon from the DM', 'Boon from the DM']);
	assert.equal(reviewBuild(disallow(b, r.allowed[0]), lookup, info).canAccept, false);
	assert.equal(allow(b, r.allowed[0], 'Changed').allowed!.length, 2);
});

test('an allowance lapses when the number changes', () => {
	const b = allow(build(), reviewBuild(build(), lookup, imported({ hp: 23 })).differences[0], 'Fine');
	assert.equal(reviewBuild(b, lookup, imported({ hp: 22 })).canAccept, false);
});

test('a reason is needed, and is kept short', () => {
	assert.equal(readReason('  Reward for the dragon '), 'Reward for the dragon');
	for (const bad of ['', '   ', null, 'x'.repeat(301)]) assert.equal(readReason(bad), undefined);
});

test('importing again keeps what the DM already allowed', () => {
	const kept = { code: 'differs', message: 'a', reason: 'Fine' };
	assert.deepEqual(mergeAllowed(build(), build({ allowed: [kept] })).allowed, [kept]);
	assert.equal(mergeAllowed(build(), build()).allowed, undefined);
	assert.deepEqual(mergeAllowed(build({ allowed: [kept] }), build({ allowed: [kept, kept] })).allowed, [kept, kept]); // two problems that read the same
});

test('ids are swapped only where the whole value is the id', () => {
	const v = remapIds({ a: 'hb-x', b: ['hb-x', 'hb-x-ray'], c: { d: 'the hb-x thing' }, n: 1 }, new Map([['hb-x', 'mine']]));
	assert.deepEqual(v, { a: 'mine', b: ['mine', 'hb-x-ray'], c: { d: 'the hb-x thing' }, n: 1 });
});

test('of two problems that read the same, the one with this reason is taken back', () => {
	const issue = { code: 'x', message: 'Twice the same.' };
	const both = allow(allow(build(), issue, 'First'), issue, 'Second');
	const reasons = (b: Build) => b.allowed!.map((a) => a.reason);
	assert.deepEqual(reasons(disallow(both, { ...issue, allowed: 'Second' })), ['First']);
	assert.deepEqual(reasons(disallow(both, { ...issue, allowed: 'First' })), ['Second']);
	assert.deepEqual(reasons(allow(both, { ...issue, allowed: 'Second' }, 'Better')), ['First', 'Better']);
	assert.deepEqual(reasons(disallow(both, issue)).length, 1); // without a reason, any one of them
});
