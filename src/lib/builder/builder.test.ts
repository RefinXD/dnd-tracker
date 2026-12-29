// Run with: npm run test:builder
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBuild, computeSheet } from '../rules/index.ts';
import { entries, general, initiate, invocation, paladin, picks, s, spell, wizard } from '../rules/fixtures.ts';
import type { Build, Entry, FeatPick, OptionPick, Scores } from '../rules/types.ts';
import { buildChanges } from './changes.ts';
import { choicesFor, type Field } from './choices.ts';
import { makeContent } from './options.ts';

const armor = (id: string, name: string, base: number, dexCap: number | null): Entry => ({ id, type: 'equipment', name, armor: { base, dexCap } });
const content = makeContent([
	...entries,
	{ id: 'moon', type: 'subclass', name: 'Circle of the Moon', classes: ['druid'], spells: [{ level: 3, spellId: 'w7' }] },
	{ id: 'champion', type: 'subclass', name: 'Champion', classes: ['fighter'] },
	general('war-caster', 'War Caster', { raises: ['int', 'wis', 'cha'], prereq: { minLevel: 4, spellcasting: true } }),
	{ id: 'archery', type: 'feat', name: 'Archery', featKind: 'fighting-style' },
	invocation('option-devils-sight', "Devil's Sight", { level: 2 }),
	{ ...spell('moonlight', 2, 'druid'), traits: ['damage'], damageTypes: ['Radiant'] },
	armor('breastplate', 'Breastplate', 14, 2),
	armor('scale-mail', 'Scale Mail', 14, 2),
	armor('chain-mail', 'Chain Mail', 16, 0),
	armor('leather', 'Leather Armor', 11, null)
]);
const { lookup } = content;

