// Run with: npm run test:rules  (node --test --experimental-strip-types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocking, checkBuild, computeSheet } from './index.ts';
import type { Build, Entry, Scores } from './types.ts';

const entries: Entry[] = [
	{ id: 'human', type: 'race', name: 'Human', effects: { abilityBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 } } },
	{ id: 'half-elf', type: 'race', name: 'Half-Elf', effects: { abilityBonuses: { cha: 2 } } },
	{ id: 'hill-dwarf', type: 'subrace', name: 'Hill Dwarf', effects: { abilityBonuses: { wis: 1 } } },
	{ id: 'dwarf', type: 'race', name: 'Dwarf', effects: { abilityBonuses: { con: 2 } } },
	{ id: 'sage', type: 'background', name: 'Sage' },
	{ id: 'evocation', type: 'subclass', name: 'School of Evocation', classes: ['wizard'] },
	{ id: 'devotion', type: 'subclass', name: 'Oath of Devotion', classes: ['paladin'] },
	{ id: 'draconic', type: 'subclass', name: 'Draconic Bloodline', classes: ['sorcerer'] },
	{ id: 'fiend', type: 'subclass', name: 'The Fiend', classes: ['warlock'] },
	{ id: 'eldritch-knight', type: 'subclass', name: 'Eldritch Knight', classes: ['fighter'], effects: { caster: 'third', castAbility: 'int' } },
	{ id: 'grappler', type: 'feat', name: 'Grappler', prereq: { abilities: { str: 13 } } },
	{ id: 'resilient', type: 'feat', name: 'Resilient' },
	{ id: 'fireball', type: 'spell', name: 'Fireball', level: 3, classes: ['sorcerer', 'wizard'] },
	{ id: 'wish', type: 'spell', name: 'Wish', level: 9, classes: ['sorcerer', 'wizard'] },
	{ id: 'cure-wounds', type: 'spell', name: 'Cure Wounds', level: 1, classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger'] },
	{ id: 'shield', type: 'spell', name: 'Shield', level: 1, classes: ['sorcerer', 'wizard'] }
];
const lookup = (id: string) => entries.find((e) => e.id === id);

const s = (str: number, dex: number, con: number, int: number, wis: number, cha: number): Scores => ({ str, dex, con, int, wis, cha });

function wizard5(): Build {
	return {
		version: 1,
		name: 'Test Wizard',
		raceId: 'human',
		backgroundId: 'sage',
		abilityMethod: 'point-buy',
		baseScores: s(8, 14, 14, 15, 12, 8), // 27 points
		racialBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
		customOrigin: false,
		classes: [{ classId: 'wizard', level: 5, subclassId: 'evocation' }],
		hpMethod: 'average',
		choices: [{ classId: 'wizard', classLevel: 4, kind: 'asi', asi: { int: 2 } }],
		skills: ['arcana', 'history'],
		expertise: [],
		spells: [
			{ classId: 'wizard', spellId: 'fireball' },
			{ classId: 'wizard', spellId: 'shield' }
		]
	};
}

test('a legal level 5 wizard has no issues', () => {
	assert.deepEqual(checkBuild(wizard5(), lookup), []);
});

test('wizard 5 numbers', () => {
	const sh = computeSheet(wizard5(), lookup);
	assert.equal(sh.level, 5);
	assert.equal(sh.proficiency, 3);
	assert.equal(sh.scores.int, 18);
	assert.equal(sh.casting[0].saveDc, 15);
	assert.equal(sh.casting[0].attack, 7);
	assert.equal(sh.casting[0].maxSpellLevel, 3);
	assert.deepEqual(sh.slots.slots, [4, 3, 2]);
	assert.equal(sh.hp, 8 + 4 * 6); // 6+2 at level 1, then 4+2 per level
	assert.equal(sh.saves.int.bonus, 4 + 3);
	assert.equal(sh.skills.arcana.bonus, 7);
	assert.equal(sh.passive.perception, 11);
	assert.equal(sh.passive.investigation, 14);
	assert.equal(sh.initiative, 2);
	assert.equal(sh.acHint, 12);
});

