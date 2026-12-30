// 2024 5e class mechanics from the SRD 5.2.1 (game mechanics only, no descriptive text). Taken from the published
// text: the open JSON the seed uses has errors in the druid, wizard and rogue tables.
import type { Ability, ArmorKind, CasterKind, Entry, GrantedSpell, Scores, Weapon } from './types.ts';

export const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const ABILITY_NAMES: Record<Ability, string> = {
	str: 'Strength',
	dex: 'Dexterity',
	con: 'Constitution',
	int: 'Intelligence',
	wis: 'Wisdom',
	cha: 'Charisma'
};

export const SKILLS: Record<string, Ability> = {
	acrobatics: 'dex',
	'animal-handling': 'wis',
	arcana: 'int',
	athletics: 'str',
	deception: 'cha',
	history: 'int',
	insight: 'wis',
	intimidation: 'cha',
	investigation: 'int',
	medicine: 'wis',
	nature: 'int',
	perception: 'wis',
	performance: 'cha',
	persuasion: 'cha',
	religion: 'int',
	'sleight-of-hand': 'dex',
	stealth: 'dex',
	survival: 'wis'
};

/** Skills to pick; without `from`, any skill. */
export interface SkillPicks {
	count: number;
	from?: string[];
}

export interface ClassRules {
	name: string;
	hitDie: number;
	saves: [Ability, Ability]; // as the starting class
	laterSaves?: { level: number; saves: Ability[] }; // in any class of the character
	caster: CasterKind;
	castAbility?: Ability;
	asiLevels: number[];
	// Multiclass prerequisite: every group must pass; a group passes if any listed score is met.
	multiclass: Partial<Scores>[];
	skills: SkillPicks; // as the starting class
	multiclassSkills?: SkillPicks; // when added later
	laterSkills?: SkillPicks & { level: number };
	cantrips?: number[]; // by class level, index 0 = level 1
	prepared?: number[];
	expertise?: (SkillPicks & { level: number })[];
	fightingStyleLevel?: number;
	armor: ArmorKind[]; // trained with, as the starting class
	multiclassArmor: ArmorKind[]; // and when added later
	martial?: 'all' | 'light' | 'finesse or light'; // martial weapons, as the starting class; everyone knows simple ones
	multiclassMartial?: boolean; // the same when added later
	picks?: Record<string, number[]>; // PICK_GROUPS key -> how many, by class level
	spells?: GrantedSpell[]; // always prepared
	unarmored?: { ability: Ability; shield: boolean }; // AC without armor: 10 + Dexterity + ability
	speed?: { bonus: number[]; needs: 'no-armor' | 'no-heavy-armor' };
	capstone?: { by: Partial<Scores>; max: number }; // at level 20, on top of everything else
}

/** Every class picks its subclass at this level. */
export const SUBCLASS_LEVEL = 3;
/** Subclasses that give one more Fighting Style feat, by entry id, and the class level it comes at. */
export const SUBCLASS_STYLES: Record<string, number> = { champion: 7 };
export const ASI_FEAT = 'ability-score-improvement';
export const MAGIC_INITIATE = 'magic-initiate';
export const MAGIC_INITIATE_LISTS = ['cleric', 'druid', 'wizard'];

/** Choices that are stored by name, with how to say one and several. */
export const PICK_GROUPS: Record<string, [string, string]> = {
	'weapon-mastery': ['weapon mastery', 'weapon masteries'],
	invocation: ['Eldritch Invocation', 'Eldritch Invocations'],
	metamagic: ['Metamagic option', 'Metamagic options'],
	'primal-order': ['Primal Order', 'Primal Orders'],
	'divine-order': ['Divine Order', 'Divine Orders']
};

/** Groups with the same few choices for everyone, so they aren't library entries. */
export const FIXED_OPTIONS: Record<string, string[]> = { 'primal-order': ['Magician', 'Warden'], 'divine-order': ['Protector', 'Thaumaturge'] };

/** Whether a class with weapon masteries can pick this weapon: the ones it is proficient with, and only melee for a barbarian. */
export function canMaster(classId: string, weapon: Weapon): boolean {
	if (classId === 'barbarian') return !weapon.ranged;
	if (classId === 'rogue') return weapon.kind === 'simple' || weapon.properties.some((p) => p === 'finesse' || p === 'light');
	return true;
}

/** Options that give one more cantrip, and add Wisdom (at least 1) to two skills. */
export const ORDER_SKILLS: Record<string, string[]> = { Magician: ['arcana', 'nature'], Thaumaturge: ['arcana', 'religion'] };
/** Options that give training with this armor and all martial weapons. */
export const ORDER_TRAINING: Record<string, ArmorKind> = { Protector: 'heavy', Warden: 'medium' };

