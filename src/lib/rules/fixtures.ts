// Made-up library entries and characters for the tests of the rules and the builder.
import { makeLookup } from './index.ts';
import type { Ability, Build, Entry, Scores, SpellPick } from './types.ts';

export const spell = (id: string, level: number, ...classes: string[]): Entry => ({ id, type: 'spell', name: id, level, classes });
export const general = (id: string, name: string, more: Partial<Entry> = {}): Entry => ({ id, type: 'feat', name, featKind: 'general', ...more });
export const weapon = (id: string, name: string, weapon: NonNullable<Entry['weapon']>): Entry => ({ id, type: 'equipment', name, weapon });
export const invocation = (id: string, name: string, more: Partial<Entry> = {}): Entry => ({ id, type: 'class-option', name, group: 'invocation', classes: ['warlock'], ...more });
const ALL: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const entries: Entry[] = [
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
export const lookup = makeLookup(entries);
export const s = (str: number, dex: number, con: number, int: number, wis: number, cha: number): Scores => ({ str, dex, con, int, wis, cha });
export const picks = (classId: string, ...ids: string[]): SpellPick[] => ids.map((spellId) => ({ classId, spellId, prepared: true }));
export const initiate = (list: string, ...ids: string[]): SpellPick[] => ids.map((spellId) => ({ spellId, grantedBy: `magic-initiate:${list}`, prepared: true }));
/** A complete, legal level 3 wizard. */
export function wizard(over: Partial<Build> = {}): Build {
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

export function paladin(over: Partial<Build> = {}): Build {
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