test('spell above castable level is rejected', () => {
	const b = wizard5();
	b.spells.push({ classId: 'wizard', spellId: 'wish' });
	assert.deepEqual(checkBuild(b, lookup).map((i) => i.code), ['spell-level']);
});

test('spell off the class list is rejected', () => {
	const b = wizard5();
	b.spells.push({ classId: 'wizard', spellId: 'cure-wounds' });
	assert.deepEqual(checkBuild(b, lookup).map((i) => i.code), ['spell-list']);
});

test('missing ASI and missing subclass are reported', () => {
	const b = wizard5();
	b.choices = [];
	b.classes[0].subclassId = undefined;
	const codes = checkBuild(b, lookup).map((i) => i.code).sort();
	assert.deepEqual(codes, ['asi-missing', 'subclass-missing']);
});

test('point buy over 27 points is rejected', () => {
	const b = wizard5();
	b.baseScores = s(15, 15, 15, 15, 8, 8);
	assert.ok(checkBuild(b, lookup).some((i) => i.code === 'point-buy-cost'));
});

test('standard array must be used exactly once', () => {
	const b = wizard5();
	b.abilityMethod = 'standard-array';
	b.baseScores = s(8, 14, 13, 15, 12, 10);
	assert.deepEqual(checkBuild(b, lookup), []);
	b.baseScores = s(15, 15, 13, 12, 10, 8);
	assert.ok(checkBuild(b, lookup).some((i) => i.code === 'standard-array'));
});

test('feat prerequisites are checked', () => {
	const b = wizard5();
	b.choices = [{ classId: 'wizard', classLevel: 4, kind: 'feat', featId: 'grappler' }];
	assert.deepEqual(checkBuild(b, lookup).map((i) => i.code), ['feat-prereq']);
});

test('scores cannot pass 20', () => {
	const b = wizard5();
	b.baseScores = s(8, 13, 13, 15, 12, 8);
	b.classes[0].level = 8;
	b.choices.push({ classId: 'wizard', classLevel: 8, kind: 'asi', asi: { int: 2 } });
	b.racialBonuses = { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 };
	// 15 + 1 + 2 + 2 = 20 is fine
	assert.ok(!checkBuild(b, lookup).some((i) => i.code === 'score-cap'));
	b.choices[1].asi = { int: 1, con: 1 };
	b.baseScores.int = 15;
	b.choices[0].asi = { int: 2 };
	b.racialBonuses.int = 1;
	b.choices.push({ classId: 'wizard', classLevel: 12, kind: 'asi', asi: { int: 2 } });
	b.classes[0].level = 12;
	// 15 + 1 + 2 + 1 + 2 = 21
	assert.ok(checkBuild(b, lookup).some((i) => i.code === 'score-cap'));
});

test('custom origin may move bonuses but keep their values', () => {
	const b = wizard5();
	b.raceId = 'dwarf';
	b.subraceId = 'hill-dwarf';
	b.racialBonuses = { int: 2, dex: 1 };
	b.customOrigin = true;
	assert.deepEqual(checkBuild(b, lookup), []);
	b.racialBonuses = { int: 2, dex: 2 };
	assert.ok(checkBuild(b, lookup).some((i) => i.code === 'racial-bonuses'));
	b.customOrigin = false;
	b.racialBonuses = { int: 2, dex: 1 };
	assert.ok(checkBuild(b, lookup).some((i) => i.code === 'racial-bonuses'));
});

function paladinSorcerer(cha: number): Build {
	return {
		...wizard5(),
		name: 'Test Sorcadin',
		raceId: 'half-elf',
		racialBonuses: { cha: 2 },
		abilityMethod: 'manual',
		baseScores: s(14, 10, 14, 8, 10, cha - 2),
		classes: [
			{ classId: 'paladin', level: 6, subclassId: 'devotion' },
			{ classId: 'sorcerer', level: 2, subclassId: 'draconic' }
		],
		choices: [{ classId: 'paladin', classLevel: 4, kind: 'asi', asi: { str: 1, con: 1 } }],
		spells: [
			{ classId: 'paladin', spellId: 'cure-wounds' },
			{ classId: 'sorcerer', spellId: 'shield' }
		]
	};
}

