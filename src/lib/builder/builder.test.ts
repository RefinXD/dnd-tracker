// Run with: npm run test:builder
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBuild, computeSheet } from '../rules/index.ts';
import { entries, general, initiate, invocation, paladin, picks, s, spell, wizard } from '../rules/fixtures.ts';
import type { Build, FeatPick, OptionPick, Scores, SpellPick } from '../rules/types.ts';
import { buildChanges } from './changes.ts';
import { choicesFor, type Field } from './choices.ts';
import { addLevel, removeClass, setField, type Edited } from './edits.ts';
import { makeContent } from './options.ts';
import { readBuild } from './read.ts';
import { carrySwap, swapBetween, swapFields, swapText, swapTitle } from './swaps.ts';

const content = makeContent([
	...entries,
	{ id: 'moon', type: 'subclass', name: 'Circle of the Moon', classes: ['druid'], spells: [{ level: 3, spellId: 'w7' }] },
	{ id: 'champion', type: 'subclass', name: 'Champion', classes: ['fighter'] },
	{ id: 'college-of-lore', type: 'subclass', name: 'College of Lore', classes: ['bard'], skillChoice: { count: 3 } },
	general('war-caster', 'War Caster', { raises: ['int', 'wis', 'cha'], prereq: { minLevel: 4, spellcasting: true } }),
	{ id: 'archery', type: 'feat', name: 'Archery', featKind: 'fighting-style' },
	invocation('option-devils-sight', "Devil's Sight", { level: 2 }),
	{ ...spell('moonlight', 2, 'druid'), traits: ['damage'], damageTypes: ['Radiant'] }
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
	assert.deepEqual(choicesFor(druid3, druid3, content).sections.map((x) => x.id), ['classes', 'feats', 'spells', 'skills', 'options', 'origin', 'scores']);
	assert.deepEqual(choicesFor(fighter4, fighter4, content).sections.map((x) => x.id), ['classes', 'feats', 'skills', 'options', 'origin', 'scores']);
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
	assert.deepEqual(clumsy.options.at(-1), { id: 'grappler', name: 'Grappler', blocked: 'needs Strength 13 or Dexterity 13, not 8 and 8' });
	const noCaster = field({ ...fighter4, feats: fighter4.feats.slice(0, 2) }, 'feat.fighter.4', 'select');
	assert.equal(optionOf(noCaster, 'war-caster')!.blocked, 'needs the ability to cast at least one spell');
});

