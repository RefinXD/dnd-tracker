// Run with: npm run test:rules  (node --test --experimental-strip-types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMaster, checkBuild, computeSheet, grantedSpells, makeLookup, optionKey, problems, toSettle } from './index.ts';
import type { Ability, Build, Entry, FeatPick, Issue, Scores, SpellPick } from './types.ts';

const spell = (id: string, level: number, ...classes: string[]): Entry => ({ id, type: 'spell', name: id, level, classes });
const general = (id: string, name: string, more: Partial<Entry> = {}): Entry => ({ id, type: 'feat', name, featKind: 'general', ...more });
const weapon = (id: string, name: string, weapon: NonNullable<Entry['weapon']>): Entry => ({ id, type: 'equipment', name, weapon });
const invocation = (id: string, name: string, more: Partial<Entry> = {}): Entry => ({ id, type: 'class-option', name, group: 'invocation', classes: ['warlock'], ...more });
const ALL: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const entries: Entry[] = [
	{ id: 'orc', type: 'species', name: 'Orc', speed: 30 },
	{ id: 'human', type: 'species', name: 'Human', speed: 30, skillChoice: { count: 1 }, originFeats: 1 },
	{ id: 'elf', type: 'species', name: 'Elf', speed: 30, needsLineage: true, skillChoice: { count: 1, from: ['insight', 'perception', 'survival'] } },
	{ id: 'high-elf', type: 'lineage', name: 'High Elf', parent: 'elf', spells: [{ level: 1, spellId: 'c1', swap: true }, { level: 3, spellId: 'w1' }, { level: 5, spellId: 'w2a' }] },
	{ id: 'sage', type: 'background', name: 'Sage', abilityOptions: ['con', 'int', 'wis'], originFeat: { id: 'magic-initiate', spellList: 'wizard' }, effects: { skillProficiencies: ['arcana', 'history'] } },
	{ id: 'criminal', type: 'background', name: 'Criminal', abilityOptions: ['dex', 'con', 'int'], originFeat: { id: 'alert' }, effects: { skillProficiencies: ['sleight-of-hand', 'stealth'] } },
	{ id: 'old-soldier', type: 'background', name: 'Old Soldier', effects: { skillProficiencies: ['athletics', 'intimidation'] } }, // from an older book
	{ id: 'evoker', type: 'subclass', name: 'Evoker', classes: ['wizard'], effects: { savant: true } },
	{ id: 'devotion', type: 'subclass', name: 'Oath of Devotion', classes: ['paladin'], spells: [{ level: 3, spellId: 'p1' }, { level: 5, spellId: 'p2' }] },
	{ id: 'draconic', type: 'subclass', name: 'Draconic Sorcery', classes: ['sorcerer'], effects: { hpPerLevel: 1, unarmoredAbility: 'cha' } },
	{ id: 'fiend', type: 'subclass', name: 'Fiend Patron', classes: ['warlock'] },
	{ id: 'lore', type: 'subclass', name: 'College of Lore', classes: ['bard'], skillChoice: { count: 3 } },
	{ id: 'eldritch-knight', type: 'subclass', name: 'Eldritch Knight', classes: ['fighter'], effects: { caster: 'third', castAbility: 'int' } },
	{ id: 'alert', type: 'feat', name: 'Alert', featKind: 'origin', effects: { initiativeProficiency: true } },
	{ id: 'magic-initiate', type: 'feat', name: 'Magic Initiate', featKind: 'origin', repeatable: true },
	{ id: 'skilled', type: 'feat', name: 'Skilled', featKind: 'origin', repeatable: true, skillChoice: { count: 3, orTool: true } },
	{ id: 'ability-score-improvement', type: 'feat', name: 'Ability Score Improvement', featKind: 'general', repeatable: true, prereq: { minLevel: 4 } },
	general('grappler', 'Grappler', { raises: ['str', 'dex'], prereq: { minLevel: 4, anyAbility: { str: 13, dex: 13 } } }),
	general('resilient', 'Resilient', { raises: ALL, saveFromRaise: true }),
	general('skill-expert', 'Skill Expert', { raises: ALL, skillChoice: { count: 1 }, expertiseChoice: { count: 1 } }),
	general('keen-mind', 'Keen Mind', { effects: { abilities: { int: 1 } }, skillOrExpertise: ['arcana', 'history', 'nature'] }),
	general('fey-touched', 'Fey Touched', { raises: ['int', 'wis', 'cha'], spellChoice: { count: 1, level: 1, schools: ['Divination', 'Enchantment'] } }),
	general('ritual-caster', 'Ritual Caster', { spellChoice: { count: 'proficiency', level: 1, ritual: true } }),
	general('weapon-master', 'Weapon Master', { raises: ['str', 'dex'], weaponMastery: true }),
	general('elemental-adept', 'Elemental Adept', { raises: ['int', 'wis', 'cha'], asks: 'Damage type' }),
	general('unknown', 'Unknown'),
	{ id: 'defense', type: 'feat', name: 'Defense', featKind: 'fighting-style' },
	{ id: 'boon', type: 'feat', name: 'Boon of Fate', featKind: 'epic-boon', prereq: { minLevel: 19 } },
	...['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map((id) => spell(id, 0, 'wizard', 'sorcerer', 'bard', 'druid', 'warlock')),
	...Array.from({ length: 12 }, (_, i) => spell(`w${i + 1}`, 1, 'wizard', 'sorcerer', 'bard', 'druid', 'warlock')),
	spell('w2a', 2, 'wizard', 'sorcerer'),
	{ ...spell('charm', 1, 'bard'), school: 'Enchantment' },
	{ ...spell('hold', 2, 'bard'), school: 'Enchantment' },
	{ ...spell('bolt', 1, 'bard'), school: 'Evocation' },
	...['rite1', 'rite2', 'rite3'].map((id) => ({ ...spell(id, 1, 'cleric'), school: 'Divination', ritual: true })),
	spell('fireball', 3, 'wizard', 'sorcerer'),
	spell('p1', 1, 'paladin'), spell('p2', 2, 'paladin'), spell('p3', 1, 'paladin'), spell('p4', 1, 'paladin'), spell('p5', 1, 'paladin'), spell('p6', 1, 'paladin'),
	weapon('longsword', 'Longsword', { kind: 'martial', ranged: false, properties: ['versatile'], mastery: 'Sap' }),
	weapon('javelin', 'Javelin', { kind: 'simple', ranged: false, properties: ['thrown'], mastery: 'Slow' }),
	weapon('longbow', 'Longbow', { kind: 'martial', ranged: true, properties: ['ammunition', 'heavy', 'two-handed'], mastery: 'Slow' }),
	weapon('rapier', 'Rapier', { kind: 'martial', ranged: false, properties: ['finesse'], mastery: 'Vex' }),
	{ id: 'torch', type: 'equipment', name: 'Torch' },
	invocation('option-pact-of-the-blade', 'Pact of the Blade'),
	invocation('option-thirsting-blade', 'Thirsting Blade', { level: 5, needs: 'option-pact-of-the-blade' }),
	invocation('option-agonizing-blast', 'Agonizing Blast', { repeatable: true, reminder: 'needs a warlock cantrip that deals damage' })
];
const lookup = makeLookup(entries);
const s = (str: number, dex: number, con: number, int: number, wis: number, cha: number): Scores => ({ str, dex, con, int, wis, cha });
const picks = (classId: string, ...ids: string[]): SpellPick[] => ids.map((spellId) => ({ classId, spellId, prepared: true }));
const initiate = (list: string, ...ids: string[]): SpellPick[] => ids.map((spellId) => ({ spellId, grantedBy: `magic-initiate:${list}`, prepared: true }));
const codes = (list: Issue[]) => list.map((i) => i.code).sort();
const check = (b: Build) => checkBuild(b, lookup);

/** A complete, legal level 3 wizard. */
function wizard(over: Partial<Build> = {}): Build {
	const book = picks('wizard', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8', 'w9', 'w10', 'w11', 'w2a');
	return {
		version: 2,
		name: 'Test Wizard',
		speciesId: 'orc',
		backgroundId: 'sage',
		abilityMethod: 'point-buy',
		baseScores: s(8, 14, 14, 15, 12, 8), // 27 points
		backgroundBonuses: { int: 2, con: 1 },
		classes: [{ classId: 'wizard', level: 3, subclassId: 'evoker' }],
		hpMethod: 'average',
		feats: [{ featId: 'magic-initiate', from: 'background', spellList: 'wizard' }],
		skills: ['investigation', 'insight'],
		expertise: ['arcana'],
		options: [],
		spells: [...picks('wizard', 'c1', 'c2', 'c3'), ...book.map((p, i) => ({ ...p, prepared: i < 6 })), ...initiate('wizard', 'c4', 'c5', 'w12')],
		...over
	};
}

function paladin(over: Partial<Build> = {}): Build {
	return wizard({
		name: 'Test Paladin',
		backgroundId: 'criminal',
		baseScores: s(15, 8, 14, 8, 10, 14), // 9+0+7+0+2+7 = 25
		abilityMethod: 'manual',
		backgroundBonuses: { con: 2, dex: 1 },
		classes: [{ classId: 'paladin', level: 3, subclassId: 'devotion' }],
		feats: [{ featId: 'alert', from: 'background' }, { featId: 'defense', from: 'fighting-style', classId: 'paladin' }],
		skills: ['athletics', 'persuasion'],
		expertise: [],
		options: [{ classId: 'paladin', group: 'weapon-mastery', name: 'Longsword' }, { classId: 'paladin', group: 'weapon-mastery', name: 'Javelin' }],
		spells: picks('paladin', 'p3', 'p4', 'p5', 'p6'),
		...over
	});
}

test('complete legal characters have no issues', () => {
	assert.deepEqual(check(wizard()), []);
	assert.deepEqual(check(paladin()), []);
});

test('wizard 3 numbers', () => {
	const sh = computeSheet(wizard(), lookup);
	assert.deepEqual([sh.level, sh.proficiency, sh.scores.int, sh.scores.con], [3, 2, 17, 15]);
	assert.deepEqual([sh.casting[0].saveDc, sh.casting[0].attack, sh.casting[0].maxSpellLevel], [13, 5, 2]);
	assert.deepEqual(sh.slots.slots, [4, 2]);
	assert.equal(sh.hp, 8 + 6 + 6);
	assert.equal(sh.skills.arcana.bonus, 3 + 4);
	assert.equal(sh.passive.investigation, 15);
	assert.equal(sh.initiative, 2);
});

test('background bonuses: +2 and +1, or +1 to three, among its own scores', () => {
	assert.deepEqual(check(wizard({ backgroundBonuses: { con: 1, int: 1, wis: 1 } })), []);
	assert.deepEqual(codes(check(wizard({ backgroundBonuses: { int: 2, wis: 2 } }))), ['background-bonuses']);
	assert.deepEqual(codes(check(wizard({ backgroundBonuses: { int: 2, cha: 1 } }))), ['background-bonuses']);
	const none = check(wizard({ backgroundBonuses: {} }));
	assert.deepEqual(codes(toSettle(none)), ['background-bonuses']);
	assert.deepEqual(problems(none), []);
});

test('an older background: bonuses go anywhere, and the player picks an origin feat', () => {
	const feats: FeatPick[] = [{ featId: 'alert', from: 'background' }];
	const b = wizard({ backgroundId: 'old-soldier', backgroundBonuses: { str: 2, cha: 1 }, feats, spells: wizard().spells.filter((p) => p.classId), skills: ['arcana', 'history'] });
	assert.deepEqual(check(b), []);
	assert.deepEqual(codes(toSettle(check({ ...b, feats: [] }))), ['origin-feat']);
	assert.deepEqual(codes(check({ ...b, feats: [{ featId: 'grappler', from: 'background', asi: { dex: 1 } }] })), ['feat-kind', 'feat-prereq']);
});

test('scores that already include the bonuses keep their values, and are listed to settle', () => {
	const b = wizard({ baseScores: s(8, 14, 15, 17, 12, 8), backgroundBonuses: {}, bonusesIncluded: true });
	assert.equal(computeSheet(b, lookup).scores.int, 17);
	assert.deepEqual(codes(toSettle(check(b))), ['background-bonuses']);
	assert.deepEqual(problems(check(b)), []);
});

test('scores with unknown bonuses are still a problem when no legal split could make them', () => {
	const from = (abilityMethod: Build['abilityMethod'], ...v: Parameters<typeof s>) => codes(problems(check(wizard({ abilityMethod, baseScores: s(...v), backgroundBonuses: {}, bonusesIncluded: true }))));
	assert.deepEqual(from('point-buy', 8, 14, 15, 17, 12, 8), []);
	assert.deepEqual(from('point-buy', 10, 14, 15, 17, 12, 8), ['point-buy-cost']); // 29 at best
	assert.deepEqual(from('point-buy', 8, 16, 14, 15, 12, 8), ['point-buy-range']); // the sage can't raise Dexterity
	assert.deepEqual(from('standard-array', 8, 14, 14, 17, 12, 10), []);
	assert.deepEqual(from('standard-array', 8, 14, 16, 17, 12, 10), ['standard-array']);
});

test('point buy and standard array', () => {
	assert.deepEqual(codes(check(wizard({ baseScores: s(15, 15, 15, 15, 8, 8) }))), ['point-buy-cost']);
	assert.deepEqual(check(wizard({ abilityMethod: 'standard-array', baseScores: s(8, 14, 13, 15, 12, 10) })), []);
	assert.deepEqual(codes(check(wizard({ abilityMethod: 'standard-array' }))), ['standard-array']);
});

test("a background's own feat is needed, and only that one", () => {
	const spells = wizard().spells.filter((p) => p.classId);
	assert.deepEqual(codes(toSettle(check(wizard({ feats: [], spells })))), ['origin-feat']);
	assert.deepEqual(codes(problems(check(wizard({ feats: [{ featId: 'alert', from: 'background' }], spells })))), ['background-feat']);
	assert.deepEqual(codes(problems(check(wizard({ feats: [{ featId: 'magic-initiate', from: 'background', spellList: 'druid' }], spells: [...spells, ...initiate('druid', 'c4', 'c5', 'w12')] })))), ['background-feat']);
});

test('a human picks one extra origin feat and one extra skill', () => {
	const human = (feats: FeatPick[], skills: string[]) => wizard({ speciesId: 'human', feats: [...wizard().feats, ...feats], skills });
	const alert: FeatPick = { featId: 'alert', from: 'species' };
	assert.deepEqual(check(human([alert], ['investigation', 'insight', 'stealth'])), []);
	assert.deepEqual(codes(toSettle(check(human([], ['investigation', 'insight'])))), ['origin-feat', 'skill-missing']);
	assert.deepEqual(codes(problems(check(human([alert, { featId: 'skilled', from: 'species' }], ['investigation', 'insight', 'stealth'])))), ['feat-count']);
});

test('Magic Initiate needs two cantrips and a level 1 spell from its list, and a new list each time', () => {
	const own = wizard().spells.filter((p) => p.classId);
	assert.deepEqual(codes(toSettle(check(wizard({ spells: own })))), ['feat-spells']);
	assert.deepEqual(codes(problems(check(wizard({ spells: [...own, ...initiate('wizard', 'c4', 'p1', 'c5')] })))), ['feat-spells']);
	const twice = wizard({ speciesId: 'human', skills: ['investigation', 'insight', 'stealth'], feats: [...wizard().feats, { featId: 'magic-initiate', from: 'species', spellList: 'wizard' }] });
	assert.deepEqual(codes(problems(check(twice))), ['feat-repeat']);
});

test('every class picks its subclass at level 3', () => {
	for (const classId of ['wizard', 'cleric', 'sorcerer', 'warlock', 'fighter']) {
		const at = (level: number, subclassId?: string) => codes(check(wizard({ classes: [{ classId, level, subclassId }] }))).filter((c) => c.startsWith('subclass'));
		assert.deepEqual(at(3), ['subclass-missing'], classId);
		assert.deepEqual(at(2), [], classId);
		assert.deepEqual(at(2, 'evoker').includes('subclass-early'), true, classId);
	}
	assert.equal(toSettle(check(wizard({ classes: [{ classId: 'wizard', level: 3 }] }))).some((i) => i.code === 'subclass-missing'), true);
});

const at4 = (featId: string, asi?: Partial<Scores>, more: Partial<FeatPick> = {}): FeatPick => ({ featId, from: 'level', classId: 'wizard', classLevel: 4, asi, ...more });
const wizard4 = (feats: FeatPick[], over: Partial<Build> = {}) => wizard({ classes: [{ classId: 'wizard', level: 4, subclassId: 'evoker' }], feats: [...wizard().feats, ...feats], ...over });
const w4 = (feats: FeatPick[]) => codes(check(wizard4(feats))).filter((c) => /asi|feat|choice/.test(c));

test('a feat at each ability score level', () => {
	assert.deepEqual(w4([]), ['asi-missing']);
	assert.deepEqual(w4([at4('ability-score-improvement', { int: 2 })]), []);
	assert.deepEqual(w4([at4('ability-score-improvement', { int: 1, con: 1 })]), []);
	assert.deepEqual(w4([at4('ability-score-improvement', { int: 3 })]), ['asi-shape']);
	assert.deepEqual(w4([at4('ability-score-improvement')]), ['feat-asi']);
	assert.deepEqual(w4([at4('grappler', { dex: 1 })]), []);
	assert.deepEqual(w4([at4('grappler', { dex: 2 })]), ['half-feat']);
	assert.deepEqual(w4([at4('boon', { int: 1 })]), ['feat-prereq']);
	assert.deepEqual(w4([at4('alert')]), []);
	assert.deepEqual(w4([at4('alert', { int: 1 })]), ['half-feat']);
	assert.deepEqual(w4([{ ...at4('ability-score-improvement', { int: 2 }), classLevel: 3 }]), ['asi-missing', 'choice-level']);
});

/** The issues of one level 4 feat, by what they mean for the player. */
function featIssues(f: FeatPick, ...spellIds: string[]) {
	const spells = [...wizard().spells, ...spellIds.map((spellId) => ({ spellId, grantedBy: f.featId, prepared: true }))];
	const found = check(wizard4([f], { spells })).filter((i) => i.path === `feats.${f.featId}`);
	return { broken: codes(problems(found)), open: codes(toSettle(found)), reminders: codes(found.filter((i) => i.severity === 'warning')) };
}
const fine = { broken: [], open: [], reminders: [] };

test('a feat raises only the scores it says', () => {
	assert.deepEqual(featIssues(at4('grappler', { str: 1 })), fine);
	assert.deepEqual(featIssues(at4('grappler')), { ...fine, open: ['feat-asi'] });
	assert.deepEqual(featIssues(at4('grappler', { int: 1 })), { ...fine, broken: ['feat-asi-score'] });
	assert.deepEqual(featIssues(at4('grappler', { dex: 2 })), { ...fine, broken: ['half-feat'] });
	assert.deepEqual(featIssues(at4('grappler', { str: 1, dex: 1 })), { ...fine, broken: ['half-feat'] });
	assert.deepEqual(featIssues(at4('ability-score-improvement')), { ...fine, open: ['feat-asi'] });
});

test('a feat with a fixed increase offers no second one', () => {
	assert.deepEqual(featIssues(at4('keen-mind', undefined, { skill: 'arcana' })), fine);
	assert.deepEqual(featIssues(at4('keen-mind', { int: 1 }, { skill: 'arcana' })), { ...fine, broken: ['half-feat'] });
});

test('a general feat whose scores nobody recorded accepts any score, with a reminder', () => {
	assert.deepEqual(featIssues(at4('unknown', { str: 1 })), { ...fine, reminders: ['feat-raises-unknown'] });
	assert.deepEqual(featIssues(at4('unknown')), { ...fine, open: ['feat-asi'] });
	assert.deepEqual(featIssues(at4('unknown', { str: 2 })), { ...fine, broken: ['half-feat'] });
});

test('an epic boon raises any score', () => {
	const boon = (asi?: Partial<Scores>) =>
		check(wizard({ classes: [{ classId: 'wizard', level: 19, subclassId: 'evoker' }], feats: [...wizard().feats, { featId: 'boon', from: 'level', classId: 'wizard', classLevel: 19, asi }] })).filter((i) => i.path === 'feats.boon');
	assert.deepEqual(boon({ cha: 1 }), []);
	assert.deepEqual([codes(boon()), codes(toSettle(boon()))], [['feat-asi'], ['feat-asi']]);
});

test('a feat that gives a skill from a list needs one of those', () => {
	assert.deepEqual(featIssues(at4('keen-mind')), { ...fine, open: ['feat-skill'] });
	assert.deepEqual(featIssues(at4('keen-mind', undefined, { skill: 'stealth' })), { ...fine, broken: ['feat-skill'] });
	assert.deepEqual(featIssues(at4('grappler', { dex: 1 }, { skill: 'stealth' })), { ...fine, broken: ['feat-skill'] });
});

test('a feat that gives spells: the right number, level, school and ritual', () => {
	const fey = at4('fey-touched', { int: 1 });
	assert.deepEqual(featIssues(fey, 'charm'), fine);
	assert.deepEqual(featIssues(fey), { ...fine, open: ['feat-spells'] });
	assert.deepEqual(featIssues(fey, 'bolt'), { ...fine, broken: ['feat-spells'] });
	assert.deepEqual(featIssues(fey, 'hold'), { ...fine, broken: ['feat-spells'] });
	assert.deepEqual(featIssues(fey, 'charm', 'rite1'), { ...fine, broken: ['feat-spells'] });
	const ritual = (...ids: string[]) => {
		const { broken, open } = featIssues(at4('ritual-caster', { int: 1 }), ...ids);
		return { broken, open };
	};
	assert.deepEqual(ritual('rite1', 'rite2'), { broken: [], open: [] }); // the proficiency bonus is 2
	assert.deepEqual(ritual('rite1'), { broken: [], open: ['feat-spells'] });
	assert.deepEqual(ritual('rite1', 'charm'), { broken: ['feat-spells'], open: [] });
	assert.deepEqual(ritual('rite1', 'rite2', 'rite3'), { broken: ['feat-spells'], open: [] });
});

test('a feat can ask for a weapon mastery, or for something the app only writes down', () => {
	assert.deepEqual(featIssues(at4('weapon-master', { str: 1 })), { ...fine, open: ['feat-mastery'] });
	assert.deepEqual(featIssues(at4('weapon-master', { str: 1 }, { mastery: 'Longsword' })), fine);
	assert.deepEqual(featIssues(at4('weapon-master', { str: 1 }, { mastery: 'Laser Sword' })), { ...fine, reminders: ['option-unknown'] });
	assert.deepEqual(featIssues(at4('grappler', { str: 1 }, { mastery: 'Longsword' })), { ...fine, broken: ['feat-mastery'] });
	assert.deepEqual(featIssues(at4('elemental-adept', { int: 1 })), { ...fine, open: ['feat-detail'] });
	assert.deepEqual(featIssues(at4('elemental-adept', { int: 1 }, { detail: 'Fire' })), fine);
});

test('Skill Expert gives a skill, and expertise in any skill the character has', () => {
	const expert = (skills: string[], expertise: string[]) => check(wizard4([at4('skill-expert', { dex: 1 })], { skills, expertise })).filter((i) => /skill|expertise/.test(i.code));
	assert.deepEqual(expert(['investigation', 'insight', 'stealth'], ['arcana', 'stealth']), []);
	const open = expert(['investigation', 'insight', 'stealth'], ['arcana']);
	assert.deepEqual([codes(toSettle(open)), problems(open)], [['expertise-missing'], []]);
	assert.deepEqual(codes(problems(expert(['investigation', 'insight', 'stealth'], ['arcana', 'stealth', 'insight']))), ['expertise-source']);
});

test('Resilient makes its raised score a proficient saving throw', () => {
	const saves = (f: FeatPick) => computeSheet(wizard4([f]), lookup).saves;
	assert.deepEqual(saves(at4('resilient', { con: 1 })).con, { bonus: 3 + 2, proficient: true }); // Constitution 16
	assert.equal(saves(at4('resilient', { con: 1 })).str.proficient, false);
	assert.equal(saves(at4('unknown', { con: 1 })).con.proficient, false);
});

test("a feat's skill is proficiency, or expertise when the character already has it", () => {
	const mind = (skill: string, over: Partial<Build> = {}) => computeSheet(wizard4([at4('keen-mind', undefined, { skill })], { expertise: [], ...over }), lookup).skills[skill];
	assert.deepEqual([mind('arcana').proficient, mind('arcana').expertise], [true, true]); // from the background
	assert.deepEqual([mind('nature').proficient, mind('nature').expertise], [true, false]);
	assert.deepEqual([mind('nature').bonus, mind('arcana').bonus], [4 + 2, 4 + 4]); // Intelligence 18
	assert.equal(mind('nature', { skills: ['nature', 'insight'] }).expertise, true); // from the class
	const twice = computeSheet(wizard4([at4('keen-mind', undefined, { skill: 'nature' }), at4('unknown', undefined, { skill: 'nature' })]), lookup);
	assert.equal(twice.skills.nature.expertise, true); // one feat gives the skill, the other expertise in it
});

test("a feat's skill leaves the class and background picks alone", () => {
	const skills = (own: string[], skill: string) => check(wizard4([at4('keen-mind', undefined, { skill })], { skills: own })).filter((i) => /skill|expertise/.test(i.code));
	assert.deepEqual(skills(['investigation', 'insight'], 'nature'), []);
	assert.deepEqual(skills(['nature', 'insight'], 'nature'), []);
	assert.deepEqual(skills(['investigation', 'insight'], 'arcana'), []);
	const open = skills(['insight'], 'nature');
	assert.deepEqual(codes(toSettle(open)), ['skill-missing']);
	assert.match(open[0].message, /Nature/); // still a legal class pick: the feat then gives expertise in it
});

test('scores stop at 20, and an epic boon can go past it', () => {
	const w = (feats: FeatPick[]) =>
		codes(check(wizard({ abilityMethod: 'manual', baseScores: s(8, 14, 14, 18, 12, 8), classes: [{ classId: 'wizard', level: 19, subclassId: 'evoker' }], feats: [...wizard().feats, ...feats] }))).includes('score-cap');
	assert.equal(w([]), false); // 18 + 2
	assert.equal(w([{ featId: 'ability-score-improvement', from: 'level', classId: 'wizard', classLevel: 4, asi: { int: 1, con: 1 } }]), true);
	assert.equal(w([{ featId: 'boon', from: 'level', classId: 'wizard', classLevel: 19, asi: { int: 1 } }]), false);
});

test('fighting style classes need a style feat, and nobody else gets one', () => {
	assert.deepEqual(codes(toSettle(check(paladin({ feats: [{ featId: 'alert', from: 'background' }] })))), ['fighting-style']);
	assert.deepEqual(codes(problems(check(wizard({ feats: [...wizard().feats, { featId: 'defense', from: 'fighting-style', classId: 'wizard' }] })))), ['fighting-style']);
	assert.deepEqual(codes(problems(check(paladin({ feats: [{ featId: 'alert', from: 'background' }, { featId: 'alert', from: 'fighting-style', classId: 'paladin' }] })))), ['feat-kind', 'feat-repeat']);
});

test('skills must fit the picks: class list, background, species and subclass', () => {
	assert.deepEqual(codes(problems(check(wizard({ skills: ['investigation', 'athletics'] })))), ['skill-source']);
	assert.deepEqual(codes(problems(check(wizard({ skills: ['investigation', 'insight', 'nature'] })))), ['skill-source']);
	const missing = toSettle(check(wizard({ skills: ['investigation'] })));
	assert.deepEqual(codes(missing), ['skill-missing']);
	assert.match(missing[0].message, /1 more skill.*Wizard/);
});

test('a skill the background already gives never uses up a pick', () => {
	assert.deepEqual(check(wizard({ skills: ['arcana', 'history', 'investigation', 'insight'] })), []);
});

test('skills are shared out so that every legal set fits', () => {
	// Insight could be the elf pick or a wizard pick. Perception can only be the elf pick.
	const elf = (skills: string[]) => check(wizard({ speciesId: 'elf', lineageId: 'high-elf', skills }));
	assert.deepEqual(elf(['insight', 'investigation', 'perception']), []);
	assert.deepEqual(elf(['perception', 'nature', 'insight']), []);
	assert.deepEqual(codes(problems(elf(['perception', 'survival', 'insight']))), ['skill-source']);
});

test('Skilled can be spent on tools, so it never leaves skills missing', () => {
	const b = wizard({ backgroundId: 'old-soldier', backgroundBonuses: { int: 2, con: 1 }, feats: [{ featId: 'skilled', from: 'background' }], spells: wizard().spells.filter((p) => p.classId), skills: ['arcana', 'history', 'stealth'] });
	assert.deepEqual(check(b), []);
});

test('expertise needs proficiency, the right number and the right skills', () => {
	assert.deepEqual(codes(problems(check(wizard({ expertise: ['stealth'] })))), ['expertise-source', 'expertise-without-proficiency']);
	assert.deepEqual(codes(problems(check(wizard({ expertise: ['insight'] })))), ['expertise-source']); // Scholar has its own list
	assert.deepEqual(codes(toSettle(check(wizard({ expertise: [] })))), ['expertise-missing']);
	assert.deepEqual(codes(problems(check(wizard({ expertise: ['arcana', 'history'] })))), ['expertise-source']);
});

test('species with lineages need one of their own', () => {
	const elf = (lineageId?: string) => check(wizard({ speciesId: 'elf', lineageId, skills: ['investigation', 'insight', 'perception'] }));
	assert.deepEqual(codes(toSettle(elf())), ['lineage-missing']);
	assert.deepEqual(codes(problems(check(wizard({ lineageId: 'high-elf' })))), ['lineage-species']);
});

test('cantrips and prepared spells: too few is to settle, too many is a problem', () => {
	const bard = (spells: SpellPick[]) => check(paladin({ classes: [{ classId: 'bard', level: 3, subclassId: 'lore' }], options: [], spells })).filter((i) => /spell|cantrip/.test(i.code));
	assert.deepEqual(bard(picks('bard', 'c1', 'c2', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6')), []);
	assert.deepEqual(codes(toSettle(bard(picks('bard', 'c1', 'w1', 'w2')))), ['cantrip-count', 'spell-count']);
	assert.deepEqual(codes(problems(bard(picks('bard', 'c1', 'c2', 'c3', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7')))), ['cantrip-count', 'spell-count']);
	assert.match(toSettle(bard([]))[1].message, /6 more/);
});

test('a wizard has a spellbook, and prepares from it', () => {
	const own = wizard().spells;
	const small = check(wizard({ spells: own.filter((p) => p.spellId !== 'w11') }));
	assert.deepEqual(codes(toSettle(small)), ['spellbook']); // 6 + 2 + 2, plus 2 from Evocation Savant
	assert.deepEqual(problems(small), []);
	const unprepared = check(wizard({ spells: own.map((p) => ({ ...p, prepared: false })) }));
	assert.deepEqual(codes(toSettle(unprepared)), ['spell-count']);
	const all = check(wizard({ spells: own.map((p) => ({ ...p, prepared: true })) }));
	assert.deepEqual(codes(problems(all)), ['spell-count']);
});

test('spells need the right list and level', () => {
	const swap = (from: string, to: string) => check(wizard({ spells: wizard().spells.map((p) => (p.spellId === from ? { ...p, spellId: to } : p)) }));
	assert.deepEqual(codes(swap('w1', 'fireball')), ['spell-level']);
	assert.deepEqual(codes(swap('w1', 'p1')), ['spell-list']);
	assert.deepEqual(codes(swap('w1', 'w3')), ['spell-repeat']);
	assert.deepEqual(codes(swap('w1', 'nope')).includes('unknown-spell'), true);
});

test('spells from a feat or feature do not count towards a class', () => {
	const extra: SpellPick[] = [{ spellId: 'c6', grantedBy: 'Pact of the Tome' }, { spellId: 'fireball', grantedBy: 'A boon' }];
	assert.deepEqual(check(wizard({ spells: [...wizard().spells, ...extra] })), []);
});

test('the Magician and Thaumaturge options give one more cantrip', () => {
	const druid = (options: Build['options'], ...cantrips: string[]) =>
		codes(check(paladin({ classes: [{ classId: 'druid', level: 1 }], options, spells: picks('druid', ...cantrips, 'w1', 'w2', 'w3', 'w4') }))).filter((c) => /cantrip|option/.test(c));
	const magician = [{ classId: 'druid', group: 'primal-order', name: 'Magician' }];
	assert.deepEqual(druid(magician, 'c1', 'c2', 'c3'), []);
	assert.deepEqual(druid(magician, 'c1', 'c2'), ['cantrip-count']);
	assert.deepEqual(druid([], 'c1', 'c2'), ['option-missing']);
});

test('always prepared spells arrive with their level', () => {
	assert.deepEqual(grantedSpells(paladin(), lookup).map((g) => g.spellId), ['divine-smite', 'p1']);
	const elf = wizard({ speciesId: 'elf', lineageId: 'high-elf' });
	assert.deepEqual(grantedSpells(elf, lookup).map((g) => g.spellId), ['c1', 'w1']);
	// the high elf cantrip can be swapped for another
	const swapped = { ...elf, spells: [...elf.spells, { spellId: 'c6', grantedBy: 'high-elf' }] };
	assert.deepEqual(grantedSpells(swapped, lookup).map((g) => g.spellId), ['w1']);
});

test('weapon masteries and invocations are counted', () => {
	const one = paladin().options.slice(0, 1);
	assert.deepEqual(codes(toSettle(check(paladin({ options: one })))), ['option-missing']);
	assert.deepEqual(codes(problems(check(paladin({ options: [...paladin().options, { classId: 'paladin', group: 'weapon-mastery', name: 'Mace' }] })))), ['option-count']);
	assert.deepEqual(codes(problems(check(wizard({ options: one.map((o) => ({ ...o, classId: 'wizard' })) })))), ['option-count']);
});

test('entries are found by id, and options and weapons by name in any case', () => {
	assert.equal(lookup('longsword')?.name, 'Longsword');
	assert.equal(optionKey('invocation', 'Agonizing Blast'), 'option:invocation:agonizing blast');
	assert.equal(lookup(optionKey('invocation', 'AGONIZING blast'))?.id, 'option-agonizing-blast');
	assert.equal(lookup(optionKey('weapon-mastery', 'longsword'))?.id, 'longsword');
	assert.equal(lookup(optionKey('metamagic', 'Agonizing Blast')), undefined);
	assert.equal(lookup(optionKey('invocation', 'Agonizing Blast (Eldritch Blast)'))?.id, 'option-agonizing-blast');
	assert.equal(lookup(optionKey('invocation', 'Laser Blast (Eldritch Blast)')), undefined);
	const named = (id: string, name: string): Entry => ({ id, type: 'class-option', name, group: 'invocation' });
	const own = makeLookup([named('blast', 'Agonizing Blast'), named('hb-blast', 'Agonizing Blast (Fire)')]);
	assert.equal(own(optionKey('invocation', 'Agonizing Blast (Fire)'))?.id, 'hb-blast'); // the exact name goes first
	assert.equal(lookup(optionKey('weapon-mastery', 'Torch')), undefined);
});

test('which weapons a class can master', () => {
	const [longsword, longbow, rapier, javelin] = ['longsword', 'longbow', 'rapier', 'javelin'].map((id) => lookup(id)!.weapon!);
	assert.equal(canMaster('barbarian', longbow), false);
	assert.equal(canMaster('barbarian', longsword), true);
	assert.equal(canMaster('rogue', longsword), false);
	assert.equal(canMaster('rogue', rapier), true);
	assert.equal(canMaster('rogue', { ...longsword, properties: ['light'] }), true);
	assert.equal(canMaster('rogue', javelin), true);
	assert.equal(canMaster('fighter', longbow), true);
});

/** The issues of a class's options by name, apart from how many there should be. */
function optionIssues(classId: string, level: number, group: string, ...names: string[]) {
	const b = paladin({ classes: [{ classId, level }], options: names.map((name) => ({ classId, group, name })) });
	const found = check(b).filter((i) => i.code.startsWith('option') && !['option-missing', 'option-count'].includes(i.code));
	return { broken: codes(problems(found)), reminders: codes(found.filter((i) => i.severity === 'warning')) };
}

test('an invocation can need a level, another invocation, or a word from the DM', () => {
	const warlock = (level: number, ...names: string[]) => optionIssues('warlock', level, 'invocation', ...names);
	assert.deepEqual(warlock(5, 'Pact of the Blade', 'Thirsting Blade'), { broken: [], reminders: [] });
	assert.deepEqual(warlock(4, 'Pact of the Blade', 'Thirsting Blade'), { broken: ['option-level'], reminders: [] });
	assert.deepEqual(warlock(5, 'Thirsting Blade'), { broken: ['option-needs'], reminders: [] });
	assert.deepEqual(warlock(5, 'Pact of the Blade', 'Pact of the Blade'), { broken: ['option-repeat'], reminders: [] });
	assert.deepEqual(warlock(5, 'Agonizing Blast', 'Agonizing Blast'), { broken: [], reminders: ['option-confirm'] });
});

test('a level an option needs is a level in its own class', () => {
	const b = paladin({ classes: [{ classId: 'warlock', level: 4 }, { classId: 'paladin', level: 3, subclassId: 'devotion' }], options: ['Pact of the Blade', 'Thirsting Blade'].map((name) => ({ classId: 'warlock', group: 'invocation', name })) });
	assert.ok(codes(check(b)).includes('option-level'));
});

test('weapon masteries: only weapons the class can master, each once', () => {
	assert.deepEqual(optionIssues('fighter', 1, 'weapon-mastery', 'Longsword', 'Longbow'), { broken: [], reminders: [] });
	assert.deepEqual(optionIssues('barbarian', 1, 'weapon-mastery', 'Longsword', 'Longbow'), { broken: ['option-weapon'], reminders: [] });
	assert.deepEqual(optionIssues('rogue', 1, 'weapon-mastery', 'Rapier', 'Rapier'), { broken: ['option-repeat'], reminders: [] });
});

test('a stored name the library does not know is only a reminder, and still counts as a pick', () => {
	const unknown = { broken: [], reminders: ['option-unknown'] };
	assert.deepEqual(optionIssues('fighter', 1, 'weapon-mastery', 'Laser Sword'), unknown);
	assert.deepEqual(optionIssues('fighter', 1, 'weapon-mastery', 'Laser Sword', 'Laser Sword'), unknown);
	assert.deepEqual(optionIssues('druid', 1, 'primal-order', 'Knight'), unknown);
	assert.deepEqual(optionIssues('druid', 1, 'primal-order', 'Warden'), { broken: [], reminders: [] });
	assert.deepEqual(optionIssues('cleric', 1, 'divine-order', 'Protector'), { broken: [], reminders: [] });
	const b = paladin({ options: ['Laser Sword', 'Moon Hammer'].map((name) => ({ classId: 'paladin', group: 'weapon-mastery', name })) });
	assert.deepEqual(codes(check(b)), ['option-unknown', 'option-unknown']);
	assert.deepEqual(codes(checkBuild(paladin(), (id) => entries.find((e) => e.id === id))), ['option-unknown', 'option-unknown']); // a lookup by id only
});

test('every issue says which choice it belongs to', () => {
	const feat = check(wizard4([at4('keen-mind', { int: 1 })])).filter((i) => ['feat-skill', 'half-feat'].includes(i.code));
	assert.deepEqual(feat.map((i) => i.path), ['feats.keen-mind', 'feats.keen-mind']);
	const option = check(paladin({ options: [{ classId: 'paladin', group: 'weapon-mastery', name: 'Laser Sword' }] }));
	assert.deepEqual(option.map((i) => i.path), ['options.paladin/weapon-mastery', 'options.paladin/weapon-mastery']);
});

const multi = (classes: Build['classes'], cha = 16) => paladin({ baseScores: s(15, 10, 14, 8, 10, cha), classes, spells: [] });

test('multiclass slots: half casters round up, third casters round down', () => {
	const slots = (classes: Build['classes']) => computeSheet(multi(classes), lookup).slots;
	assert.equal(slots([{ classId: 'paladin', level: 5, subclassId: 'devotion' }, { classId: 'sorcerer', level: 2 }]).casterLevel, 5);
	assert.equal(slots([{ classId: 'fighter', level: 8, subclassId: 'eldritch-knight' }, { classId: 'wizard', level: 2 }]).casterLevel, 4);
	assert.deepEqual(slots([{ classId: 'warlock', level: 3, subclassId: 'fiend' }, { classId: 'sorcerer', level: 3, subclassId: 'draconic' }]), { slots: [4, 2], pact: { count: 2, level: 2 }, casterLevel: 3 });
});

test('paladins and rangers cast from level 1', () => {
	const sh = (level: number) => computeSheet(multi([{ classId: 'paladin', level }]), lookup);
	assert.deepEqual([1, 2, 3, 5, 9].map((l) => sh(l).slots.slots), [[2], [2], [3], [4, 2], [4, 3, 2]]);
	assert.deepEqual([1, 5, 9, 13, 17].map((l) => sh(l).casting[0].maxSpellLevel), [1, 2, 3, 4, 5]);
});

test('multiclass prerequisites apply to every class', () => {
	const issues = check(multi([{ classId: 'paladin', level: 3, subclassId: 'devotion' }, { classId: 'sorcerer', level: 1 }], 12)).filter((i) => i.code === 'multiclass-prereq');
	assert.equal(issues.length, 2);
	assert.match(issues[0].message, /Strength 13 and Charisma 13/);
});

test('a class added later gives only its multiclass skills', () => {
	const b = multi([{ classId: 'paladin', level: 3, subclassId: 'devotion' }, { classId: 'bard', level: 1 }]);
	const skillIssues = (skills: string[]) => codes(check({ ...b, skills })).filter((c) => c.startsWith('skill'));
	assert.deepEqual(skillIssues(['athletics', 'persuasion', 'nature']), []);
	assert.deepEqual(skillIssues(['athletics', 'persuasion', 'nature', 'arcana']), ['skill-source']);
});

test('a problem the DM allowed stops counting, until it changes', () => {
	const b = wizard({ baseScores: s(8, 15, 14, 15, 12, 8) });
	const [p] = problems(check(b));
	assert.equal(p.code, 'point-buy-cost');
	const allowed = [{ code: p.code, message: p.message, reason: 'Boon' }];
	const after = check({ ...b, allowed });
	assert.deepEqual(problems(after), []);
	assert.equal(after[0].allowed, 'Boon');
	assert.deepEqual(codes(problems(check({ ...b, allowed, baseScores: s(8, 15, 15, 15, 12, 8) }))), ['point-buy-cost']);
});

test('proficiency prerequisites are warnings, not problems', () => {
	const extra: Entry = { id: 'ham', type: 'feat', name: 'Heavy Armor Master', featKind: 'general', raises: ['str', 'con'], prereq: { proficiency: 'heavy armor' } };
	const b = wizard({ classes: [{ classId: 'wizard', level: 4, subclassId: 'evoker' }], feats: [...wizard().feats, { featId: 'ham', from: 'level', classId: 'wizard', classLevel: 4, asi: { con: 1 } }] });
	const issues = checkBuild(b, (id) => (id === 'ham' ? extra : lookup(id))).filter((i) => i.code.startsWith('feat'));
	assert.deepEqual(codes(issues), ['feat-prereq-confirm']);
	assert.deepEqual(problems(issues), []);
});
