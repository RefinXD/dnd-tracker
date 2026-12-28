// Shared types for the rules engine. Type-only syntax so Node can run it with --experimental-strip-types.

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type Scores = Record<Ability, number>;

export type CasterKind = 'full' | 'half' | 'third' | 'pact' | 'none';

export interface ClassLevel {
	classId: string; // e.g. 'wizard'
	level: number; // levels taken in this class
	subclassId?: string; // entry id of the subclass
	hpRolls?: number[]; // hpRolls[i] = hit die roll for level i+1 in this class (ignored for character level 1)
}

export interface LevelChoice {
	classId: string;
	classLevel: number; // the class level that granted the ASI
	kind: 'asi' | 'feat';
	asi?: Partial<Scores>; // +2 to one or +1 to two
	featId?: string;
}

export interface SpellPick {
	classId: string;
	spellId: string;
	prepared?: boolean;
}

export interface Armor {
	base: number; // e.g. 16 for chain mail
	dexCap: number | null; // null = full Dex, 2 = medium, 0 = heavy
}

export interface Bonuses {
	ac?: number;
	initiative?: number;
	hpPerLevel?: number; // Tough, hill dwarf
	passive?: Partial<Record<'perception' | 'insight' | 'investigation', number>>;
	saves?: Partial<Record<Ability, number>>;
}

export interface Build {
	version: 1;
	name: string;
	raceId: string;
	subraceId?: string;
	backgroundId: string;
	abilityMethod: 'point-buy' | 'standard-array' | 'rolled' | 'manual';
	baseScores: Scores;
	racialBonuses: Partial<Scores>;
	customOrigin: boolean; // Tasha's custom origin
	classes: ClassLevel[]; // first entry = starting class
	hpMethod: 'average' | 'rolled';
	choices: LevelChoice[];
	skills: string[]; // skill proficiencies
	expertise: string[];
	spells: SpellPick[];
	armor?: Armor;
	shield?: boolean;
	acOverride?: number; // the AC the DM confirmed; shown instead of the hint
	bonuses?: Bonuses;
}

// A content-library entry, as the rules engine needs it.
export interface Entry {
	id: string;
	type:
		| 'class'
		| 'race'
		| 'subrace'
		| 'background'
		| 'feat'
		| 'spell'
		| 'subclass'
		| 'subclass-feature'
		| 'class-feature'
		| 'magic-item'
		| 'equipment';
	name: string;
	parent?: string; // subrace -> race id, subclass feature -> subclass id
	speed?: number; // race: base walking speed in feet
	level?: number; // spell level, or the level a feature arrives
	classes?: string[]; // classes (or 'class:subclassId') that may take it
	prereq?: {
		abilities?: Partial<Scores>; // all must be met
		anyAbility?: Partial<Scores>; // at least one must be met
		minLevel?: number;
		spellcasting?: boolean;
		proficiency?: string;
	};
	effects?: Effects;
}

/** Numbers an entry adds to the sheet. */
export interface Effects {
	abilities?: Partial<Scores>; // fixed increases, e.g. Resilient handled as a choice instead
	abilityBonuses?: Partial<Scores>; // racial bonuses for race/subrace entries
	caster?: CasterKind; // for subclasses like Eldritch Knight ('third')
	castAbility?: Ability;
	ac?: number;
	initiative?: number;
	hpPerLevel?: number; // Tough, hill dwarf
	speed?: number; // added to the race's speed
	saves?: Partial<Scores>;
	skills?: Record<string, number>; // skill -> bonus
	passive?: Bonuses['passive'];
	saveProficiencies?: Ability[];
	skillProficiencies?: string[];
}

export type Lookup = (id: string) => Entry | undefined;

export interface Issue {
	code: string;
	message: string;
	path?: string;
	severity?: 'error' | 'warning';
}