/** A complete, legal level 3 druid. */
const druid3 = wizard({
	name: 'Test Druid',
	backgroundId: 'old-soldier',
	baseScores: s(8, 14, 14, 8, 15, 12), // 27 points
	backgroundBonuses: { wis: 2, con: 1 },
	classes: [{ classId: 'druid', level: 3, subclassId: 'moon' }],
	feats: [{ featId: 'alert', from: 'background' }],
	skills: ['nature', 'perception'],
	expertise: [],
	options: [{ classId: 'druid', group: 'primal-order', name: 'Warden' }],
	spells: picks('druid', 'c1', 'c2', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6')
});
const druid4: Build = { ...druid3, classes: [{ classId: 'druid', level: 4, subclassId: 'moon' }] };
const feat4 = (featId: string, more: Partial<FeatPick> = {}, classId = 'druid'): FeatPick => ({ featId, from: 'level', classId, classLevel: 4, ...more });
const withFeat = (f: FeatPick, over: Partial<Build> = {}): Build => ({ ...druid4, feats: [...druid4.feats, f], ...over });
/** The same druid, when nobody knows which scores got the background's bonuses. */
const unsplitDruid: Build = { ...druid3, baseScores: s(8, 14, 15, 8, 17, 12), backgroundBonuses: {}, bonusesIncluded: true };

const mastery = (classId: string, ...names: string[]): OptionPick[] => names.map((name) => ({ classId, group: 'weapon-mastery', name }));
const invocations = (...names: string[]): OptionPick[] => names.map((name) => ({ classId: 'warlock', group: 'invocation', name }));
const fighter4 = paladin({
	name: 'Test Fighter',
	classes: [{ classId: 'fighter', level: 4, subclassId: 'champion' }],
	feats: [{ featId: 'alert', from: 'background' }, { featId: 'defense', from: 'fighting-style', classId: 'fighter' }, feat4('ability-score-improvement', { asi: { str: 2 } }, 'fighter')],
	options: mastery('fighter', 'Longsword', 'Javelin', 'Longbow', 'Rapier'),
	spells: []
});
/** Something wrong with nearly every choice. */
const brokenFighter: Build = {
	...fighter4,
	speciesId: 'human',
	lineageId: 'high-elf',
	abilityMethod: 'point-buy',
	baseScores: s(18, 8, 14, 8, 10, 15),
	backgroundBonuses: { str: 2, wis: 1 },
	classes: [{ classId: 'fighter', level: 6, subclassId: 'moon' }, { classId: 'rogue', level: 2, subclassId: 'evoker' }],
	feats: [
		{ featId: 'defense', from: 'background' },
		{ featId: 'magic-initiate', from: 'species', spellList: 'cleric' },
		{ featId: 'magic-initiate', from: 'species', spellList: 'cleric' },
		{ featId: 'magic-initiate', from: 'species' },
		feat4('grappler', { asi: { str: 2 }, skill: 'arcana', mastery: 'Longsword' }, 'fighter'),
		feat4('keen-mind', { asi: { int: 1 }, skill: 'stealth' }, 'fighter'),
		{ ...feat4('weapon-master', { asi: { str: 1 }, mastery: 'Laser Sword' }, 'fighter'), classLevel: 6 },
		{ ...feat4('no-such-feat', {}, 'fighter'), classLevel: 5 },
		feat4('fey-touched', { asi: { cha: 1 } }, 'rogue'),
		{ featId: 'alert', from: 'fighting-style', classId: 'fighter' },
		{ featId: 'defense', from: 'fighting-style', classId: 'rogue' }
	],
	skills: ['athletics', 'arcana', 'juggling'],
	expertise: ['stealth', 'religion', 'athletics'],
	options: [...mastery('fighter', 'Longsword', 'Longsword', 'Laser Sword'), ...mastery('rogue', 'Longbow'), ...invocations('Thirsting Blade')],
	spells: [
		...picks('fighter', 'w1', 'w1', 'c1'),
		...picks('bard', 'charm'),
		...picks('rogue', 'nope'),
		...initiate('cleric', 'c1', 'rite1', 'rite2'),
		{ spellId: 'bolt', grantedBy: 'fey-touched' },
		{ spellId: 'nothing', grantedBy: 'A boon' }
	]
};
const warlock5 = wizard({
	name: 'Test Warlock',
	backgroundId: 'criminal',
	baseScores: s(8, 14, 14, 8, 12, 15),
	backgroundBonuses: { dex: 1, con: 2 },
	classes: [{ classId: 'warlock', level: 5, subclassId: 'fiend' }],
	feats: [{ featId: 'alert', from: 'background' }, feat4('elemental-adept', { asi: { cha: 1 } }, 'warlock')],
	skills: ['arcana', 'deception'],
	expertise: [],
	options: invocations('Thirsting Blade', 'Agonizing Blast', 'Agonizing Blast', 'Eyes of Nobody'),
	spells: [...picks('warlock', 'c1', 'c2', 'c3', 'w1', 'w2', 'w3', 'fireball'), { spellId: 'c4', grantedBy: 'Pact of the Tome', prepared: true }]
});
const wizard4 = wizard({ classes: [{ classId: 'wizard', level: 4, subclassId: 'evoker' }] });
const knight: Build = { ...fighter4, classes: [{ classId: 'fighter', level: 4, subclassId: 'eldritch-knight' }], spells: picks('fighter', 'c1', 'w1') };
const all = { druid3, druid4, unsplitDruid, fighter4, brokenFighter, warlock5, wizard4, knight, paladin3: paladin() };

type Kind = Field['kind'];
const fieldsOf = (b: Build, base = b) => choicesFor(base, b, content).sections.flatMap((x) => x.fields);
function field<K extends Kind>(b: Build, name: string, kind: K): Extract<Field, { kind: K }> {
	const f = fieldsOf(b).find((x) => x.name === name);
	assert.ok(f, `no field ${name}`);
	assert.equal(f.kind, kind);
	return f as Extract<Field, { kind: K }>;
}
const names = (b: Build) => fieldsOf(b).map((f) => f.name);
const ids = (f: Extract<Field, { options: unknown }>) => f.options.map((o) => o.id);
const optionOf = (f: Extract<Field, { options: unknown }>, id: string) => f.options.find((o) => o.id === id);

// ---- Before and after

const choices = (before: Build, after: Build) => buildChanges(before, after, lookup).choices;
const change = (before: Build, after: Build, label: string) => choices(before, after).filter((c) => c.label === label).map((c) => [c.before, c.after]);

test('a level with a feat shows as the class, the feat with its raise, and the new spells', () => {
	const after = withFeat(feat4('war-caster', { asi: { wis: 1 } }), { spells: [...druid4.spells, ...picks('druid', 'c3', 'w8')] });
	assert.deepEqual(choices(druid3, after), [
		{ label: 'Classes', before: 'Druid 3', after: 'Druid 4' },
		{ label: 'Druid 4 feat', before: '', after: 'War Caster (+1 Wisdom)' },
		{ label: 'Druid cantrips', before: '', after: 'c3' },
		{ label: 'Druid prepared spells', before: '', after: 'w8' }
	]);
});

test('every other choice shows, before and after', () => {
	const styled = (featId: string): Build => ({ ...fighter4, feats: fighter4.feats.map((f) => (f.from === 'fighting-style' ? { ...f, featId } : f)) });
	const rolled = (roll?: number): Build => ({ ...druid4, hpMethod: 'rolled', classes: [{ ...druid4.classes[0], hpRolls: [8, 5, 5, ...(roll ? [roll] : [])] }] });
	const cases: [string, Build, Build, string, string][] = [
		['Species', druid3, { ...druid3, speciesId: 'human' }, 'Orc', 'Human'],
		['Lineage', { ...druid3, speciesId: 'elf' }, { ...druid3, speciesId: 'elf', lineageId: 'high-elf' }, '', 'High Elf'],
		['Background', druid3, { ...druid3, backgroundId: 'criminal' }, 'Old Soldier', 'Criminal'],
		['Fighter Fighting Style', styled('defense'), styled('archery'), 'Defense', 'Archery'],
		['Expertise', wizard(), wizard({ expertise: ['history'] }), 'Arcana', 'History'],
		['Fighter weapon masteries', fighter4, { ...fighter4, options: mastery('fighter', 'Longsword', 'Javelin', 'Longbow') }, 'Rapier', ''],
		['Warlock Eldritch Invocations', warlock5, { ...warlock5, options: [...warlock5.options, ...invocations('Agonizing Blast')] }, '', 'Agonizing Blast'],
		['Druid 4 feat', druid4, withFeat(feat4('keen-mind', { skill: 'nature' })), '', 'Keen Mind (Nature)'],
		['Druid 4 feat', druid4, withFeat(feat4('weapon-master', { asi: { str: 1 }, mastery: 'Rapier' })), '', 'Weapon Master (+1 Strength, Rapier)'],
		['Druid 4 feat', withFeat(feat4('elemental-adept', { detail: 'Fire' })), withFeat(feat4('elemental-adept', { detail: 'Cold' })), 'Elemental Adept (Damage type: Fire)', 'Elemental Adept (Damage type: Cold)'],
		['Spells from Fey Touched', druid4, withFeat(feat4('fey-touched'), { spells: [...druid4.spells, { spellId: 'charm', grantedBy: 'fey-touched' }] }), '', 'charm'],
		['Armor', { ...druid3, armor: { base: 14, dexCap: 2 } }, { ...druid3, armor: { base: 16, dexCap: 0 } }, '14 + Dexterity (at most 2)', '16'],
		['Shield', druid3, { ...druid3, shield: true }, '', 'Yes'],
		['Hit point method', druid3, { ...druid3, hpMethod: 'rolled' }, 'Average', 'Rolled'],
		['Hit point rolls', rolled(), rolled(6), '', 'Druid 4: 6'],
		['Score method', druid3, { ...druid3, abilityMethod: 'rolled' }, 'Point buy', 'Rolled']
	];
	for (const [label, before, after, was, is] of cases) assert.deepEqual(change(before, after, label), [[was, is]], label);
});

test('equal builds have no changes', () => {
	for (const [name, b] of Object.entries(all)) assert.deepEqual(buildChanges(b, structuredClone(b), lookup), { choices: [], numbers: [] }, name);
});

// ---- Choices

test('level 4 marks only what is new', () => {
	const { sections } = choicesFor(druid3, druid4, content);
	assert.deepEqual(sections.filter((x) => x.fresh).map((x) => x.id), ['classes', 'feats', 'spells']);
	assert.deepEqual(sections.flatMap((x) => x.fields).filter((f) => f.fresh).map((f) => f.name), ['level.druid', 'feat.druid.4', 'cantrips.druid', 'prepared.druid']);
	assert.deepEqual(sections.filter((x) => x.open).map((x) => [x.id, x.open]), [['feats', 1], ['spells', 2]]);
});

test('without a new level nothing is marked, also after another choice', () => {
	const other = { ...druid3, spells: picks('druid', 'c1', 'c3', 'w1', 'w2', 'w3', 'w4', 'w5', 'w8'), shield: true };
	for (const b of [druid3, other]) assert.deepEqual(choicesFor(druid3, b, content).sections.filter((x) => x.fresh || x.open), []);
	const split: Build = { ...druid3 };
	assert.deepEqual(choicesFor(unsplitDruid, split, content).sections.filter((x) => x.fresh), []);
});

test('sections come in order, and only those with something to choose', () => {
	assert.deepEqual(choicesFor(druid3, druid3, content).sections.map((x) => x.id), ['classes', 'feats', 'spells', 'skills', 'options', 'origin', 'scores', 'armor']);
	assert.deepEqual(choicesFor(fighter4, fighter4, content).sections.map((x) => x.id), ['classes', 'feats', 'skills', 'options', 'origin', 'scores', 'armor']);
});

test('no field name is used twice', () => {
	for (const [name, b] of Object.entries(all)) assert.equal(new Set(names(b)).size, names(b).length, name);
});

test('no issue gets lost', () => {
	for (const [name, b] of Object.entries({ ...all, noClass: { ...druid3, classes: [] }, tooHigh: { ...druid3, classes: [{ classId: 'druid', level: 21 }] } })) {
		const { sections, other } = choicesFor(b, b, content);
		const shown = [...sections.flatMap((x) => x.fields.flatMap((f) => f.issues)), ...other].map((i) => i.message);
		assert.deepEqual(shown.sort(), checkBuild(b, lookup).map((i) => i.message).sort(), name);
	}
});

test('an issue is next to the choice it is about', () => {
	for (const [name, b] of Object.entries(all)) assert.deepEqual(choicesFor(b, b, content).other, [], name);
	const at = (b: Build, code: string) => fieldsOf(b).filter((f) => f.issues.some((i) => i.code === code)).map((f) => f.name);
	const cases: [Build, string, string[]][] = [
		[druid4, 'asi-missing', ['feat.druid.4']],
		[druid4, 'cantrip-count', ['cantrips.druid']],
		[druid4, 'spell-count', ['prepared.druid']],
		[unsplitDruid, 'background-bonuses', ['split']],
		[brokenFighter, 'point-buy-range', ['base.str']],
		[brokenFighter, 'half-feat', ['feat.fighter.4', 'feat.fighter.4.raise']],
		[brokenFighter, 'subclass-early', ['subclass.rogue']],
		[brokenFighter, 'multiclass-prereq', ['level.rogue']],
		[brokenFighter, 'lineage-species', ['lineage']],
		[brokenFighter, 'choice-level', ['feat.fighter.5', 'feat.rogue.4']],
		[brokenFighter, 'spell-class', ['prepared.bard']],
		[brokenFighter, 'spell-repeat', ['prepared.fighter']],
		[warlock5, 'feat-detail', ['feat.warlock.4.detail']],
		[warlock5, 'option-needs', ['options.warlock.invocation']]
	];
	for (const [b, code, where] of cases) assert.deepEqual(at(b, code), where, code);
});

test('with the same feat at two levels, each choice has its own issues', () => {
	const asi = (classLevel: number, asi?: Partial<Scores>) => ({ ...feat4('ability-score-improvement', { asi }), classLevel });
	const b: Build = { ...druid3, classes: [{ classId: 'druid', level: 8, subclassId: 'moon' }], feats: [...druid3.feats, asi(4, { con: 2 }), asi(8)] };
	assert.deepEqual(field(b, 'feat.druid.4.raise', 'select').issues, []);
	assert.deepEqual(field(b, 'feat.druid.8.raise', 'select').issues.map((i) => i.code), ['feat-asi']);
});

test('a score that goes too high is next to the raise that did it', () => {
	const b = withFeat(feat4('ability-score-improvement', { asi: { wis: 2 } }), { abilityMethod: 'manual', baseScores: s(8, 14, 14, 8, 17, 12) });
	const raise = field(b, 'feat.druid.4.raise', 'select');
	assert.deepEqual(raise.issues.map((i) => i.code), ['score-cap']);
	assert.match(optionOf(raise, 'wis:2')!.blocked!, /Wisdom is 21/);
	assert.equal(optionOf(raise, 'con:1,wis:1')!.blocked, undefined); // 20 is fine
	const other = field({ ...b, feats: [...druid4.feats, feat4('ability-score-improvement')] }, 'feat.druid.4.raise', 'select');
	assert.match(optionOf(other, 'wis:2')!.blocked!, /Wisdom is 21/);
	assert.equal(other.options.at(-1)!.id, 'wis:2');
});

test('a feat the character cannot take yet is offered last, with the reason', () => {
	const f = field(druid4, 'feat.druid.4', 'select');
	assert.deepEqual(f.options.filter((o) => o.blocked), []); // Dexterity 14 is enough for Grappler
	const clumsy = field({ ...druid4, baseScores: s(8, 8, 14, 8, 15, 12) }, 'feat.druid.4', 'select');
	assert.deepEqual(clumsy.options.at(-1), { id: 'grappler', name: 'Grappler', blocked: 'needs Strength 13 or Dexterity 13' });
	const noCaster = field({ ...fighter4, feats: fighter4.feats.slice(0, 2) }, 'feat.fighter.4', 'select');
	assert.equal(optionOf(noCaster, 'war-caster')!.blocked, 'needs the ability to cast at least one spell');
});

test('a picked option that breaks a rule stays, with the reason', () => {
	const clumsy = withFeat(feat4('grappler', { asi: { dex: 1 } }), { baseScores: s(8, 8, 14, 8, 15, 12) });
	const f = field(clumsy, 'feat.druid.4', 'select');
	assert.equal(f.value, 'grappler');
	assert.equal(optionOf(f, 'grappler')!.blocked, 'needs Strength 13 or Dexterity 13');

	const lost = field({ ...druid3, spells: picks('druid', 'c1', 'c2', 'w1', 'w2', 'w3', 'w4', 'w5', 'charm') }, 'prepared.druid', 'checks');
	assert.ok(lost.picked.includes('charm'));
	assert.equal(optionOf(lost, 'charm')!.blocked, 'charm is not on the Druid spell list');

	const skills = field({ ...druid3, skills: ['nature', 'stealth'] }, 'skills', 'checks');
	assert.equal(optionOf(skills, 'stealth')!.blocked, 'no class, background or feature has a pick left that allows it');

	const gone = field({ ...druid3, speciesId: 'gone' }, 'species', 'select');
	assert.deepEqual(gone.value, 'gone');
	assert.match(optionOf(gone, 'gone')!.blocked!, /not in the content library/);

	const invocation = field(warlock5, 'options.warlock.invocation', 'checks');
	assert.equal(optionOf(invocation, 'Thirsting Blade')!.blocked, 'needs Pact of the Blade');
	assert.equal(optionOf(invocation, 'Eyes of Nobody')!.name, 'Eyes of Nobody (not in the library)');
	assert.equal(optionOf(invocation, 'Eyes of Nobody')!.blocked, undefined); // the DM checks it
});

test('a rule the DM allowed does not block the option', () => {
	const b = withFeat(feat4('grappler', { asi: { dex: 1 } }), { baseScores: s(8, 8, 14, 8, 15, 12) });
	const issue = checkBuild(b, lookup).find((i) => i.code === 'feat-prereq')!;
	const f = field({ ...b, allowed: [{ code: issue.code, message: issue.message, reason: 'Fine by me' }] }, 'feat.druid.4', 'select');
	assert.equal(optionOf(f, 'grappler')!.blocked, undefined);
	assert.equal(f.issues.find((i) => i.code === 'feat-prereq')!.allowed, 'Fine by me');
});

test('a spell the character has from somewhere else says so', () => {
	const f = field({ ...druid3, spells: [...druid3.spells, { spellId: 'c3', grantedBy: 'Pact of the Tome' }] }, 'prepared.druid', 'checks');
	assert.equal(optionOf(f, 'w7')!.name, 'w7 (you already have it)'); // from the subclass
	assert.equal(optionOf(f, 'w8')!.name, 'w8');
	const cantrips = field({ ...druid3, spells: [...druid3.spells, { spellId: 'c3', grantedBy: 'Pact of the Tome' }] }, 'cantrips.druid', 'checks');
	assert.equal(optionOf(cantrips, 'c3')!.name, 'c3 (you already have it)');
});

test('a spell that became always prepared stays picked and counted, and says so', () => {
	const b: Build = { ...druid3, spells: picks('druid', 'c1', 'c2', 'w1', 'w2', 'w3', 'w4', 'w5', 'w7') };
	const f = field(b, 'prepared.druid', 'checks');
	assert.deepEqual([f.picked.length, f.count, f.picked.includes('w7')], [6, 6, true]);
	assert.equal(optionOf(f, 'w7')!.name, 'w7 (you already have it)');
	assert.deepEqual(f.issues, []);
});

test('a skill that something else gives as well does not use up a pick', () => {
	const f = field({ ...druid3, backgroundId: 'sage', skills: ['nature', 'perception', 'arcana'] }, 'skills', 'checks');
	assert.deepEqual([f.picked.length, f.count], [3, 3]);
	assert.equal(optionOf(f, 'arcana')!.name, 'Arcana (you already have it)');
	assert.equal(optionOf(f, 'history'), undefined);
});

test('level feats: general ones, epic boons from level 19, and none twice', () => {
	const f = field(druid4, 'feat.druid.4', 'select');
	assert.ok(ids(f).includes('war-caster') && ids(f).includes('ability-score-improvement'));
	for (const id of ['boon', 'alert', 'defense']) assert.ok(!ids(f).includes(id), id);

	const at = (level: number, ...taken: FeatPick[]) => ({ ...druid3, classes: [{ classId: 'druid', level, subclassId: 'moon' }], feats: [...druid3.feats, ...taken] });
	assert.ok(ids(field(at(19), 'feat.druid.19', 'select')).includes('boon'));
	assert.ok(!ids(field(at(19), 'feat.druid.16', 'select')).includes('boon'));

	const b = at(8, feat4('war-caster', { asi: { wis: 1 } }), { ...feat4('ability-score-improvement', { asi: { con: 2 } }), classLevel: 8 });
	assert.ok(ids(field(b, 'feat.druid.4', 'select')).includes('war-caster')); // its own pick
	assert.ok(!ids(field(b, 'feat.druid.8', 'select')).includes('war-caster'));
	assert.ok(ids(field(b, 'feat.druid.4', 'select')).includes('ability-score-improvement')); // repeatable
});

test('origin feats: the one the background gives, or a free pick, with a new list for each Magic Initiate', () => {
	assert.deepEqual(ids(field(wizard(), 'feat.background', 'select')), ['magic-initiate:wizard']);
	const human: Build = { ...druid3, speciesId: 'human' };
	assert.ok(!ids(field(human, 'feat.species.0', 'select')).includes('alert'));
	const both = wizard({ speciesId: 'human' });
	assert.ok(!ids(field(both, 'feat.species.0', 'select')).includes('magic-initiate:wizard'));
	assert.ok(ids(field(both, 'feat.species.0', 'select')).includes('magic-initiate:cleric'));
	assert.ok(ids(field({ ...human, feats: [{ featId: 'skilled', from: 'background' }] }, 'feat.species.0', 'select')).includes('skilled')); // repeatable
	const taken: Build = { ...human, backgroundId: 'criminal', feats: [{ featId: 'alert', from: 'species' }] };
	assert.deepEqual(ids(field(taken, 'feat.background', 'select')), ['alert']); // the background gives it anyway
});

test('what a feat raises', () => {
	const raise = (id: string) => fieldsOf(withFeat(feat4(id))).find((f) => f.name === 'feat.druid.4.raise');
	const war = raise('war-caster');
	assert.ok(war?.kind === 'select');
	assert.deepEqual(war.options, [
		{ id: 'int:1', name: '+1 Intelligence' },
		{ id: 'wis:1', name: '+1 Wisdom' },
		{ id: 'cha:1', name: '+1 Charisma' }
	]);
	const asi = raise('ability-score-improvement');
	assert.ok(asi?.kind === 'select');
	assert.equal(asi.options.length, 6 + 15);
	assert.ok(ids(asi).includes('wis:2') && ids(asi).includes('con:1,wis:1'));
	const unknown = raise('unknown');
	assert.ok(unknown?.kind === 'select');
	assert.equal(unknown.options.length, 6);
	assert.equal(raise('keen-mind'), undefined);
	assert.equal(fieldsOf(druid3).some((f) => f.name === 'feat.background.raise'), false);
});

test("a feat's own choices are fields under it", () => {
	const own = (id: string) => names(withFeat(feat4(id))).filter((n) => n.startsWith('feat.druid.4.'));
	assert.deepEqual(own('keen-mind'), ['feat.druid.4.skill']);
	assert.deepEqual(own('fey-touched'), ['feat.druid.4.raise', 'feat.druid.4.spells']);
	assert.deepEqual(own('weapon-master'), ['feat.druid.4.raise', 'feat.druid.4.mastery']);
	assert.deepEqual(own('elemental-adept'), ['feat.druid.4.raise', 'feat.druid.4.detail']);

	const fey = field(withFeat(feat4('fey-touched')), 'feat.druid.4.spells', 'checks');
	assert.deepEqual([fey.count, ids(fey)], [1, ['charm', 'rite1', 'rite2', 'rite3']]);
	assert.equal(field(withFeat(feat4('ritual-caster')), 'feat.druid.4.spells', 'checks').count, 2); // the proficiency bonus
	assert.equal(field(withFeat(feat4('elemental-adept')), 'feat.druid.4.detail', 'text').label, 'Damage type');
	assert.ok(ids(field(withFeat(feat4('weapon-master')), 'feat.druid.4.mastery', 'select')).includes('Longbow'));
	const skill = field(withFeat(feat4('keen-mind')), 'feat.druid.4.skill', 'select');
	assert.deepEqual(skill.options.map((o) => o.name), ['Arcana', 'History', 'Nature (you get expertise)']);
});

test('Magic Initiate asks for its spells under the feat', () => {
	const f = field(wizard(), 'mi.wizard.cantrips', 'checks');
	assert.deepEqual([f.picked, f.count], [['c4', 'c5'], 2]);
	assert.equal(field(wizard(), 'mi.wizard.spell', 'select').value, 'w12');
	const open = (...spellIds: string[]) => {
		const b = wizard({ spells: [...wizard().spells.filter((p) => p.classId), ...initiate('wizard', ...spellIds)] });
		return fieldsOf(b).filter((x) => x.issues.length).map((x) => x.name);
	};
	assert.deepEqual(open('c4'), ['mi.wizard.cantrips']);
	assert.deepEqual(open('c4', 'c5'), ['mi.wizard.spell']);
});

test('scores: a split first when the bonuses are already included', () => {
	const split = field(unsplitDruid, 'split', 'select');
	assert.equal(split.value, '');
	assert.ok(!names(unsplitDruid).some((n) => n.startsWith('base.')));
	assert.ok(ids(split).includes('con:1,wis:2'));
	assert.ok(!ids(split).includes('str:2,dex:1')); // Strength 6 can't come from point buy
	assert.deepEqual(names(druid3).filter((n) => n.startsWith('base.')), ['base.str', 'base.dex', 'base.con', 'base.int', 'base.wis', 'base.cha']);
});

test('a raise counts the same before and after the split is settled', () => {
	const levelled = (b: Build): Build => ({ ...b, classes: druid4.classes, feats: [...b.feats, feat4('war-caster', { asi: { wis: 1 } })] });
	for (const b of [levelled(unsplitDruid), levelled(druid3)]) {
		assert.equal(computeSheet(b, lookup).scores.wis, 18);
		assert.deepEqual(field(b, 'feat.druid.4.raise', 'select').issues, []);
	}
});

test('manual scores are offered only to a character that has them', () => {
	assert.deepEqual(ids(field(druid3, 'method', 'select')).sort(), ['point-buy', 'rolled', 'standard-array']);
	assert.ok(ids(field(paladin(), 'method', 'select')).includes('manual'));
});

test('armor by its value, and one the library does not know stays', () => {
	const f = field({ ...druid3, armor: { base: 14, dexCap: 2 } }, 'armor', 'select');
	assert.equal(f.value, '14:2');
	assert.equal(optionOf(f, '14:2')!.name, 'Breastplate, Scale Mail: 14 + Dexterity (at most 2)');
	const other = field({ ...druid3, armor: { base: 17, dexCap: 0 } }, 'armor', 'select');
	assert.equal(optionOf(other, other.value)!.name, 'Something else: 17');
	assert.equal(field(druid3, 'armor', 'select').value, '');
	assert.equal(field(druid3, 'shield', 'tick').value, false);
});

test('a subclass caster gets the wizard list and no count', () => {
	const f = field(knight, 'prepared.fighter', 'checks');
	assert.deepEqual([f.count, f.help], [99, "The app doesn't know how many this subclass gets."]);
	assert.ok(ids(f).includes('w2') && !ids(f).includes('w2a')); // level 1 spells only
	assert.deepEqual(f.issues, []);
	assert.equal(f.options.filter((o) => o.blocked).length, 0);
	assert.equal(names(fighter4).some((n) => /^(cantrips|prepared)\./.test(n)), false);
});

test('a wizard fills the spellbook and prepares from it', () => {
	const book = field(wizard4, 'book.wizard', 'checks');
	assert.deepEqual([book.count, book.atLeast, book.picked.length], [14, true, 12]);
	const prepared = field(wizard4, 'prepared.wizard', 'checks');
	assert.deepEqual([prepared.count, prepared.picked.length, ids(prepared).length], [7, 6, 12]);
	assert.deepEqual(choicesFor(wizard(), wizard4, content).sections.flatMap((x) => x.fields).filter((f) => f.fresh).map((f) => f.name), ['level.wizard', 'feat.wizard.4', 'cantrips.wizard', 'book.wizard', 'prepared.wizard']);
});

test('spells bring their level and tags for the picker', () => {
	assert.deepEqual(optionOf(field(druid3, 'prepared.druid', 'checks'), 'moonlight'), { id: 'moonlight', name: 'moonlight', level: 2, traits: ['damage'], damageTypes: ['Radiant'] });
});

test('spells from other features can only be removed', () => {
	const f = field(warlock5, 'granted', 'checks');
	assert.deepEqual([f.picked, f.count, f.options.map((o) => o.name)], [['c4'], 1, ['c4 (from Pact of the Tome)']]);
	assert.equal(names(druid3).includes('granted'), false);
});

test('weapon masteries: only the weapons this class can master', () => {
	const f = (classId: string) => field({ ...fighter4, classes: [{ classId, level: 1 }], options: [] }, `options.${classId}.weapon-mastery`, 'checks');
	assert.deepEqual([ids(f('rogue')), f('rogue').count], [['Javelin', 'Rapier'], 2]);
	assert.ok(!ids(f('barbarian')).includes('Longbow'));
	assert.equal(field(fighter4, 'options.fighter.weapon-mastery', 'checks').count, 4);
});

test('class options: the ones that cannot be taken yet are last, and some can be taken again', () => {
	const young: Build = { ...warlock5, classes: [{ classId: 'warlock', level: 1 }], options: invocations('Agonizing Blast') };
	const f = field(young, 'options.warlock.invocation', 'checks');
	assert.deepEqual(f.options.map((o) => [o.id, o.blocked]), [
		['Agonizing Blast', undefined],
		['Pact of the Blade', undefined],
		["Devil's Sight", 'needs Warlock level 2'],
		['Thirsting Blade', 'needs Warlock level 5 and Pact of the Blade']
	]);
	assert.equal(optionOf(f, 'Agonizing Blast')!.repeatable, true);
	assert.deepEqual(ids(field(druid3, 'options.druid.primal-order', 'checks')), ['Magician', 'Warden']);
});

test('an option stored with a detail keeps it, and is not offered a second time', () => {
	const plain = (id: string) => id.replace(/ \([^()]*\)$/, '');
	const detailed = { ...content, lookup: (id: string) => content.lookup(id) ?? content.lookup(plain(id)) };
	const b: Build = { ...warlock5, options: invocations('Agonizing Blast (Eldritch Blast)', 'Pact of the Blade (Longsword)') };
	const f = choicesFor(b, b, detailed).sections.flatMap((x) => x.fields).find((x) => x.name === 'options.warlock.invocation')!;
	assert.ok('options' in f);
	const names = f.options.map((o) => o.name);
	assert.ok(names.includes('Agonizing Blast (Eldritch Blast)') && names.includes('Pact of the Blade (Longsword)'));
	assert.ok(names.includes('Agonizing Blast')); // repeatable
	assert.ok(!names.includes('Pact of the Blade'));
});

test('expertise: only skills the character is proficient in', () => {
	const f = field(wizard(), 'expertise', 'checks');
	assert.deepEqual([f.picked, f.count, ids(f)], [['arcana'], 1, ['arcana', 'history', 'investigation']]);
	assert.equal(names(druid3).includes('expertise'), false);
	const expert = field(withFeat(feat4('skill-expert')), 'expertise', 'checks');
	assert.deepEqual([expert.count, ids(expert)], [1, ['athletics', 'intimidation', 'nature', 'perception']]);
});

test('skills that do not fit the picks still open are last, with the reason', () => {
	const f = field({ ...druid3, speciesId: 'human', skills: ['nature', 'perception', 'stealth'] }, 'skills', 'checks');
	assert.deepEqual([f.count, f.options.some((o) => o.blocked)], [3, false]);
	const one = field({ ...druid3, speciesId: 'human', skills: ['nature', 'stealth'] }, 'skills', 'checks');
	assert.match(optionOf(one, 'deception')!.blocked!, /picks that are left/);
	assert.equal(optionOf(one, 'medicine')!.blocked, undefined);
});

test('rolled hit points ask for the roll of each new level', () => {
	const rolled = (level: number): Build => ({ ...druid3, hpMethod: 'rolled', classes: [{ classId: 'druid', level, subclassId: 'moon', hpRolls: [8, 5, 6] }] });
	const { sections } = choicesFor(rolled(3), rolled(4), content);
	const rolls = sections[0].fields.filter((f) => f.name.startsWith('hp.'));
	assert.deepEqual(rolls.map((f) => [f.name, f.kind === 'number' && f.value, f.fresh]), [['hp.druid.2', 5, false], ['hp.druid.3', 6, false], ['hp.druid.4', null, true]]);
	assert.equal(rolls.every((f) => f.kind === 'number' && f.min === 1 && f.max === 8), true);
	assert.equal(sections[0].open, 1);
	assert.equal(names(druid3).some((n) => n.startsWith('hp.')), false);
});

test('the builds are never changed', () => {
	const before = JSON.stringify(brokenFighter);
	choicesFor(brokenFighter, brokenFighter, content);
	assert.equal(JSON.stringify(brokenFighter), before);
});