test('multiclass slots use the combined caster level', () => {
	const b = paladinSorcerer(16);
	assert.deepEqual(checkBuild(b, lookup), []);
	const sh = computeSheet(b, lookup);
	assert.equal(sh.slots.casterLevel, 5); // 6/2 + 2
	assert.deepEqual(sh.slots.slots, [4, 3, 2]);
	// each class still learns spells by its own level
	assert.equal(sh.casting.find((c) => c.classId === 'sorcerer')!.maxSpellLevel, 1);
	assert.equal(sh.casting.find((c) => c.classId === 'paladin')!.maxSpellLevel, 2);
	// sorcerer 2 cannot take fireball even though level 3 slots exist
	b.spells.push({ classId: 'sorcerer', spellId: 'fireball' });
	assert.deepEqual(checkBuild(b, lookup).map((i) => i.code), ['spell-level']);
});

test('multiclass prerequisites apply', () => {
	const issues = checkBuild(paladinSorcerer(12), lookup);
	assert.deepEqual(issues.map((i) => i.code), ['multiclass-prereq', 'multiclass-prereq']);
	assert.match(issues[0].message, /Strength 13 and Charisma 13/);
});

test('a lone half caster rounds up', () => {
	const b = paladinSorcerer(16);
	b.classes = [{ classId: 'paladin', level: 5, subclassId: 'devotion' }];
	b.spells = [];
	const sh = computeSheet(b, lookup);
	assert.equal(sh.slots.casterLevel, 3);
	assert.deepEqual(sh.slots.slots, [4, 2]);
});

test('warlock pact slots stay separate', () => {
	const b = paladinSorcerer(16);
	b.classes = [
		{ classId: 'warlock', level: 3, subclassId: 'fiend' },
		{ classId: 'sorcerer', level: 3, subclassId: 'draconic' }
	];
	b.choices = [];
	b.spells = [];
	const sh = computeSheet(b, lookup);
	assert.deepEqual(sh.slots.slots, [4, 2]);
	assert.deepEqual(sh.slots.pact, { count: 2, level: 2 });
});

test('eldritch knight casts as a third caster', () => {
	const b = wizard5();
	b.classes = [{ classId: 'fighter', level: 7, subclassId: 'eldritch-knight' }];
	b.choices = [
		{ classId: 'fighter', classLevel: 4, kind: 'asi', asi: { int: 2 } },
		{ classId: 'fighter', classLevel: 6, kind: 'feat', featId: 'resilient', asi: { con: 1 } }
	];
	b.spells = [{ classId: 'fighter', spellId: 'shield' }];
	// shield is not on the fighter list (EK uses the wizard list) — the DM adds 'fighter:eldritch-knight' to such entries
	assert.deepEqual(checkBuild(b, lookup).map((i) => i.code), ['spell-list']);
	lookup('shield')!.classes!.push('fighter:eldritch-knight');
	assert.deepEqual(checkBuild(b, lookup), []);
	const sh = computeSheet(b, lookup);
	assert.equal(sh.slots.casterLevel, 3);
	assert.deepEqual(sh.slots.slots, [4, 2]);
	assert.equal(sh.casting[0].maxSpellLevel, 2);
});

test('proficiency prerequisites are warnings, not blockers', () => {
	entries.push({ id: 'heavy-armor-master', type: 'feat', name: 'Heavy Armor Master', prereq: { proficiency: 'heavy armor' } });
	const b = wizard5();
	b.choices = [{ classId: 'wizard', classLevel: 4, kind: 'feat', featId: 'heavy-armor-master' }];
	const issues = checkBuild(b, lookup);
	assert.equal(issues.length, 1);
	assert.equal(issues[0].severity, 'warning');
	assert.deepEqual(blocking(issues), []);
});
