// Run with: npm run test:rules  (node --test --experimental-strip-types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMaster, checkBuild, computeSheet, grantedSpells, makeLookup, optionKey, problems, skillPicks, toSettle } from './index.ts';
import { entries, initiate, lookup, paladin, picks, s, wizard } from './fixtures.ts';
import type { Build, Entry, FeatPick, Issue, Scores, SpellPick } from './types.ts';

const codes = (list: Issue[]) => list.map((i) => i.code).sort();
const check = (b: Build) => checkBuild(b, lookup);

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
	const almost = check(wizard4([at4('grappler', { dex: 1 })], { baseScores: { ...wizard().baseScores, str: 8, dex: 12 } }));
	assert.ok(codes(almost).includes('feat-prereq')); // the feat's own +1 comes too late
	assert.deepEqual(w4([at4('alert')]), []);
	assert.deepEqual(w4([at4('alert', { int: 1 })]), ['half-feat']);
	assert.deepEqual(w4([{ ...at4('ability-score-improvement', { int: 2 }), classLevel: 3 }]), ['asi-missing', 'choice-level', 'feat-prereq']); // and it needs character level 4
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

test('an invocation that improves a cantrip asks nothing once there is a fitting one for each pick', () => {
	const cantrip = (id: string, name: string, roll: 'attack' | 'con', range: string): Entry => ({ id, type: 'spell', name, level: 0, classes: ['warlock'], range, cantrip: { dice: '1d10', type: 'force', roll } });
	const invocation = (id: string, name: string): Entry => ({ id, type: 'class-option', name, group: 'invocation', classes: ['warlock'], repeatable: true, reminder: 'needs a cantrip' });
	const find = makeLookup([
		...entries,
		cantrip('blast', 'Eldritch Blast', 'attack', '120 feet'), cantrip('spray', 'Poison Spray', 'con', '30 feet'), cantrip('clap', 'Thunderclap', 'con', '5 feet'),
		invocation('option-agonizing-blast', 'Agonizing Blast'), invocation('option-repelling-blast', 'Repelling Blast'), invocation('option-eldritch-spear', 'Eldritch Spear'), invocation('own', 'Lessons')
	]);
	const asks = (spells: SpellPick[], ...names: string[]) =>
		checkBuild(paladin({ classes: [{ classId: 'warlock', level: 5 }], options: names.map((name) => ({ classId: 'warlock', group: 'invocation', name })), spells }), find).some((i) => i.code === 'option-confirm');
	const [blast, spray, clap] = ['blast', 'spray', 'clap'].map((id) => picks('warlock', id));

	assert.equal(asks(blast, 'Agonizing Blast (Eldritch Blast)', 'Repelling Blast', 'Eldritch Spear'), false);
	assert.equal(asks([], 'Agonizing Blast'), true);
	assert.equal(asks(picks('warlock', 'c1'), 'Agonizing Blast'), true); // no damage
	assert.equal(asks(picks('sorcerer', 'blast'), 'Agonizing Blast'), true); // not a warlock's
	assert.equal(asks(spray, 'Repelling Blast'), true); // a saving throw
	assert.equal(asks(clap, 'Eldritch Spear'), true); // too close
	assert.equal(asks(blast, 'Agonizing Blast (Poison Spray)'), true); // names one they don't have
	assert.equal(asks(blast, 'Agonizing Blast', 'Agonizing Blast'), true);
	assert.equal(asks([...blast, ...spray], 'Agonizing Blast', 'Agonizing Blast (Poison Spray)'), false);
	assert.equal(asks([...blast, ...spray], 'Agonizing Blast (Poison Spray)', 'Agonizing Blast (Poison Spray)'), true);
	assert.equal(asks(blast, 'Lessons'), true);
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

test('an issue about one pick says which one', () => {
	const twice = wizard4([at4('ability-score-improvement', { int: 2 }), at4('ability-score-improvement')], { spells: wizard().spells.map((p, i) => (i === 4 ? { ...p, spellId: 'fireball' } : p)) });
	const found = check(twice).filter((i) => ['feat-asi', 'spell-level'].includes(i.code));
	assert.deepEqual(found.map((i) => [i.code, i.pick]), [['feat-asi', 'feats.2'], ['spell-level', 'spells.4']]);
	const options = check(paladin({ options: ['Longsword', 'Laser Sword'].map((name) => ({ classId: 'paladin', group: 'weapon-mastery', name })) }));
	assert.deepEqual(options.map((i) => i.pick), ['options.1']);
	const fey = check(wizard4([at4('fey-touched', { int: 1 })], { spells: [...wizard().spells, { spellId: 'bolt', grantedBy: 'fey-touched' }] })).filter((i) => i.code === 'feat-spells');
	assert.deepEqual(fey.map((i) => i.pick), [`spells.${wizard().spells.length}`]);
});

test('an Eldritch Knight takes spells from the wizard list', () => {
	const knight = (...ids: string[]) => codes(check(paladin({ classes: [{ classId: 'fighter', level: 3, subclassId: 'eldritch-knight' }], spells: picks('fighter', ...ids) }))).filter((c) => c.startsWith('spell'));
	assert.deepEqual(knight('c1', 'w1'), []);
	assert.deepEqual(knight('p1'), ['spell-list']);
	assert.deepEqual(knight('w2a'), ['spell-level']);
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

// ---- What the DM is told, and what an allowance covers

const messages = (b: Build, code: string) => check(b).filter((i) => i.code === code).map((i) => i.message);

test('a feat without a place still shows what else is wrong with it', () => {
	const at3 = (featId: string, asi?: Partial<Scores>) => wizard({ feats: [...wizard().feats, { featId, from: 'level', classId: 'wizard', classLevel: 3, asi }] });
	assert.deepEqual(codes(problems(check(at3('grappler', { dex: 1 })))), ['choice-level', 'feat-prereq']); // character level 4
	assert.deepEqual(codes(problems(check(at3('resilient', { cha: 2, str: 2 })))), ['choice-level', 'half-feat']);
	const style: FeatPick = { featId: 'resilient', from: 'fighting-style', classId: 'wizard', asi: { int: 2 } };
	assert.deepEqual(codes(problems(check(wizard({ feats: [...wizard().feats, style] })))), ['feat-kind', 'fighting-style', 'half-feat']);
	const own = { ...wizard(), feats: [...wizard().feats, { ...style, featId: 'defense', asi: undefined }] };
	assert.deepEqual(codes(problems(check(own))), ['fighting-style'], 'one problem, not one for the place and one for the feat');
});

test('a Fighting Style feat as a level feat needs the Fighting Style feature', () => {
	assert.deepEqual(messages(wizard4([at4('defense')]), 'feat-prereq'), ['Defense: needs the Fighting Style feature']);
	const fighter: FeatPick = { ...at4('defense'), classId: 'fighter' };
	const styled = (level: number, more: Build['classes'] = []) => paladin({ classes: [{ classId: 'fighter', level }, ...more], feats: [{ featId: 'alert', from: 'background' }, fighter] });
	assert.deepEqual(messages(styled(4), 'feat-prereq'), []);
	const rogue = (classId: string, level: number) => paladin({ classes: [{ classId: 'rogue', level: 4 }, { classId, level }], feats: [{ ...fighter, classId: 'rogue' }] });
	assert.equal(messages(rogue('ranger', 1), 'feat-prereq').length, 1); // a ranger gets it at level 2
	assert.equal(messages(rogue('ranger', 2), 'feat-prereq').length, 0);
});

test('a problem that grows or changes reads differently, so what the DM allowed ends', () => {
	const point = (str: number, over: Partial<Build> = {}) => wizard({ baseScores: s(str, 14, 14, 15, 12, 8), ...over });
	const own = wizard().spells.filter((p) => p.classId);
	const initiated = (...ids: string[]) => wizard({ spells: [...own, ...initiate('wizard', ...ids)] });
	const place = (featId: string) => wizard({ feats: [...wizard().feats, { featId, from: 'level', classId: 'wizard', classLevel: 3 }] });
	const style = (featId: string) => wizard({ feats: [...wizard().feats, { featId, from: 'fighting-style', classId: 'wizard' }] });
	const human = (...ids: string[]) => wizard({ speciesId: 'human', feats: [...wizard().feats, ...ids.map((featId): FeatPick => ({ featId, from: 'species' }))] });
	const included = (...v: Parameters<typeof s>) => wizard({ baseScores: s(...v), backgroundBonuses: {}, bonusesIncluded: true });
	const twoClasses = (int: number) => wizard({ abilityMethod: 'manual', baseScores: s(8, 14, 14, int, 12, 8), backgroundBonuses: { con: 2, wis: 1 }, classes: [...wizard().classes, { classId: 'fighter', level: 1 }] });
	const blade = (level: number) => paladin({ classes: [{ classId: 'warlock', level }], options: [{ classId: 'warlock', group: 'invocation', name: 'Thirsting Blade' }] });
	const named = (group: string, ...names: string[]) => paladin({ options: names.map((name) => ({ classId: 'paladin', group, name })) });
	const cases: [string, RegExp, Build, Build][] = [
		['point-buy-range', /^Strength must be 8 to 15 before bonuses, not 16\.$/, point(16), point(18)],
		['rolled-range', /^Strength must be 3 to 18 before bonuses, not 19\.$/, point(19, { abilityMethod: 'rolled' }), point(20, { abilityMethod: 'rolled' })],
		['standard-array', /once each, not 15, 14, 14, 12, 8 and 8\.$/, point(8, { abilityMethod: 'standard-array' }), point(18, { abilityMethod: 'standard-array' })],
		['point-buy-range', /8, 16, 14, 15, 12 and 8/, included(8, 16, 14, 15, 12, 8), included(8, 18, 14, 15, 12, 8)],
		['background-bonuses', /not \+2 Intelligence and \+2 Wisdom\.$/, wizard({ backgroundBonuses: { int: 2, wis: 2 } }), wizard({ backgroundBonuses: { con: 2, int: 2, wis: 2 } })],
		['asi-shape', /not \+1 Dexterity, \+1 Constitution and \+1 Intelligence\.$/, wizard4([at4('ability-score-improvement', { dex: 1, con: 1, int: 1 })]), wizard4([at4('ability-score-improvement', { dex: 2, con: 2, int: 2 })])],
		['half-feat', /not \+2 Dexterity\.$/, wizard4([at4('grappler', { dex: 2 })]), wizard4([at4('grappler', { str: 2, dex: 2 })])],
		['half-feat', /not \+1 Intelligence\.$/, wizard4([at4('keen-mind', { int: 1 })]), wizard4([at4('keen-mind', { int: 2 })])],
		['half-feat', /not \+1 Intelligence\.$/, wizard4([at4('alert', { int: 1 })]), wizard4([at4('alert', { int: 2 })])],
		['choice-level', /no place for Alert\.$/, place('alert'), place('resilient')],
		['fighting-style', /to spend on Defense\.$/, style('defense'), style('alert')],
		['feat-count', /not 2: Alert and Skilled\.$/, human('alert', 'skilled'), human('alert', 'resilient')],
		['feat-count', /^Orc gives no feat, not 1: Alert\.$/, wizard({ feats: [...wizard().feats, { featId: 'alert', from: 'species' }] }), wizard({ feats: [...wizard().feats, { featId: 'skilled', from: 'species' }] })],
		['feat-count', /not 2: Magic Initiate \(Wizard\) and Alert\.$/, wizard({ feats: [...wizard().feats, { featId: 'alert', from: 'background' }] }), wizard({ feats: [...wizard().feats, { featId: 'skilled', from: 'background' }] })],
		['background-feat', /not Alert\.$/, wizard({ feats: [{ featId: 'alert', from: 'background' }] }), wizard({ feats: [{ featId: 'skilled', from: 'background' }] })],
		['asi-duplicate', /not 2: Resilient and Alert\.$/, wizard4([at4('resilient'), at4('alert')]), wizard4([at4('resilient'), at4('skilled')])],
		['feat-spells', /not 3 cantrips and 1 level 1 spell\.$/, initiated('c4', 'c5', 'c6', 'w12'), initiated('c1', 'c4', 'c5', 'c6', 'w12')],
		['feat-prereq', /needs Strength 13 or Dexterity 13, not 8 and 12$/, wizard4([at4('grappler')], { baseScores: s(8, 12, 14, 15, 12, 8) }), wizard4([at4('grappler')], { baseScores: s(8, 8, 14, 15, 12, 8) })],
		['feat-prereq', /needs character level 19, not 4$/, wizard4([at4('boon')]), wizard({ feats: [...wizard().feats, { ...at4('boon'), classLevel: 3 }] })],
		['multiclass-prereq', /needs Intelligence 13, not 12\.$/, twoClasses(12), twoClasses(8)],
		['subclass-early', /Evoker/, wizard({ classes: [{ classId: 'wizard', level: 2, subclassId: 'evoker' }] }), wizard({ classes: [{ classId: 'wizard', level: 2, subclassId: 'fiend' }] })],
		['not-a-caster', /cast spells, such as w1\.$/, paladin({ classes: [{ classId: 'fighter', level: 3 }], spells: picks('fighter', 'w1') }), paladin({ classes: [{ classId: 'fighter', level: 3 }], spells: picks('fighter', 'fireball') })],
		['option-level', /needs Warlock level 5, not 4\.$/, blade(4), blade(2)],
		['option-repeat', /picked 2 times\.$/, named('weapon-mastery', 'Javelin', 'Javelin'), named('weapon-mastery', 'Javelin', 'Javelin', 'Javelin')],
		['feat-mastery', /not Longsword\.$/, wizard4([at4('grappler', { dex: 1 }, { mastery: 'Longsword' })]), wizard4([at4('grappler', { dex: 1 }, { mastery: 'Rapier' })])],
		['feat-skill', /not Stealth\.$/, wizard4([at4('grappler', { dex: 1 }, { skill: 'stealth' })]), wizard4([at4('grappler', { dex: 1 }, { skill: 'arcana' })])],
		['duplicate-class', /Wizard is listed 2 times/, wizard({ classes: [...wizard().classes, ...wizard().classes] }), wizard({ classes: [...wizard().classes, ...wizard().classes, ...wizard().classes] })]
	];
	for (const [code, reads, small, big] of cases) {
		const [was, is] = [messages(small, code), messages(big, code)];
		assert.match(was[0] ?? 'nothing', reads, code);
		assert.ok(is.length && !is.includes(was[0]), `${code}: ${is}`);
	}
	const off = (...ids: string[]) => checkBuild(wizard({ classes: ids.map((classId) => ({ classId, level: 1 })) }), lookup, { multiclassing: false }).find((i) => i.code === 'multiclass-off')!.message;
	assert.notEqual(off('wizard', 'fighter'), off('wizard', 'fighter', 'rogue'));
});

test('one allowance covers one problem, also when two read the same', () => {
	const wrong = { ...at4('ability-score-improvement', { int: 1, wis: 1, con: 1 }) };
	const b = wizard({ abilityMethod: 'manual', baseScores: s(8, 10, 10, 10, 10, 8), classes: [{ classId: 'wizard', level: 8, subclassId: 'evoker' }], feats: [...wizard().feats, wrong, { ...wrong, classLevel: 8 }] });
	const [first, second] = check(b).filter((i) => i.code === 'asi-shape');
	assert.equal(first.message, second.message);
	const ok = (...reasons: string[]) => check({ ...b, allowed: reasons.map((reason) => ({ code: 'asi-shape', message: first.message, reason })) }).filter((i) => i.code === 'asi-shape').map((i) => i.allowed);
	assert.deepEqual(ok('Once'), ['Once', undefined]);
	assert.deepEqual(ok('Once', 'Twice'), ['Once', 'Twice']);
});

test('a spell from a feat or a species the character does not have is a problem', () => {
	const from = (grantedBy: string, over: Partial<Build> = {}) => messages(wizard({ ...over, spells: [...wizard().spells, { spellId: 'charm', grantedBy, prepared: true }] }), 'spell-source');
	assert.deepEqual(from('fey-touched'), ["charm comes from Fey Touched, which this character doesn't have."]);
	assert.deepEqual(from('high-elf'), ["charm comes from High Elf, which this character doesn't have."]);
	assert.deepEqual(from('magic-initiate:cleric'), ["charm comes from Magic Initiate (Cleric), which this character doesn't have."]);
	assert.deepEqual(from('magic-initiate'), ['charm comes from Magic Initiate, but not from one of its spell lists.']);
	assert.ok(from('magic-initiate', { feats: [{ featId: 'magic-initiate', from: 'background' }] }).some((m) => m.startsWith('charm')));
	assert.deepEqual(from('high-elf', { speciesId: 'elf', lineageId: 'high-elf' }), []);
	for (const name of ['Pact of the Tome', 'A boon']) assert.deepEqual(from(name), [], name); // the app doesn't know what gives these
});

// ---- Scores past 20, and what comes first

const boonAt = (classId: string, classLevel: number, asi: Partial<Scores>): FeatPick => ({ featId: 'boon', from: 'level', classId, classLevel, asi });
const asiAt = (classId: string, classLevel: number, asi: Partial<Scores>): FeatPick => ({ featId: 'ability-score-improvement', from: 'level', classId, classLevel, asi });

test('an epic boon lifts the limit for its own +1 only', () => {
	const caps = (int: number, ...feats: FeatPick[]) => messages(wizard({ abilityMethod: 'manual', baseScores: s(8, 14, 14, int, 12, 8), classes: [{ classId: 'wizard', level: 19, subclassId: 'evoker' }], feats: [...wizard().feats, ...feats] }), 'score-cap');
	const boon = boonAt('wizard', 19, { int: 1 });
	assert.deepEqual(caps(18, boon), []); // 20, and the boon makes it 21
	assert.deepEqual(caps(16, asiAt('wizard', 4, { int: 2 }), boon), []);
	assert.deepEqual(caps(18, asiAt('wizard', 4, { int: 2 }), boon), ['Intelligence is 22 without its epic boon; other increases cannot raise it above 20.']);
	assert.deepEqual(caps(18, asiAt('wizard', 4, { int: 2 })), ['Intelligence is 22; increases cannot raise it above 20.']);
	assert.deepEqual(caps(18, boon, boonAt('wizard', 16, { int: 1 })), []);
	assert.equal(caps(30, boon)[0], 'Intelligence is 32 without its epic boon; other increases cannot raise it above 20.');
});

test('a feat is taken before the later raises and levels of its own class', () => {
	const needs = (classes: Build['classes'], feats: FeatPick[], scores = s(11, 11, 14, 15, 12, 8)) => messages(wizard({ abilityMethod: 'manual', baseScores: scores, classes, feats }), 'feat-prereq');
	const grappler = { ...at4('grappler', { str: 1 }) };
	const wizard8: Build['classes'] = [{ classId: 'wizard', level: 8, subclassId: 'evoker' }];
	assert.deepEqual(needs(wizard8, [grappler, asiAt('wizard', 8, { str: 2 })]), ['Grappler: needs Strength 13 or Dexterity 13, not 11 and 11']);
	assert.deepEqual(needs(wizard8, [asiAt('wizard', 4, { str: 2 }), { ...grappler, classLevel: 8 }]), []);
	const both: Build['classes'] = [{ classId: 'wizard', level: 4, subclassId: 'evoker' }, { classId: 'fighter', level: 8 }];
	assert.deepEqual(needs(both, [grappler, asiAt('fighter', 8, { str: 2 })]), []); // nobody knows which came first
	const wizard19: Build['classes'] = [{ classId: 'wizard', level: 19, subclassId: 'evoker' }];
	assert.deepEqual(needs(wizard19, [boonAt('wizard', 16, { int: 1 })]), ['Boon of Fate: needs character level 19, not 16']);
	assert.deepEqual(needs(wizard19, [boonAt('wizard', 19, { int: 1 })]), []);
	assert.deepEqual(needs([{ classId: 'rogue', level: 8 }, { classId: 'fighter', level: 12 }], [boonAt('fighter', 12, { int: 1 })]), []); // the last fighter level can be level 20
	const barbarian: Build['classes'] = [{ classId: 'barbarian', level: 20 }];
	assert.equal(needs(barbarian, [{ ...grappler, classId: 'barbarian' }]).length, 1); // Primal Champion comes at level 20
});

// ---- What a class gives at higher levels

const champion: Entry = { id: 'champion', type: 'subclass', name: 'Champion', classes: ['fighter'] };
const archery: Entry = { id: 'archery', type: 'feat', name: 'Archery', featKind: 'fighting-style' };
const withChampion = makeLookup([...entries, champion, archery]);

test('a barbarian picks one more skill at level 3', () => {
	const barbarian = (level: number, ...skills: string[]) => codes(check(paladin({ classes: [{ classId: 'barbarian', level }], options: [], spells: [], skills })).filter((i) => i.code.startsWith('skill')));
	assert.deepEqual(barbarian(2, 'athletics', 'nature'), []);
	assert.deepEqual(barbarian(2, 'athletics', 'nature', 'survival'), ['skill-source']);
	assert.deepEqual(barbarian(3, 'athletics', 'nature'), ['skill-missing']);
	assert.deepEqual(barbarian(3, 'athletics', 'nature', 'survival'), []);
	assert.deepEqual(barbarian(3, 'athletics', 'nature', 'arcana'), ['skill-missing', 'skill-source']);
});

test('a Champion gets a second Fighting Style at level 7', () => {
	const styles = (level: number, subclassId: string, ...ids: string[]) => {
		const feats = ids.map((featId): FeatPick => ({ featId, from: 'fighting-style', classId: 'fighter' }));
		return checkBuild(paladin({ classes: [{ classId: 'fighter', level, subclassId }], feats }), withChampion).filter((i) => i.code === 'fighting-style').map((i) => i.message);
	};
	assert.deepEqual(styles(7, 'champion', 'defense', 'archery'), []);
	assert.deepEqual(styles(7, 'champion', 'defense'), ['Choose 1 Fighting Style feat for Fighter.']);
	assert.deepEqual(styles(7, 'champion'), ['Choose 2 Fighting Style feats for Fighter.']);
	assert.deepEqual(styles(7, 'eldritch-knight', 'defense'), []);
	for (const [level, subclassId] of [[6, 'champion'], [7, 'eldritch-knight']] as const) assert.match(styles(level, subclassId, 'defense', 'archery').join(), /no Fighting Style to spend on Archery/);
});

test('spells that a warlock and a bard always have at higher levels', () => {
	const given = (classId: string, level: number) => grantedSpells(paladin({ classes: [{ classId, level }] }), lookup).map((g) => g.spellId);
	assert.deepEqual([given('warlock', 8), given('warlock', 9)], [[], ['contact-other-plane']]);
	assert.deepEqual([given('bard', 19), given('bard', 20)], [[], ['power-word-heal', 'power-word-kill']]);
});

test('level 20 raises scores past 20, to at most 25', () => {
	const sheet = (classId: string, level: number, scores: Scores, feats: FeatPick[] = []) => {
		const b = paladin({ backgroundBonuses: {}, baseScores: scores, classes: [{ classId, level }], feats, spells: [], options: [] });
		return { ...computeSheet(b, lookup), capped: messages(b, 'score-cap') };
	};
	const [at19, at20] = [19, 20].map((level) => sheet('barbarian', level, s(20, 14, 16, 8, 10, 8)));
	assert.deepEqual([at19.scores.str, at19.scores.con, at20.scores.str, at20.scores.con, at20.scores.dex], [20, 16, 24, 20, 14]);
	assert.equal(at20.hp, at19.hp + 7 + 5 + 19 * 2); // a level with Constitution +5, and +2 more on the 19 before it
	assert.deepEqual(at20.capped, []);
	const boon = sheet('barbarian', 20, s(20, 14, 16, 8, 10, 8), [boonAt('barbarian', 19, { str: 1 }), boonAt('barbarian', 16, { str: 1 })]);
	assert.deepEqual([boon.scores.str, boon.capped], [25, []]);
	const monk = sheet('monk', 20, s(8, 18, 14, 8, 17, 8));
	assert.deepEqual([monk.scores.dex, monk.scores.wis, monk.scores.str], [22, 21, 8]);
	assert.equal(sheet('barbarian', 20, s(22, 14, 16, 8, 10, 8)).capped[0], 'Strength is 22; increases cannot raise it above 20.');
});

test('saving throws that come with a level, in any class of the character', () => {
	const saves = (...classes: [string, number][]) => {
		const sheet = computeSheet(paladin({ classes: classes.map(([classId, level]) => ({ classId, level })) }), lookup);
		return Object.entries(sheet.saves).filter(([, v]) => v.proficient).map(([a]) => a).join();
	};
	assert.deepEqual([saves(['monk', 13]), saves(['monk', 14])], ['str,dex', 'str,dex,con,int,wis,cha']);
	assert.deepEqual([saves(['rogue', 14]), saves(['rogue', 15])], ['dex,int', 'dex,int,wis,cha']);
	assert.equal(saves(['fighter', 1], ['rogue', 15]), 'str,con,wis,cha');
});

test('a pick that nothing can fill is not an open choice', () => {
	const open = (skills: string[], over: Partial<Build> = {}) => check(wizard({ backgroundId: 'criminal', feats: [{ featId: 'alert', from: 'background' }], skills, expertise: [], ...over })).filter((i) => i.code === 'expertise-missing').map((i) => i.message);
	assert.deepEqual(open(['insight']), []); // Scholar has its own list, and Insight isn't on it
	assert.deepEqual(open(['insight', 'nature']), ['Choose 1 more expertise skill for Wizard: Nature.']);
	assert.deepEqual(open(['insight', 'nature', 'medicine']), ['Choose 1 more expertise skill for Wizard: Medicine or Nature.']);
	assert.deepEqual(open(['insight', 'nature'], { expertise: ['nature'] }), []);
	const every: Entry = { id: 'every', type: 'lineage', name: 'Every Skill', parent: 'orc', effects: { skillProficiencies: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'nature', 'religion'] } };
	assert.deepEqual(skillPicks(wizard({ lineageId: 'every', skills: [] }), makeLookup([...entries, every])).open, []);
});