test('a picked option that breaks a rule stays, with the reason', () => {
	const clumsy = withFeat(feat4('grappler', { asi: { dex: 1 } }), { baseScores: s(8, 8, 14, 8, 15, 12) });
	const f = field(clumsy, 'feat.druid.4', 'select');
	assert.equal(f.value, 'grappler');
	assert.equal(optionOf(f, 'grappler')!.blocked, 'needs Strength 13 or Dexterity 13, not 8 and 8');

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

test('level feats: epic boons from level 19, and none twice', () => {
	const f = field(druid4, 'feat.druid.4', 'select');
	assert.ok(ids(f).includes('war-caster') && ids(f).includes('ability-score-improvement'));
	for (const id of ['boon', 'alert', 'defense']) assert.ok(!ids(f).includes(id), id); // Alert comes from the background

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
	const longsword = entries.find((e) => e.weapon && e.name === 'Longsword')!;
	const magic = makeContent([...entries, { ...longsword, id: 'moon-sword', type: 'magic-item', name: 'Moon Sword' }]);
	const offered = choicesFor(fighter4, fighter4, magic).sections.flatMap((x) => x.fields).find((x) => x.name === 'options.fighter.weapon-mastery')!;
	assert.ok('options' in offered && !ids(offered).includes('Moon Sword')); // a mastery is for a kind of weapon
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

// ---- One change at a time

const set = (b: Build, name: string, ...values: string[]) => setField(b, name, values, content);
const valuesOf = (f: Field) => (f.kind === 'checks' ? f.picked : [String(f.value ?? '')].filter(Boolean));
const spellsOf = (b: Build, from: Partial<SpellPick>) => b.spells.filter((p) => p.classId === from.classId && p.grantedBy === from.grantedBy).map((p) => p.spellId);
const elf3: Build = { ...druid3, speciesId: 'elf', lineageId: 'high-elf', skills: ['nature', 'perception', 'insight'], spells: [...druid3.spells, { spellId: 'c3', grantedBy: 'high-elf', prepared: true }] };
const rolledDruid: Build = { ...druid4, hpMethod: 'rolled', classes: [{ ...druid4.classes[0], hpRolls: [8, 5, 6, 7] }] };
const complete = { druid3, elf3, wizard3: wizard(), paladin3: paladin(), fighter4, unsplitDruid, rolledDruid };

test('a level changes only the level, and a new class comes last', () => {
	assert.deepEqual(addLevel(druid3, 'druid'), druid4);
	assert.deepEqual(addLevel(druid3, 'fighter'), { ...druid3, classes: [...druid3.classes, { classId: 'fighter', level: 1 }] });
	const druid20: Build = { ...druid3, classes: [{ classId: 'druid', level: 20, subclassId: 'moon' }] };
	for (const id of ['druid', 'fighter']) assert.deepEqual(addLevel(druid20, id), druid20);
	assert.deepEqual(addLevel(druid3, 'no-such-class'), druid3);
});

test('another species takes its feat along, and says so', () => {
	const human: Build = { ...druid3, speciesId: 'human', backgroundId: 'old-soldier', feats: [{ featId: 'skilled', from: 'background' }, { featId: 'alert', from: 'species' }] };
	const { build, removed } = set(human, 'species', 'orc');
	assert.deepEqual(removed, [{ what: 'Alert', why: 'Orc gives no origin feat' }]);
	assert.deepEqual(build, { ...human, speciesId: 'orc', feats: [{ featId: 'skilled', from: 'background' }] });
});

test('another species takes its lineage along, with the cantrip picked for it', () => {
	const { build, removed } = set(elf3, 'species', 'orc');
	assert.deepEqual(removed, [{ what: 'High Elf', why: 'Orc has no such lineage' }, { what: 'c3', why: 'it came with High Elf' }]);
	assert.equal('lineageId' in build, false);
	assert.deepEqual(build.spells, druid3.spells);
	assert.deepEqual(build.skills, elf3.skills); // the list is still there, so the checker reports the one too many
});

test('removing a class removes all it gave, with a line for each pick', () => {
	const b: Build = {
		...druid4,
		hpMethod: 'rolled',
		classes: [...druid4.classes, { classId: 'fighter', level: 4, subclassId: 'eldritch-knight', hpRolls: [9, 4] }],
		feats: [...druid4.feats, feat4('fey-touched', { asi: { wis: 1 } }, 'fighter'), { featId: 'defense', from: 'fighting-style', classId: 'fighter' }],
		options: [...druid4.options, ...mastery('fighter', 'Longsword')],
		spells: [...druid4.spells, ...picks('fighter', 'w9'), { spellId: 'charm', grantedBy: 'fey-touched', prepared: true }]
	};
	const { build, removed } = removeClass(b, 'fighter', content);
	assert.deepEqual(build, { ...druid4, hpMethod: 'rolled' });
	const why = 'the character is no longer a Fighter';
	assert.deepEqual(removed.toSorted((x, y) => x.what.localeCompare(y.what)), [
		{ what: 'charm', why: 'it came with Fey Touched' },
		{ what: 'Defense', why },
		{ what: 'Eldritch Knight', why },
		{ what: 'Fey Touched (+1 Wisdom)', why },
		{ what: 'Hit point roll 4 for Fighter 2', why },
		{ what: 'Hit point roll 9 for Fighter 1', why },
		{ what: 'Longsword (weapon mastery)', why },
		{ what: 'w9', why }
	]);
	assert.deepEqual(removeClass(b, 'bard', content), { build: b, removed: [] });
});

test('a lower level removes what came with the higher one, and keeps a spell too many', () => {
	const b: Build = {
		...rolledDruid,
		feats: [...druid4.feats, feat4('fey-touched', { asi: { wis: 1 } })],
		spells: [...druid4.spells, ...picks('druid', 'w8'), { spellId: 'charm', grantedBy: 'fey-touched', prepared: true }]
	};
	const { build, removed } = set(b, 'level.druid', '3');
	assert.deepEqual(removed, [
		{ what: 'Hit point roll 7 for Druid 4', why: 'Druid is now level 3' },
		{ what: 'Fey Touched (+1 Wisdom)', why: 'Druid 3 has no level 4 feat' },
		{ what: 'charm', why: 'it came with Fey Touched' }
	]);
	assert.deepEqual(build.classes, [{ classId: 'druid', level: 3, subclassId: 'moon', hpRolls: [8, 5, 6] }]);
	assert.deepEqual(build.feats, druid3.feats);
	assert.deepEqual(spellsOf(build, { classId: 'druid' }), [...spellsOf(druid3, { classId: 'druid' }), 'w8']);
	assert.deepEqual(checkBuild(build, lookup).map((i) => i.code), ['spell-count']);
});

test('a level too low for a subclass or a Fighting Style removes it', () => {
	assert.deepEqual(set(druid3, 'level.druid', '2').removed, [{ what: 'Circle of the Moon', why: 'Druid gets a subclass at level 3' }]);
	const { build, removed } = set(paladin(), 'level.paladin', '1');
	assert.deepEqual(removed.map((r) => r.what), ['Oath of Devotion', 'Defense']);
	assert.equal(removed[1].why, 'Paladin 1 has no Fighting Style');
	assert.equal(build.options.length, 2);
});

test('a subclass that cast spells takes them along', () => {
	const { build, removed } = set(knight, 'subclass.fighter', 'champion');
	assert.deepEqual(removed, ['c1', 'w1'].map((what) => ({ what, why: "Fighter 4 can't cast spells" })));
	assert.deepEqual(build, { ...knight, classes: [{ classId: 'fighter', level: 4, subclassId: 'champion' }], spells: [] });
});

test('another feat replaces the old one with everything in it, without a message', () => {
	const fey = withFeat(feat4('fey-touched', { asi: { wis: 1 } }), { spells: [...druid4.spells, { spellId: 'charm', grantedBy: 'fey-touched', prepared: true }] });
	assert.deepEqual(set(fey, 'feat.druid.4', 'keen-mind'), { build: withFeat(feat4('keen-mind')), removed: [] });
	assert.deepEqual(set(fey, 'feat.druid.4'), { build: druid4, removed: [] });
	const full = withFeat(feat4('weapon-master', { asi: { str: 1 }, mastery: 'Rapier' }));
	assert.deepEqual(set(full, 'feat.druid.4', 'elemental-adept'), { build: withFeat(feat4('elemental-adept')), removed: [] });
	const cleric = wizard({ backgroundId: 'old-soldier' });
	const { build, removed } = set(cleric, 'feat.background', 'magic-initiate:cleric');
	assert.deepEqual([build.feats, removed], [[{ featId: 'magic-initiate', from: 'background', spellList: 'cleric' }], []]);
	assert.deepEqual(build.spells, cleric.spells.filter((p) => p.classId));
});

test('without the feat that gave expertise, nothing gives it', () => {
	const b = withFeat(feat4('skill-expert', { asi: { wis: 1 } }), { skills: ['nature', 'perception', 'stealth'], expertise: ['nature'] });
	const { build, removed } = set(b, 'feat.druid.4', 'war-caster');
	assert.deepEqual([build.expertise, removed], [[], [{ what: 'Expertise in Nature', why: 'nothing gives it any more' }]]);
	assert.deepEqual(build.skills, b.skills);
});

test("a feat's own choices are set one by one, and can be emptied", () => {
	const steps: [string, string[], Partial<FeatPick>][] = [
		['weapon-master', ['raise', 'str:1'], { asi: { str: 1 } }],
		['weapon-master', ['mastery', 'Rapier'], { mastery: 'Rapier' }],
		['keen-mind', ['skill', 'nature'], { skill: 'nature' }],
		['elemental-adept', ['detail', 'Fire'], { detail: 'Fire' }],
		['ability-score-improvement', ['raise', 'con:1,wis:1'], { asi: { con: 1, wis: 1 } }]
	];
	for (const [id, [inner, value], more] of steps) {
		const { build } = set(withFeat(feat4(id)), `feat.druid.4.${inner}`, value);
		assert.deepEqual(build, withFeat(feat4(id, more)), id);
		assert.deepEqual(set(build, `feat.druid.4.${inner}`, '').build, withFeat(feat4(id)), id);
	}
	const fey = set(withFeat(feat4('fey-touched')), 'feat.druid.4.spells', 'charm').build;
	assert.deepEqual(fey.spells.at(-1), { spellId: 'charm', grantedBy: 'fey-touched', prepared: true });
	assert.equal(set(withFeat(feat4('elemental-adept')), 'feat.druid.4.detail', 'x'.repeat(200)).build.feats.at(-1)!.detail!.length, 100);
});

test('a split says where the bonuses went, and the final scores stay', () => {
	const { build, removed } = set(unsplitDruid, 'split', 'con:1,wis:2');
	assert.deepEqual([build, removed], [{ ...druid3, backgroundBonuses: { con: 1, wis: 2 } }, []]);
	assert.equal('bonusesIncluded' in build, false);
	assert.deepEqual(computeSheet(build, lookup).scores, computeSheet(unsplitDruid, lookup).scores);
	assert.equal(computeSheet(set(druid3, 'split', 'str:2,dex:1').build, lookup).scores.str, 10); // known all along, so this moves them
});

test('a split corrected later still keeps the final scores, unless new starting scores were typed', () => {
	const again = (b: Build, value: string) => setField(b, 'split', [value], content, unsplitDruid).build;
	const first = again(unsplitDruid, 'con:2,wis:1');
	const second = again(first, 'con:1,wis:2');
	for (const b of [first, second]) assert.deepEqual(computeSheet(b, lookup).scores, unsplitDruid.baseScores);
	assert.deepEqual(second.baseScores, druid3.baseScores);
	assert.deepEqual(again(second, ''), unsplitDruid);
	const typed = setField(second, 'base.str', ['9'], content, unsplitDruid).build;
	assert.deepEqual(again(typed, 'con:2,wis:1').baseScores, { ...druid3.baseScores, str: 9 });
});

test('a raise goes on top of scores that include the bonuses, before and after the split', () => {
	const steps: [string, string][] = [['feat.druid.4', 'war-caster'], ['feat.druid.4.raise', 'wis:1'], ['split', 'con:1,wis:2']];
	let b = addLevel(unsplitDruid, 'druid');
	const wisdom = steps.map(([name, value]) => {
		b = set(b, name, value).build;
		return computeSheet(b, lookup).scores.wis;
	});
	assert.deepEqual(wisdom, [17, 18, 18]);
});

test('setting any field to what it already is changes nothing', () => {
	for (const [name, b] of Object.entries({ ...all, elf3, rolledDruid }))
		for (const f of fieldsOf(b)) assert.deepEqual(set(b, f.name, ...valuesOf(f)), { build: b, removed: [] }, `${name}: ${f.name}`);
});

test('every choice on offer can be made, and the field then shows it', () => {
	for (const [name, b] of Object.entries({ ...all, elf3, rolledDruid }))
		for (const f of fieldsOf(b)) {
			const at = `${name}: ${f.name}`;
			const fixed = f.name === 'background' && b.bonusesIncluded; // it waits for the split
			const other = 'options' in f && !fixed ? f.options.find((o) => !valuesOf(f).includes(o.id))?.id : undefined;
			const want = f.kind === 'checks' ? [...f.picked.slice(1), ...(other ? [other] : [])] : f.kind === 'number' ? [String(f.value === f.max ? f.min : f.max)] : f.kind === 'text' ? ['Something'] : other ? [other] : [];
			if (!want.length || f.name === 'granted') continue; // nothing else to choose
			const { build } = set(b, f.name, ...want);
			const now = fieldsOf(build).find((x) => x.name === f.name);
			assert.ok(now, at);
			assert.deepEqual(new Set(valuesOf(now)), new Set(want), at);
		}
});

test('a name or a value that is not on offer changes nothing', () => {
	const bad: [string, ...string[]][] = [
		['nope', 'x'], ['', 'x'], ['__proto__', 'x'], ['constructor.druid', 'x'], ['armor', '14:2'], ['shield', 'true'],
		['feat.druid.4', 'war-caster'], ['level.fighter', '2'], ['species', 'alert'], ['species'], ['species', ''], ['method', 'manual'], ['split', 'str:9'],
		['level.druid', '0'], ['level.druid', '21'], ['level.druid', 'x'], ['level.druid'], ['base.str', '0'], ['base.str', '31'], ['base.str', '1.5'], ['base.str', ''],
		['prepared.druid', ...spellsOf(druid3, { classId: 'druid' }).slice(2), 'fireball']
	];
	for (const [name, ...values] of bad) assert.deepEqual(set(druid3, name, ...values), { build: druid3, removed: [] }, `${name} = ${values}`);
	assert.equal(set(druid3, 'base.str', '16').build.baseScores.str, 16); // the checker says what is wrong with it
	assert.deepEqual(set(rolledDruid, 'hp.druid.4', '9').build, rolledDruid);
});

test('a list keeps its order, and new picks go last', () => {
	assert.deepEqual(set(druid3, 'cantrips.druid', 'c3', 'c2').build.spells, [...druid3.spells.slice(1), ...picks('druid', 'c3')]);
	assert.deepEqual(set(druid3, 'skills', 'survival', 'nature').build.skills, ['nature', 'survival']);
	assert.deepEqual(set(fighter4, 'options.fighter.weapon-mastery', 'Javelin').build.options, mastery('fighter', 'Javelin'));
});

test('an invocation can be taken again, and one with a detail keeps it', () => {
	const b: Build = { ...warlock5, options: invocations('Agonizing Blast (Eldritch Blast)', "Devil's Sight") };
	const pick = (...values: string[]) => set(b, 'options.warlock.invocation', ...values).build.options.map((o) => o.name);
	assert.deepEqual(pick('Agonizing Blast (Eldritch Blast)', 'Agonizing Blast', 'Agonizing Blast'), ['Agonizing Blast (Eldritch Blast)', 'Agonizing Blast', 'Agonizing Blast']);
	assert.deepEqual(pick('Agonizing Blast (Eldritch Blast)', "Devil's Sight", "Devil's Sight"), ['Agonizing Blast (Eldritch Blast)', "Devil's Sight"]);
	assert.deepEqual(set(warlock5, 'options.warlock.invocation', 'Agonizing Blast').build.options, invocations('Agonizing Blast'));
});

test('the spellbook and what is prepared from it', () => {
	const flags = (b: Build) => Object.fromEntries(b.spells.filter((p) => p.classId === 'wizard' && lookup(p.spellId)?.level).map((p) => [p.spellId, p.prepared]));
	const more = set(wizard4, 'book.wizard', ...Object.keys(flags(wizard4)), 'w12').build;
	assert.deepEqual(flags(more), { ...flags(wizard4), w12: false });
	assert.deepEqual(flags(set(more, 'prepared.wizard', 'w1', 'w12').build), { ...Object.fromEntries(Object.keys(flags(more)).map((id) => [id, false])), w1: true, w12: true });

	const { build, removed } = set(wizard4, 'book.wizard', ...Object.keys(flags(wizard4)).filter((id) => id !== 'w1' && id !== 'w11'));
	assert.deepEqual(removed, [{ what: 'w1 as a prepared spell', why: 'it is no longer in the spellbook' }]);
	assert.equal(Object.keys(flags(build)).length, 10);
	assert.deepEqual(spellsOf(build, { grantedBy: 'magic-initiate:wizard' }), ['c4', 'c5', 'w12']);
});

test('Magic Initiate spells belong to its list', () => {
	const cantrips = set(wizard(), 'mi.wizard.cantrips', 'c5', 'c6').build;
	assert.deepEqual(spellsOf(cantrips, { grantedBy: 'magic-initiate:wizard' }), ['c5', 'w12', 'c6']);
	assert.deepEqual(spellsOf(cantrips, { classId: 'wizard' }), spellsOf(wizard(), { classId: 'wizard' }));
	assert.deepEqual(spellsOf(set(wizard(), 'mi.wizard.spell', 'w1').build, { grantedBy: 'magic-initiate:wizard' }), ['c4', 'c5', 'w1']);
	assert.deepEqual(spellsOf(set(wizard(), 'mi.wizard.spell', '').build, { grantedBy: 'magic-initiate:wizard' }), ['c4', 'c5']);
});

test('spells from other features go by name, and only from there', () => {
	const tome = (spellId: string, grantedBy: string): SpellPick => ({ spellId, grantedBy, prepared: true });
	const b: Build = { ...druid3, spells: [...druid3.spells, tome('c1', 'A boon'), tome('c4', 'A boon'), tome('c4', 'A gift')] };
	assert.deepEqual(set(b, 'granted', 'c1').build.spells, [...druid3.spells, tome('c1', 'A boon')]);
	assert.deepEqual(set(b, 'granted').build, druid3);
	assert.deepEqual(set(b, 'granted', 'c1', 'c4', 'c5').build, b);
});

test('the spells an option gave go with it', () => {
	const b: Build = { ...warlock5, options: invocations("Devil's Sight", 'Pact of the Tome') };
	const { build, removed } = set(b, 'options.warlock.invocation', "Devil's Sight");
	assert.deepEqual(removed, [{ what: 'c4', why: 'it came with Pact of the Tome' }]);
	assert.equal(spellsOf(build, { grantedBy: 'Pact of the Tome' }).length, 0);
});

test('hit point rolls: one for each level, also when an earlier one is not known', () => {
	const rolled = set(druid4, 'hpMethod', 'rolled').build;
	const last = set(rolled, 'hp.druid.4', '7').build;
	assert.deepEqual(JSON.parse(JSON.stringify(last)), last);
	assert.equal(computeSheet(last, lookup).hp, computeSheet(druid4, lookup).hp + 2); // 7 instead of the average, 5
	assert.deepEqual(set(last, 'hp.druid.4', '').build, rolled);
	assert.deepEqual(set(rolledDruid, 'hp.druid.3', '').build.classes[0].hpRolls, [8, 5, null, 7]);
	const average = set(rolledDruid, 'hpMethod', 'average');
	assert.deepEqual([average.removed, set(average.build, 'hpMethod', 'rolled').build], [[], rolledDruid]); // kept for when the method goes back
});

test('one answer to a place that held two leaves one, and says what went', () => {
	const two: Build = { ...druid4, feats: [...druid4.feats, feat4('grappler', { asi: { dex: 1 } }), feat4('keen-mind', { skill: 'nature' })] };
	const { build, removed } = set(two, 'feat.druid.4', 'war-caster');
	assert.deepEqual(build, withFeat(feat4('war-caster')));
	assert.deepEqual(removed, [{ what: 'Keen Mind (Nature)', why: 'there is room for one feat' }]);
	const spells = wizard({ spells: [...wizard().spells, ...initiate('wizard', 'w1')] });
	const one = set(spells, 'mi.wizard.spell', 'w2');
	assert.deepEqual(spellsOf(one.build, { grantedBy: 'magic-initiate:wizard' }), ['c4', 'c5', 'w2']);
	assert.deepEqual(one.removed, [{ what: 'w1', why: 'there is room for one level 1 spell' }]);
});

test('what already had no place stays when something else changes', () => {
	const edits: [string, ...string[]][] = [['background', 'sage'], ['base.dex', '12'], ['subclass.fighter', 'eldritch-knight'], ['feat.fighter.6.raise', 'dex:1'], ['feat.fighter.5', 'unknown']];
	for (const [name, ...values] of edits) {
		const { build, removed } = set(brokenFighter, name, ...values);
		assert.deepEqual(removed, [], name);
		assert.notDeepEqual(build, brokenFighter, name);
		for (const list of ['feats', 'spells', 'options', 'skills', 'expertise'] as const) assert.equal(build[list].length, brokenFighter[list].length, `${name}: ${list}`);
	}
});

test('a change never touches the build it starts from', () => {
	const freeze = <T>(x: T): T => {
		if (x && typeof x === 'object') Object.values(Object.freeze(x)).forEach(freeze);
		return x;
	};
	for (const b of Object.values({ ...all, elf3, rolledDruid }).map((x) => freeze(structuredClone(x)))) {
		for (const f of fieldsOf(b)) {
			set(b, f.name);
			set(b, f.name, '1');
			if ('options' in f) for (const o of f.options) set(b, f.name, o.id);
		}
		for (const { classId } of b.classes) [addLevel(b, classId), removeClass(b, classId, content)];
	}
});

// ---- Reading what a page sent

const sent = (b: unknown): unknown => JSON.parse(JSON.stringify(b));
const read = (input: unknown, keep: Build = druid3) => readBuild(input, keep, content);
const REFUSED = { ok: false, problem: "This character couldn't be read. Reload the page." };

test('every build survives being sent and read, down to the order of its parts', () => {
	for (const [name, b] of Object.entries({ ...all, ...complete })) {
		const got = read(sent(b), b);
		assert.ok(got.ok, name);
		assert.deepEqual(got.build, b, name);
		assert.equal(JSON.stringify(got.build), JSON.stringify(b), name);
	}
});

test('what any change makes can be read again', () => {
	for (const [name, b] of Object.entries(complete))
		for (const f of fieldsOf(b))
			for (const values of [[], ...('options' in f ? f.options.map((o) => [o.id]) : [['1'], ['8'], ['20']])]) {
				const { build }: Edited = set(b, f.name, ...values);
				assert.deepEqual(read(sent(build), b), { ok: true, build }, `${name}: ${f.name} = ${values}`);
			}
});

test('some things always come from the stored build', () => {
	const stored: Build = Object.assign({}, druid3, { name: 'Stored', bonuses: { ac: 1 }, allowed: [{ code: 'a', message: 'b', reason: 'c' }], armor: { base: 14, dexCap: 2 }, shield: true, acOverride: 17 });
	const theirs = Object.assign({}, druid4, { name: 'Mine', bonuses: { ac: 9 }, allowed: [{ code: 'x', message: 'y', reason: 'z' }], armor: { base: 30, dexCap: null }, shield: false, acOverride: 30 });
	assert.deepEqual(read(sent(theirs), stored), { ok: true, build: { ...stored, classes: druid4.classes } });
	assert.deepEqual(read(sent(theirs), druid3), { ok: true, build: druid4 }); // nothing stored, so nothing kept
	assert.deepEqual(read(sent(druid4), stored), { ok: true, build: { ...stored, classes: druid4.classes } });
});

test('unknown properties are dropped', () => {
	const dirty = JSON.parse(`{"__proto__":{"allowed":[]},"extra":1,${JSON.stringify(druid3).slice(1)}`);
	dirty.classes = [{ ...druid3.classes[0], extra: 1 }];
	dirty.spells = druid3.spells.map((p) => ({ ...p, constructor: 'x' }));
	dirty.baseScores = { ...druid3.baseScores, luck: 20 };
	const got = read(dirty);
	assert.deepEqual(got, { ok: true, build: druid3 });
	assert.ok(got.ok && Object.getPrototypeOf(got.build) === Object.prototype);
});

test('anything that is not a build is refused', () => {
	const druid = (over: object) => ({ ...druid3, ...over });
	const inClass = (over: object) => druid({ classes: [{ ...druid3.classes[0], ...over }] });
	const inFeat = (over: object) => ({ ...withFeat({ ...feat4('war-caster'), ...over }) });
	const inSpell = (over: object) => druid({ spells: [{ classId: 'druid', spellId: 'c1', ...over }] });
	const inOption = (over: object) => druid({ options: [{ ...druid3.options[0], ...over }] });
	const many = <T>(n: number, x: T) => Array.from({ length: n }, () => x);
	const cases: Record<string, unknown> = {
		nothing: undefined, null: null, text: 'druid', number: 3, list: [druid3], empty: {},
		'an older version': druid({ version: 1 }), 'no version': druid({ version: undefined }), 'no spells': druid({ spells: undefined }),
		'an unknown species': druid({ speciesId: 'nope' }), 'an unknown feat': inFeat({ featId: 'nope' }), 'an unknown spell': inSpell({ spellId: 'nope' }), 'an unknown lineage': druid({ lineageId: 'nope' }),
		'an unknown class': inClass({ classId: 'nope' }), 'an unknown skill': druid({ skills: ['nope'] }), 'an unknown group': inOption({ group: 'nope' }),
		'a feat as species': druid({ speciesId: 'alert' }), 'a species as background': druid({ backgroundId: 'orc' }), 'a spell as feat': inFeat({ featId: 'w1' }), 'a feat as spell': inSpell({ spellId: 'alert' }), 'a feat as subclass': inClass({ subclassId: 'alert' }),
		'level 0': inClass({ level: 0 }), 'level 21': inClass({ level: 21 }), 'level 2.5': inClass({ level: 2.5 }), 'level NaN': inClass({ level: NaN }), 'level as text': inClass({ level: '3' }), 'feat at level 21': inFeat({ classLevel: 21 }),
		'13 classes': druid({ classes: many(13, druid3.classes[0]) }), 'the same class twice': druid({ classes: many(2, druid3.classes[0]) }),
		'401 spells': druid({ spells: many(401, druid3.spells[0]) }), '61 feats': druid({ feats: many(61, druid3.feats[0]) }), '61 skills': druid({ skills: many(61, 'nature') }), '61 options': druid({ options: many(61, druid3.options[0]) }), '61 rolls': inClass({ hpRolls: many(61, 1) }),
		'a list that is not one': druid({ feats: { length: 1, 0: druid3.feats[0] } }), 'a feat that is not one': druid({ feats: ['alert'] }), 'a class that is a list': druid({ classes: [[]] }),
		'score 0': druid({ baseScores: { ...druid3.baseScores, str: 0 } }), 'score 31': druid({ baseScores: { ...druid3.baseScores, str: 31 } }), 'score NaN': druid({ baseScores: { ...druid3.baseScores, str: NaN } }), 'a score missing': druid({ baseScores: { str: 10 } }),
		'bonus 3': druid({ backgroundBonuses: { wis: 3 } }), 'raise 3': inFeat({ asi: { wis: 3 } }), 'raise -1': inFeat({ asi: { wis: -1 } }), 'raise null': inFeat({ asi: null }),
		'roll 9 on a d8': inClass({ hpRolls: [8, 9] }), 'roll 0': inClass({ hpRolls: [8, 0] }),
		'long detail': inFeat({ detail: 'x'.repeat(101) }), 'long mastery': inFeat({ mastery: 'x'.repeat(101) }), 'long option': inOption({ name: 'x'.repeat(101) }), 'long source': inSpell({ classId: undefined, grantedBy: 'x'.repeat(101) }),
		'bonuses included': druid({ bonusesIncluded: true }), 'scores by hand': druid({ abilityMethod: 'manual' }), 'an unknown method': druid({ abilityMethod: 'magic' }), 'unknown hit points': druid({ hpMethod: 'most' }),
		'an unknown place for a feat': inFeat({ from: 'a friend' }),
		'a spell from nowhere': inSpell({ classId: undefined }), 'a spell from two places': inSpell({ grantedBy: 'fey-touched' }), 'a spell from a made-up feature': inSpell({ classId: undefined, grantedBy: 'A boon' }), 'a spell from a feat without spells': inSpell({ classId: undefined, grantedBy: 'alert' })
	};
	for (const name of ['__proto__', 'constructor', 'toString']) {
		cases[`class ${name}`] = inClass({ classId: name });
		cases[`skill ${name}`] = druid({ skills: [name] });
		cases[`group ${name}`] = inOption({ group: name });
		cases[`species ${name}`] = druid({ speciesId: name });
		cases[`method ${name}`] = druid({ abilityMethod: name });
	}
	for (const [name, input] of Object.entries(cases)) assert.deepEqual(read(input), REFUSED, name);
	assert.deepEqual(read({ ...unsplitDruid, backgroundBonuses: { wis: 2, con: 1 } }, unsplitDruid), REFUSED); // they would count twice
});

test('what the stored build already has can stay, even when the library lost it', () => {
	const odd: Build = { ...druid3, speciesId: 'gone', skills: ['juggling'], spells: [...druid3.spells, { spellId: 'nothing', grantedBy: 'A boon' }] };
	assert.deepEqual(read(sent(odd), odd), { ok: true, build: odd });
	assert.deepEqual(read(sent(odd), druid3), REFUSED);
	assert.deepEqual(read(sent({ ...odd, spells: [{ spellId: 'fireball', grantedBy: 'A boon' }] }), odd), REFUSED);
});

test('a spell a feat lets you pick can be new, and the checker looks at it', () => {
	const fey = withFeat(feat4('fey-touched', { asi: { wis: 1 } }), { spells: [...druid4.spells, { spellId: 'fireball', grantedBy: 'fey-touched' }] });
	const got = read(sent(fey));
	assert.ok(got.ok);
	assert.ok(checkBuild(got.build, lookup).some((i) => i.code === 'feat-spells'));
});

test('hostile input never throws, and a build that is accepted can be shown', () => {
	const junk = [undefined, null, NaN, Infinity, -1, 1e9, 0.5, '', '__proto__', 'x'.repeat(1e5), [], [[]], [null], {}, { length: 1e9 }, true, Array(1000).fill('nature'), JSON.parse('{"__proto__":{"level":3}}')];
	const paths = (x: unknown, at: (string | number)[] = []): (string | number)[][] => (x && typeof x === 'object' ? [at, ...Object.entries(x).flatMap(([k, v]) => paths(v, [...at, k]))] : [at]);
	let accepted = 0;
	for (const b of [rolledDruid, wizard4, brokenFighter])
		for (const path of paths(b).slice(1))
			for (const bad of junk) {
				const input = structuredClone(b) as unknown as Record<string | number, unknown>;
				const parent = path.slice(0, -1).reduce((x, k) => x[k] as typeof input, input);
				parent[path.at(-1)!] = bad;
				const got = read(input, b);
				if (!got.ok) {
					assert.deepEqual(got, REFUSED);
					continue;
				}
				accepted++;
				choicesFor(b, got.build, content);
				buildChanges(b, got.build, lookup);
			}
	assert.ok(accepted > 100, `${accepted}`);
});

// ---- Another background, after scores that included the bonuses of the first

const included = (b: Build, name: string, ...values: string[]) => setField(b, name, values, content, unsplitDruid).build;
const finals = (b: Build) => computeSheet(b, lookup).scores;

test('another background waits until the player says where the included bonuses went', () => {
	const f = field(unsplitDruid, 'background', 'select');
	assert.equal(optionOf(f, 'old-soldier')!.blocked, undefined);
	assert.ok(f.options.length > 1);
	for (const o of f.options.filter((x) => x.id !== 'old-soldier')) assert.equal(o.blocked, 'say first where the bonuses from Old Soldier went');
	assert.deepEqual(set(unsplitDruid, 'background', 'criminal'), { build: unsplitDruid, removed: [] });
	assert.deepEqual(read(sent({ ...unsplitDruid, backgroundId: 'criminal' }), unsplitDruid), REFUSED);
	assert.ok(field(druid3, 'background', 'select').options.every((o) => !o.blocked));
});

test('another background after the split keeps the starting scores and moves the final ones', () => {
	const known = included(unsplitDruid, 'split', 'con:1,wis:2');
	const moved = included(included(known, 'background', 'criminal'), 'split', 'dex:2,con:1');
	assert.deepEqual(moved.baseScores, druid3.baseScores);
	assert.deepEqual([finals(moved).dex, finals(moved).con, finals(moved).wis], [16, 15, 15]);
	assert.deepEqual(checkBuild(moved, lookup).filter((i) => /score|point|bonus/i.test(i.message)), []);
	const again = included(moved, 'split', 'dex:1,con:2');
	assert.deepEqual(again.baseScores, druid3.baseScores);

	// Back at the first background, a split is a correction again: the final scores are the ones the player knows.
	const back = included(again, 'background', 'old-soldier');
	for (const split of ['con:1,wis:2', 'con:2,wis:1']) assert.deepEqual(finals(included(back, 'split', split)), unsplitDruid.baseScores, split);
	assert.deepEqual(included(back, 'split', ''), unsplitDruid);
});

test('a split can go back to undecided only with the background the scores include', () => {
	const known = included(unsplitDruid, 'split', 'con:1,wis:2');
	const none = (b: Build) => {
		const f = choicesFor(unsplitDruid, b, content).sections.flatMap((x) => x.fields).find((x) => x.name === 'split')!;
		return f.kind === 'select' && f.none;
	};
	const other = included(known, 'background', 'criminal');
	assert.deepEqual([none(known), none(other)], ['Not decided yet', undefined]);
	assert.deepEqual(included(other, 'split', ''), other);
	const typed = included(known, 'base.str', '9');
	assert.deepEqual(setField(typed, 'split', [''], content, unsplitDruid), {
		build: unsplitDruid,
		removed: [{ what: 'The starting scores you entered', why: 'the scores include the bonuses from Old Soldier again' }]
	});
	for (const b of [known, other, typed]) assert.equal(read(sent(b), unsplitDruid).ok, true);
});

test('starting scores that changed always show, also with another background', () => {
	const rows = (after: Build) => change(unsplitDruid, after, 'Starting scores').map(([, is]) => is).join();
	const known = included(unsplitDruid, 'split', 'con:1,wis:2');
	assert.equal(rows(known), '');
	assert.equal(rows({ ...known, baseScores: { ...known.baseScores, con: 15 } }), 'Constitution 15 instead of 14');
	const criminal: Build = { ...known, backgroundId: 'criminal', backgroundBonuses: { dex: 2, con: 1 } };
	assert.equal(rows(criminal), 'Without +2 Wisdom, +1 Constitution from Old Soldier');
	const were = 'They were 8, 14, 15, 8, 17, 12 with the bonuses from Old Soldier, and those don\'t explain the difference';
	assert.equal(rows({ ...criminal, baseScores: unsplitDruid.baseScores }), `8, 14, 15, 8, 17, 12. ${were}`); // the old bonuses would count too
	assert.equal(rows({ ...criminal, baseScores: s(10, 12, 14, 8, 17, 12) }), `10, 12, 14, 8, 17, 12. ${were}`);
	assert.deepEqual(change(druid3, { ...druid3, backgroundId: 'criminal', baseScores: { ...druid3.baseScores, str: 9 } }, 'Starting scores'), [['', 'Strength 9 instead of 8']]);
});

// ---- What a level feat can be, and what goes past 20

const levelled = (classId: string, level: number, subclassId: string, over: Partial<Build> = {}): Build => ({ ...druid3, abilityMethod: 'manual', classes: [{ classId, level, subclassId }], options: [], spells: [], ...over });

test('a level feat can be any feat the character qualifies for, and says what it is', () => {
	const bare: Build = { ...druid4, feats: [] };
	const names = field(bare, 'feat.druid.4', 'select').options.map((o) => o.name);
	assert.deepEqual(names.filter((n) => /\(/.test(n)), ['Alert (origin feat)', 'Magic Initiate (Cleric, origin feat)', 'Magic Initiate (Druid, origin feat)', 'Magic Initiate (Wizard, origin feat)', 'Skilled (origin feat)']);
	assert.ok(names.indexOf('War Caster') < names.indexOf('Alert (origin feat)'));
	const fighter = field({ ...fighter4, feats: fighter4.feats.slice(0, 2) }, 'feat.fighter.4', 'select');
	assert.deepEqual(fighter.options.filter((o) => /Style feat/.test(o.name)).map((o) => [o.name, o.blocked]), [['Archery (Fighting Style feat)', undefined]]); // Defense is taken

	const boon = (b: Build, name: string) => optionOf(field(b, name, 'select'), 'boon');
	const multi: Build = { ...fighter4, classes: [{ classId: 'rogue', level: 8, subclassId: 'champion' }, { classId: 'fighter', level: 12, subclassId: 'champion' }], feats: [] };
	assert.deepEqual(boon(multi, 'feat.fighter.12'), { id: 'boon', name: 'Boon of Fate (epic boon)' });
	assert.equal(boon(multi, 'feat.fighter.8'), undefined); // character level 16 at most
	assert.equal(boon(levelled('druid', 19, 'moon'), 'feat.druid.19')!.blocked, undefined);
});

test('Magic Initiate as a level feat has its list and its spells', () => {
	const { build } = set(druid4, 'feat.druid.4', 'magic-initiate:wizard');
	assert.deepEqual(build.feats.at(-1), { ...feat4('magic-initiate'), spellList: 'wizard' });
	assert.ok(names(build).includes('mi.wizard.cantrips'));
	const full = set(set(build, 'mi.wizard.cantrips', 'c4', 'c5').build, 'mi.wizard.spell', 'w9').build;
	assert.deepEqual(checkBuild(full, lookup).filter((i) => i.path?.startsWith('feats')), []);
	assert.equal(read(sent(full)).ok, true);
	assert.deepEqual(set(full, 'feat.druid.4', 'war-caster').build.spells, druid4.spells);
});

test('an epic boon leaves the other raises at 20', () => {
	const asi = (classLevel: number, raise: Partial<Scores>) => ({ ...feat4('ability-score-improvement', { asi: raise }), classLevel });
	const boon: FeatPick = { ...feat4('boon', { asi: { wis: 1 } }), classLevel: 19 };
	const b = levelled('druid', 19, 'moon', { baseScores: s(8, 14, 14, 8, 17, 12), backgroundBonuses: { wis: 2, con: 1 }, feats: [...druid3.feats, asi(4, { con: 2 }), boon] });
	const raise = field(b, 'feat.druid.4.raise', 'select');
	assert.match(optionOf(raise, 'wis:2')!.blocked!, /Wisdom is 21 without its epic boon/);
	assert.equal(optionOf(raise, 'con:1,wis:1')!.blocked, undefined);

	const over: Build = { ...b, feats: [...druid3.feats, asi(4, { wis: 2 }), boon] };
	assert.deepEqual(fieldsOf(over).filter((f) => f.issues.some((i) => i.code === 'score-cap')).map((f) => f.name), ['feat.druid.4.raise']);
	const own = field(over, 'feat.druid.19.raise', 'select');
	assert.ok(own.options.every((o) => !o.blocked)); // the boon isn't what goes too high
});

test('a feat is offered by what the character had at that level', () => {
	const b = levelled('druid', 8, 'moon', { baseScores: s(11, 11, 14, 8, 15, 12), feats: [...druid3.feats, { ...feat4('ability-score-improvement', { asi: { str: 2 } }), classLevel: 8 }] });
	assert.equal(optionOf(field(b, 'feat.druid.4', 'select'), 'grappler')!.blocked, 'needs Strength 13 or Dexterity 13, not 11 and 11');
});

test('a Champion has a second place for a Fighting Style', () => {
	const champion = (level: number, ...ids: string[]): Build => ({ ...fighter4, classes: [{ classId: 'fighter', level, subclassId: 'champion' }], feats: [fighter4.feats[0], ...ids.map((featId): FeatPick => ({ featId, from: 'fighting-style', classId: 'fighter' }))] });
	const styles = (b: Build) => fieldsOf(b).flatMap((f) => (/style\d?$/.test(f.name) && f.kind === 'select' ? [[f.name, f.value, f.issues.length]] : []));
	assert.deepEqual(styles(champion(6, 'defense')), [['feat.fighter.style', 'defense', 0]]);
	assert.deepEqual(styles(champion(7)), [['feat.fighter.style', '', 1]]); // the second place opens after the first
	assert.deepEqual(styles(champion(7, 'defense')), [['feat.fighter.style', 'defense', 0], ['feat.fighter.style2', '', 1]]);
	const { build } = set(champion(7, 'defense'), 'feat.fighter.style2', 'archery');
	assert.deepEqual(build, champion(7, 'defense', 'archery'));
	assert.deepEqual(styles(build), [['feat.fighter.style', 'defense', 0], ['feat.fighter.style2', 'archery', 0]]);
	assert.deepEqual(set(build, 'feat.fighter.style2').build, champion(7, 'defense'));
	assert.ok(!ids(field(champion(7, 'defense'), 'feat.fighter.style2', 'select')).includes('defense'));
	assert.deepEqual(set(build, 'level.fighter', '6'), { build: champion(6, 'defense'), removed: [{ what: 'Archery', why: 'Fighter 6 has only one Fighting Style' }] });
	assert.deepEqual(set(build, 'subclass.fighter', 'eldritch-knight').removed.map((r) => r.what), ['Archery']);
});

test('what the app has no place for is said next to the spells', () => {
	const help = (classId: string, level: number, subclassId: string) => field(levelled(classId, level, subclassId), `prepared.${classId}`, 'checks').help;
	assert.equal(help('warlock', 11, 'fiend'), "The app doesn't have a place for your Mystic Arcanum yet. Put it in your note.");
	assert.equal(help('warlock', 10, 'fiend'), undefined);
	assert.equal(help('bard', 6, 'college-of-lore'), "The app doesn't have a place for your Magical Discoveries yet. Put them in your note.");
	assert.deepEqual([help('bard', 5, 'college-of-lore'), help('bard', 6, 'lore')], [undefined, undefined]);
});

test('expertise that nothing can fill is not asked for', () => {
	const scholar = (...skills: string[]) => wizard({ backgroundId: 'criminal', backgroundBonuses: { int: 2, con: 1 }, feats: [{ featId: 'alert', from: 'background' }], skills, expertise: [] });
	assert.equal(names(scholar('insight')).includes('expertise'), false);
	const f = field(scholar('insight', 'nature'), 'expertise', 'checks');
	assert.deepEqual([f.count, ids(f), f.issues.map((i) => i.message)], [1, ['nature'], ['Choose 1 more expertise skill for Wizard: Nature.']]);
});

// ---- What a change says

test('another starting class shows, also with the same classes and levels', () => {
	const b: Build = { ...druid3, classes: [{ classId: 'fighter', level: 1 }, ...druid3.classes] };
	assert.deepEqual(choices(b, { ...b, classes: [...b.classes].reverse() }), [{ label: 'Starting class', before: 'Fighter', after: 'Druid' }]);
	assert.deepEqual(change(druid3, addLevel(druid3, 'fighter'), 'Starting class'), []);
});

test('the roll of a level that is now the first one is taken out, with a line', () => {
	const b: Build = { ...druid3, hpMethod: 'rolled', options: [], classes: [{ classId: 'fighter', level: 1 }, { ...druid3.classes[0], hpRolls: [2, 5, 6] }] };
	const { build, removed } = removeClass(b, 'fighter', content);
	assert.deepEqual(removed, [{ what: 'Hit point roll 2 for Druid 1', why: "it is now the character's first level, which gives the whole hit die" }]);
	assert.deepEqual(build.classes, [{ ...druid3.classes[0], hpRolls: [null, 5, 6] }]);
	assert.deepEqual(removeClass({ ...b, spells: [] }, 'druid', content).removed.map((r) => r.what), ['Circle of the Moon', 'Hit point roll 2 for Druid 1', 'Hit point roll 5 for Druid 2', 'Hit point roll 6 for Druid 3']);
});

test('rolls that go with a level are named, also while hit points are the average', () => {
	const b: Build = { ...rolledDruid, hpMethod: 'average' };
	assert.deepEqual(set(b, 'level.druid', '3').removed, [{ what: 'Hit point roll 7 for Druid 4', why: 'Druid is now level 3' }]);
});

// ---- What a page can't slip past the DM

const fey4 = withFeat(feat4('fey-touched', { asi: { wis: 1 } }), { spells: [...druid4.spells, { spellId: 'charm', grantedBy: 'fey-touched', prepared: true }] });

test('a spell can not stay when its feat goes', () => {
	const swapped = { ...fey4, feats: [...druid4.feats, feat4('war-caster', { asi: { wis: 1 } })] };
	assert.deepEqual(read(sent(swapped), fey4), REFUSED);
	assert.deepEqual(read(sent(swapped), swapped), { ok: true, build: swapped }); // it had already lost its feat
	assert.equal(read(sent({ ...swapped, spells: druid4.spells }), fey4).ok, true);
	assert.deepEqual(readBuild(sent(swapped), druid3, content, fey4), REFUSED); // the feat was only in the draft
	const tome: Build = { ...warlock5, options: invocations('Pact of the Tome') };
	assert.deepEqual(read(sent({ ...tome, options: [] }), tome), REFUSED);
	assert.deepEqual(read(sent({ ...elf3, speciesId: 'orc', lineageId: undefined }), elf3), REFUSED);
});

test('Magic Initiate without a spell list gives no spells', () => {
	const b = wizard({ feats: [{ featId: 'magic-initiate', from: 'background' }], spells: [...picks('wizard', 'c1'), { spellId: 'fireball', grantedBy: 'magic-initiate', prepared: true }] });
	assert.deepEqual(read(sent(b), wizard()), REFUSED);
	assert.equal(read(sent({ ...b, spells: picks('wizard', 'c1') }), wizard()).ok, true);
	assert.deepEqual(choicesFor(b, b, content).other, []);
	assert.ok(field(b, 'granted', 'checks').issues.some((i) => i.code === 'spell-source'));
});

test('included bonuses can only go when the split says where', () => {
	const { bonusesIncluded: _, ...dropped } = unsplitDruid;
	for (const backgroundBonuses of [{}, { wis: 2 }, { wis: 2, con: 2 }, { wis: 1, con: 1 }]) assert.deepEqual(read(sent({ ...dropped, backgroundBonuses }), unsplitDruid), REFUSED, JSON.stringify(backgroundBonuses));
	assert.equal(read(sent({ ...dropped, backgroundBonuses: { wis: 2, con: 1 } }), unsplitDruid).ok, true);
	assert.equal(read(sent({ ...druid3, backgroundBonuses: {} })).ok, true); // nothing was included, so nothing counts twice
});

test('spells of every class but the wizard are always prepared', () => {
	const off = (b: Build) => ({ ...b, spells: b.spells.map((p) => ({ ...p, prepared: false })) });
	assert.deepEqual(read(sent(off(druid3))), { ok: true, build: druid3 });
	const book = off(wizard());
	assert.deepEqual(read(sent(book), wizard()), { ok: true, build: book });
});

test('what the stored draft already has stays readable after a change to the library', () => {
	const later = makeContent(content.catalog.map((e) => (e.id === 'fey-touched' ? { ...e, spellChoice: undefined } : e)));
	const again = (b: Build, draft?: Build) => readBuild(sent(b), druid3, later, draft);
	assert.equal(again(fey4).ok, false);
	const edited = { ...fey4, skills: ['nature', 'insight'] };
	assert.deepEqual(again(edited, fey4), { ok: true, build: edited });
	assert.equal(again({ ...edited, spells: [...edited.spells, { spellId: 'bolt', grantedBy: 'fey-touched' }] }, fey4).ok, false);
	const gone = makeContent(content.catalog.filter((e) => e.id !== 'human'));
	const human: Build = { ...druid3, speciesId: 'human' };
	assert.deepEqual([readBuild(sent(human), druid3, gone).ok, readBuild(sent(human), druid3, gone, human).ok], [false, true]);
});

// ---- Swaps, which skip the DM

const swapIn = (b: Build, out: string, into: string): Build => ({ ...b, spells: b.spells.map((p) => (p.spellId === out && p.classId ? { ...p, spellId: into } : p)) });
const prepare = (b: Build, ...ids: string[]): Build => ({ ...b, spells: b.spells.map((p) => (p.classId === 'wizard' && lookup(p.spellId)?.level ? { ...p, prepared: ids.includes(p.spellId) } : p)) });
const between = (before: Build, after: Build) => swapBetween(before, after, lookup);
const wizard3 = wizard();
const paladin3 = paladin();

test('which fields can be swapped', () => {
	assert.deepEqual(swapFields(druid3), ['prepared.druid']);
	assert.deepEqual(swapFields(wizard3), ['prepared.wizard']);
	assert.deepEqual(swapFields(paladin3), ['prepared.paladin', 'options.paladin.weapon-mastery']);
	assert.deepEqual(swapFields(knight), ['options.fighter.weapon-mastery'], 'an Eldritch Knight learns spells at a level');
	assert.deepEqual(swapFields(warlock5), []);
	for (const b of [druid3, wizard3, paladin3, fighter4]) for (const name of swapFields(b)) assert.ok(names(b).includes(name), name);
});

test('a prepared spell, a spell from the book and a mastery can be swapped', () => {
	assert.deepEqual(between(druid3, swapIn(druid3, 'w1', 'w8')), [{ out: ['w1'], in: ['w8'] }]);
	assert.deepEqual(between(druid3, swapIn(swapIn(druid3, 'w1', 'w8'), 'w2', 'moonlight')), [{ out: ['w1', 'w2'], in: ['w8', 'moonlight'] }]);
	assert.deepEqual(between(wizard3, prepare(wizard3, 'w1', 'w2', 'w3', 'w4', 'w5', 'w7')), [{ out: ['w6'], in: ['w7'] }]);
	const both = { ...swapIn(paladin3, 'p6', 'p1'), options: mastery('paladin', 'Longsword', 'Rapier') };
	assert.deepEqual(between(paladin3, both), [{ out: ['p6'], in: ['p1'] }, { out: ['Javelin'], in: ['Rapier'] }]);
});

test('filling an empty place is a swap, and leaving one is not', () => {
	const short = { ...druid3, spells: picks('druid', 'c1', 'c2', 'w1', 'w2', 'w3', 'w4') };
	assert.deepEqual(between(short, { ...short, spells: [...short.spells, ...picks('druid', 'w5')] }), [{ out: [], in: ['w5'] }], 'one of two');
	assert.deepEqual(between(short, druid3), [{ out: [], in: ['w5', 'w6'] }]);
	assert.deepEqual(between(short, swapIn(short, 'w1', 'w8')), [{ out: ['w1'], in: ['w8'] }], 'what was open stays open');
	assert.equal(between(druid3, short), null);
	assert.equal(between(short, { ...short, spells: short.spells.slice(0, -1) }), null, 'one more open');
	assert.equal(between(paladin3, { ...paladin3, options: mastery('paladin', 'Longsword') }), null);
});

test('anything else needs the DM', () => {
	const swapped = swapIn(druid3, 'w1', 'w8');
	const others: Record<string, [Build, Build]> = {
		nothing: [druid3, druid3],
		'another order': [druid3, { ...druid3, spells: [...druid3.spells].reverse() }],
		'a cantrip': [druid3, swapIn(druid3, 'c1', 'c3')],
		"a bard's spell": [brokenFighter, { ...brokenFighter, spells: brokenFighter.spells.map((p) => (p.classId === 'bard' ? { ...p, spellId: 'hold' } : p)) }],
		"a knight's spell": [knight, swapIn(knight, 'w1', 'w2')],
		'a spell for the book': [wizard3, { ...wizard3, spells: [...wizard3.spells, ...picks('wizard', 'w12')] }],
		'another spell in the book': [wizard3, swapIn(wizard3, 'w1', 'w12')],
		'a swap and a skill': [druid3, { ...swapped, skills: ['nature', 'insight'] }],
		'a swap and a level': [druid3, { ...swapped, classes: druid4.classes }],
		'a swap and a cantrip': [druid3, swapIn(swapped, 'c1', 'c3')],
		'an option that is no mastery': [druid3, { ...druid3, options: [{ classId: 'druid', group: 'primal-order', name: 'Magician' }] }],
		'one too many': [druid3, { ...druid3, spells: [...druid3.spells, ...picks('druid', 'w8')] }],
		'a spell of another class': [druid3, swapIn(druid3, 'w1', 'p1')],
		'a spell that is too high': [wizard3, swapIn(wizard3, 'w1', 'fireball')],
		'the same spell twice': [druid3, swapIn(druid3, 'w1', 'w2')],
		'a weapon nobody knows': [paladin3, { ...paladin3, options: mastery('paladin', 'Longsword', 'Laser Sword') }],
		'a spell nobody knows': [druid3, swapIn(druid3, 'w1', 'nope')]
	};
	for (const [what, [before, after]] of Object.entries(others)) assert.equal(between(before, after), null, what);
});

test('what was wrong before does not stop a swap', () => {
	const skilled = { ...druid3, skills: ['nature'], spells: [...druid3.spells, ...picks('druid', 'p1')] }; // a skill is open, and one spell too many, from another list
	assert.deepEqual(between(skilled, swapIn(skilled, 'w1', 'w8')), [{ out: ['w1'], in: ['w8'] }]);
	assert.deepEqual(between(skilled, { ...skilled, spells: druid3.spells }), [{ out: ['p1'], in: [] }]);
	assert.equal(between(skilled, { ...skilled, spells: [...skilled.spells, ...picks('druid', 'w8')] }), null, 'one more too many');
	// What the DM allowed covers exactly that, and the page can't add to it.
	const [issue] = checkBuild(skilled, lookup).filter((i) => i.code === 'spell-count');
	const allowed = [{ code: issue.code, message: issue.message, reason: 'A gift' }];
	assert.ok(between({ ...skilled, allowed }, swapIn({ ...skilled, allowed }, 'w1', 'w8')));
	assert.equal(between(druid3, { ...skilled, skills: druid3.skills, allowed }), null);
});

test('a swap is carried into a request, and the rest of the request stays', () => {
	const carry = (before: Build, after: Build, request: Build) => carrySwap(before, after, request, lookup);
	const after = swapIn(druid3, 'w1', 'w8');
	const levelled = withFeat(feat4('war-caster', { asi: { wis: 1 } }), { spells: [...druid4.spells, ...picks('druid', 'c3', 'moonlight')] });
	const carried = carry(druid3, after, levelled);
	assert.deepEqual(change(levelled, carried, 'Druid prepared spells'), [['w1', 'w8']]);
	assert.equal(choices(levelled, carried).length, 1);
	assert.deepEqual(carry(druid3, after, carried), carried, 'once is enough');

	const had = { ...druid4, spells: [...druid4.spells, ...picks('druid', 'w8')] }; // the request had it already
	assert.deepEqual(spellsOf(carry(druid3, after, had), { classId: 'druid' }).filter((id) => id === 'w8' || id === 'w1'), ['w8']);
	const gone = swapIn(druid4, 'w1', 'moonlight'); // the request had already taken w1 out
	assert.deepEqual(spellsOf(carry(druid3, after, gone), { classId: 'druid' }).filter((id) => ['w1', 'w8', 'moonlight'].includes(id)), ['moonlight', 'w8']);

	const other = paladin({ classes: [{ classId: 'fighter', level: 1 }], options: [], spells: [] });
	assert.deepEqual(carry(druid3, after, other), other, 'a class the request no longer has');
	const armed = { ...paladin3, options: mastery('paladin', 'Rapier', 'Javelin') };
	assert.deepEqual(carry(paladin3, armed, { ...paladin3, skills: [] }).options.map((o) => o.name).sort(), ['Javelin', 'Rapier']);
});

test('a wizard swap carries over what is prepared, not what is in the book', () => {
	const after = prepare(wizard3, 'w2', 'w3', 'w4', 'w5', 'w6', 'w7');
	const grown = { ...wizard4, spells: [...wizard4.spells, ...picks('wizard', 'w12').map((p) => ({ ...p, prepared: false }))] };
	const carried = carrySwap(wizard3, after, grown, lookup);
	assert.deepEqual(buildChanges(grown, carried, lookup).choices, [{ label: 'Wizard prepared spells', before: 'w1', after: 'w7' }]);
	const without = { ...grown, spells: grown.spells.filter((p) => p.spellId !== 'w7') };
	assert.ok(!carrySwap(wizard3, after, without, lookup).spells.some((p) => p.spellId === 'w7'), 'the request took it out of the book');
});

test('a swap in words', () => {
	assert.equal(swapText([{ out: ['Barkskin'], in: ['Moonbeam'] }]), 'Moonbeam for Barkskin');
	assert.equal(swapText([{ out: ['A', 'B'], in: ['C', 'D', 'E'] }]), 'C, D and E for A and B');
	assert.equal(swapText([{ out: [], in: ['Moonbeam'] }]), 'added Moonbeam');
	assert.equal(swapText([{ out: ['Barkskin'], in: [] }]), 'took out Barkskin');
	assert.equal(swapText([{ out: ['Bless'], in: ['Heroism'] }, { out: ['Mace'], in: ['Rapier'] }]), 'Heroism for Bless; Rapier for Mace');
	assert.deepEqual([druid3, fighter4, paladin3].map((b) => swapTitle(swapFields(b))), ['Swap spells', 'Swap masteries', 'Swap spells or masteries']);
});