const reaches = (e: Entry, feet: number) => parseInt(e.cantrip?.range ?? e.range ?? '') >= feet;
/** Invocations that improve one warlock cantrip that deals damage, by entry id, and which cantrips they can improve. */
export const CANTRIP_INVOCATIONS: Record<string, (cantrip: Entry) => boolean> = {
	'option-agonizing-blast': (e) => !!e.cantrip,
	'option-eldritch-spear': (e) => !!e.cantrip && reaches(e, 10),
	'option-repelling-blast': (e) => e.cantrip?.roll === 'attack'
};

/** A value for each class level: from([1, 2], [4, 3]) is 2 for levels 1 to 3 and 3 from level 4. */
const from = (...steps: [number, number][]) => Array.from({ length: 20 }, (_, i) => steps.filter(([level]) => level <= i + 1).at(-1)?.[1] ?? 0);

const ASI = [4, 8, 12, 16, 19];
const FULL = [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22];
const HALF = [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15];
const TWO = from([1, 2]);
const LIGHT_MEDIUM_SHIELD: ArmorKind[] = ['light', 'medium', 'shield'];
const BARBARIAN_SKILLS = ['animal-handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'];

export const CLASSES: Record<string, ClassRules> = {
	barbarian: {
		name: 'Barbarian', hitDie: 12, saves: ['str', 'con'], caster: 'none', asiLevels: ASI, multiclass: [{ str: 13 }],
		armor: LIGHT_MEDIUM_SHIELD, multiclassArmor: ['shield'], martial: 'all', multiclassMartial: true,
		skills: { count: 2, from: BARBARIAN_SKILLS }, laterSkills: { level: 3, count: 1, from: BARBARIAN_SKILLS },
		capstone: { by: { str: 4, con: 4 }, max: 25 },
		picks: { 'weapon-mastery': from([1, 2], [4, 3], [10, 4]) },
		unarmored: { ability: 'con', shield: true },
		speed: { bonus: from([5, 10]), needs: 'no-heavy-armor' }
	},
	bard: {
		name: 'Bard', hitDie: 8, saves: ['dex', 'cha'], caster: 'full', castAbility: 'cha', asiLevels: ASI, multiclass: [{ cha: 13 }],
		armor: ['light'], multiclassArmor: ['light'],
		skills: { count: 3 }, multiclassSkills: { count: 1 },
		cantrips: from([1, 2], [4, 3], [10, 4]), prepared: FULL,
		expertise: [{ level: 2, count: 2 }, { level: 9, count: 2 }],
		spells: [{ level: 20, spellId: 'power-word-heal' }, { level: 20, spellId: 'power-word-kill' }]
	},
	cleric: {
		name: 'Cleric', hitDie: 8, saves: ['wis', 'cha'], caster: 'full', castAbility: 'wis', asiLevels: ASI, multiclass: [{ wis: 13 }],
		armor: LIGHT_MEDIUM_SHIELD, multiclassArmor: LIGHT_MEDIUM_SHIELD,
		skills: { count: 2, from: ['history', 'insight', 'medicine', 'persuasion', 'religion'] },
		cantrips: from([1, 3], [4, 4], [10, 5]), prepared: FULL,
		picks: { 'divine-order': from([1, 1]) }
	},
	druid: {
		name: 'Druid', hitDie: 8, saves: ['int', 'wis'], caster: 'full', castAbility: 'wis', asiLevels: ASI, multiclass: [{ wis: 13 }],
		armor: ['light', 'shield'], multiclassArmor: ['light', 'shield'],
		skills: { count: 2, from: ['animal-handling', 'arcana', 'insight', 'medicine', 'nature', 'perception', 'religion', 'survival'] },
		cantrips: from([1, 2], [4, 3], [10, 4]), prepared: FULL,
		picks: { 'primal-order': from([1, 1]) },
		spells: [{ level: 1, spellId: 'speak-with-animals' }]
	},
	fighter: {
		name: 'Fighter', hitDie: 10, saves: ['str', 'con'], caster: 'none', asiLevels: [4, 6, 8, 12, 14, 16, 19], multiclass: [{ str: 13, dex: 13 }],
		armor: ['heavy', ...LIGHT_MEDIUM_SHIELD], multiclassArmor: LIGHT_MEDIUM_SHIELD, martial: 'all', multiclassMartial: true,
		skills: { count: 2, from: ['acrobatics', 'animal-handling', 'athletics', 'history', 'insight', 'intimidation', 'persuasion', 'perception', 'survival'] },
		fightingStyleLevel: 1,
		picks: { 'weapon-mastery': from([1, 3], [4, 4], [10, 5], [16, 6]) }
	},
	monk: {
		name: 'Monk', hitDie: 8, saves: ['str', 'dex'], caster: 'none', asiLevels: ASI, multiclass: [{ dex: 13 }, { wis: 13 }],
		armor: [], multiclassArmor: [], martial: 'light',
		laterSaves: { level: 14, saves: ABILITIES }, capstone: { by: { dex: 4, wis: 4 }, max: 25 },
		skills: { count: 2, from: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'] },
		unarmored: { ability: 'wis', shield: false },
		speed: { bonus: from([2, 10], [6, 15], [10, 20], [14, 25], [18, 30]), needs: 'no-armor' }
	},
	paladin: {
		name: 'Paladin', hitDie: 10, saves: ['wis', 'cha'], caster: 'half', castAbility: 'cha', asiLevels: ASI, multiclass: [{ str: 13 }, { cha: 13 }],
		armor: ['heavy', ...LIGHT_MEDIUM_SHIELD], multiclassArmor: LIGHT_MEDIUM_SHIELD, martial: 'all', multiclassMartial: true,
		skills: { count: 2, from: ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'] },
		prepared: HALF, fightingStyleLevel: 2,
		picks: { 'weapon-mastery': TWO },
		spells: [{ level: 2, spellId: 'divine-smite' }, { level: 5, spellId: 'find-steed' }]
	},
	ranger: {
		name: 'Ranger', hitDie: 10, saves: ['str', 'dex'], caster: 'half', castAbility: 'wis', asiLevels: ASI, multiclass: [{ dex: 13 }, { wis: 13 }],
		armor: LIGHT_MEDIUM_SHIELD, multiclassArmor: LIGHT_MEDIUM_SHIELD, martial: 'all', multiclassMartial: true,
		skills: { count: 3, from: ['animal-handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'] },
		multiclassSkills: { count: 1, from: ['animal-handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'] },
		prepared: HALF, fightingStyleLevel: 2,
		expertise: [{ level: 2, count: 1 }, { level: 9, count: 2 }],
		picks: { 'weapon-mastery': TWO },
		spells: [{ level: 1, spellId: 'hunters-mark' }],
		speed: { bonus: from([6, 10]), needs: 'no-heavy-armor' }
	},
	rogue: {
		name: 'Rogue', hitDie: 8, saves: ['dex', 'int'], caster: 'none', asiLevels: [4, 8, 10, 12, 16, 19], multiclass: [{ dex: 13 }],
		armor: ['light'], multiclassArmor: ['light'], martial: 'finesse or light',
		laterSaves: { level: 15, saves: ['wis', 'cha'] },
		skills: { count: 4, from: ['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation', 'perception', 'persuasion', 'sleight-of-hand', 'stealth'] },
		multiclassSkills: { count: 1, from: ['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation', 'perception', 'persuasion', 'sleight-of-hand', 'stealth'] },
		expertise: [{ level: 1, count: 2 }, { level: 6, count: 2 }],
		picks: { 'weapon-mastery': TWO }
	},
	sorcerer: {
		name: 'Sorcerer', hitDie: 6, saves: ['con', 'cha'], caster: 'full', castAbility: 'cha', asiLevels: ASI, multiclass: [{ cha: 13 }],
		armor: [], multiclassArmor: [],
		skills: { count: 2, from: ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'] },
		cantrips: from([1, 4], [4, 5], [10, 6]), prepared: [2, 4, ...FULL.slice(2)],
		picks: { metamagic: from([2, 2], [10, 4], [17, 6]) }
	},
	warlock: {
		name: 'Warlock', hitDie: 8, saves: ['wis', 'cha'], caster: 'pact', castAbility: 'cha', asiLevels: ASI, multiclass: [{ cha: 13 }],
		armor: ['light'], multiclassArmor: ['light'],
		skills: { count: 2, from: ['arcana', 'deception', 'history', 'intimidation', 'investigation', 'nature', 'religion'] },
		cantrips: from([1, 2], [4, 3], [10, 4]), prepared: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
		picks: { invocation: [1, 3, 3, 3, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10, 10] },
		spells: [{ level: 9, spellId: 'contact-other-plane' }]
	},
	wizard: {
		name: 'Wizard', hitDie: 6, saves: ['int', 'wis'], caster: 'full', castAbility: 'int', asiLevels: ASI, multiclass: [{ int: 13 }],
		armor: [], multiclassArmor: [],
		skills: { count: 2, from: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'nature', 'religion'] },
		cantrips: from([1, 3], [4, 4], [10, 5]), prepared: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25],
		expertise: [{ level: 2, count: 1, from: ['arcana', 'history', 'investigation', 'medicine', 'nature', 'religion'] }]
	}
};

// Spell slots by caster level (index 0 = caster level 1), levels 1st..9th.
export const FULL_SLOTS: number[][] = [
	[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
	[4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
	[4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1],
	[4, 3, 3, 3, 3, 2, 2, 1, 1]
];

// Warlock Pact Magic by warlock level: [slots, slot level].
export const PACT_SLOTS: [number, number][] = [
	[1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5],
	[3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5]
];

export const POINT_BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
