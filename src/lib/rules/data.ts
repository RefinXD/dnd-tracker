// 2014 5e class mechanics from the SRD 5.1 (game mechanics only, no descriptive text).
import type { Ability, CasterKind, Scores } from './types.ts';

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

export interface ClassRules {
	name: string;
	hitDie: number;
	saves: [Ability, Ability];
	caster: CasterKind;
	castAbility?: Ability;
	subclassLevel: number;
	asiLevels: number[];
	// Multiclass prerequisite: every group must pass; a group passes if any listed score is met.
	multiclass: Partial<Scores>[];
}

const ASI = [4, 8, 12, 16, 19];

export const CLASSES: Record<string, ClassRules> = {
	barbarian: { name: 'Barbarian', hitDie: 12, saves: ['str', 'con'], caster: 'none', subclassLevel: 3, asiLevels: ASI, multiclass: [{ str: 13 }] },
	bard: { name: 'Bard', hitDie: 8, saves: ['dex', 'cha'], caster: 'full', castAbility: 'cha', subclassLevel: 3, asiLevels: ASI, multiclass: [{ cha: 13 }] },
	cleric: { name: 'Cleric', hitDie: 8, saves: ['wis', 'cha'], caster: 'full', castAbility: 'wis', subclassLevel: 1, asiLevels: ASI, multiclass: [{ wis: 13 }] },
	druid: { name: 'Druid', hitDie: 8, saves: ['int', 'wis'], caster: 'full', castAbility: 'wis', subclassLevel: 2, asiLevels: ASI, multiclass: [{ wis: 13 }] },
	fighter: { name: 'Fighter', hitDie: 10, saves: ['str', 'con'], caster: 'none', subclassLevel: 3, asiLevels: [4, 6, 8, 12, 14, 16, 19], multiclass: [{ str: 13, dex: 13 }] },
	monk: { name: 'Monk', hitDie: 8, saves: ['str', 'dex'], caster: 'none', subclassLevel: 3, asiLevels: ASI, multiclass: [{ dex: 13 }, { wis: 13 }] },
	paladin: { name: 'Paladin', hitDie: 10, saves: ['wis', 'cha'], caster: 'half', castAbility: 'cha', subclassLevel: 3, asiLevels: ASI, multiclass: [{ str: 13 }, { cha: 13 }] },
	ranger: { name: 'Ranger', hitDie: 10, saves: ['str', 'dex'], caster: 'half', castAbility: 'wis', subclassLevel: 3, asiLevels: ASI, multiclass: [{ dex: 13 }, { wis: 13 }] },
	rogue: { name: 'Rogue', hitDie: 8, saves: ['dex', 'int'], caster: 'none', subclassLevel: 3, asiLevels: [4, 8, 10, 12, 16, 19], multiclass: [{ dex: 13 }] },
	sorcerer: { name: 'Sorcerer', hitDie: 6, saves: ['con', 'cha'], caster: 'full', castAbility: 'cha', subclassLevel: 1, asiLevels: ASI, multiclass: [{ cha: 13 }] },
	warlock: { name: 'Warlock', hitDie: 8, saves: ['wis', 'cha'], caster: 'pact', castAbility: 'cha', subclassLevel: 1, asiLevels: ASI, multiclass: [{ cha: 13 }] },
	wizard: { name: 'Wizard', hitDie: 6, saves: ['int', 'wis'], caster: 'full', castAbility: 'int', subclassLevel: 2, asiLevels: ASI, multiclass: [{ int: 13 }] }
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
