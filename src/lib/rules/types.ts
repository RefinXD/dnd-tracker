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

export interface FeatPick {
	featId: string;
	from: 'background' | 'species' | 'level' | 'fighting-style';
	classId?: string; // for 'level' and 'fighting-style'
	classLevel?: number; // for 'level': the class level that granted it
	asi?: Partial<Scores>; // the scores this feat raises
	spellList?: string; // Magic Initiate: the class list it uses
}

export interface SpellPick {
	spellId: string;
	// Exactly one of these two:
	classId?: string; // counts towards that class's cantrips and prepared spells
	grantedBy?: string; // from a feat, trait or other feature: an entry id, or a name such as 'Pact of the Tome'
	prepared?: boolean;
}

/** A choice with no numbers of its own: a weapon mastery, an invocation, a Primal Order... */
export interface OptionPick {
	classId: string;
	group: string; // a key of PICK_GROUPS
	name: string;
}

export interface Armor {
	base: number; // e.g. 16 for chain mail
	dexCap: number | null; // null = full Dex, 2 = medium, 0 = heavy
}

export interface Bonuses {
	ac?: number;
	initiative?: number;
	hpPerLevel?: number;
	passive?: Partial<Record<'perception' | 'insight' | 'investigation', number>>;
	saves?: Partial<Record<Ability, number>>;
}

/** A problem the DM accepted. It applies only while the problem reads the same. */
export interface Allowed {
	code: string;
	message: string;
	reason: string;
}

export interface Build {
	version: 2; // 1 was the 2014 rules
	name: string;
	speciesId: string;
	lineageId?: string;
	backgroundId: string;
	abilityMethod: 'point-buy' | 'standard-array' | 'rolled' | 'manual';
	baseScores: Scores;
	backgroundBonuses: Partial<Scores>;
	bonusesIncluded?: boolean; // baseScores already include the background's bonuses, and nobody knows which scores got them
	classes: ClassLevel[]; // first entry = starting class
	hpMethod: 'average' | 'rolled';
	feats: FeatPick[];
	skills: string[]; // skill proficiencies the player chose
	expertise: string[];
	options: OptionPick[];
	spells: SpellPick[];
	armor?: Armor;
	shield?: boolean;
	acOverride?: number; // the AC the DM confirmed; shown instead of the hint
	bonuses?: Bonuses;
	allowed?: Allowed[];
}

/** Skill picks an entry offers. Without `from`, any skill. */
export interface SkillChoice {
	count: number;
	from?: string[];
	orTool?: boolean; // the player may take tools instead, so fewer skills is fine
}

// A content-library entry, as the rules engine needs it.
export interface Entry {
	id: string;
	type:
		| 'class'
		| 'species'
		| 'lineage'
		| 'background'
		| 'feat'
		| 'spell'
		| 'subclass'
		| 'subclass-feature'
		| 'class-feature'
		| 'magic-item'
		| 'equipment';
	name: string;
	parent?: string; // lineage -> species id, subclass feature -> subclass id
	speed?: number; // species: base walking speed in feet
	level?: number; // spell level, or the level a feature arrives
	classes?: string[]; // classes (or 'class:subclassId') that may take it
	prereq?: {
		abilities?: Partial<Scores>; // all must be met
		anyAbility?: Partial<Scores>; // at least one must be met
		minLevel?: number;
		spellcasting?: boolean;
		proficiency?: string;
	};
	featKind?: 'origin' | 'general' | 'fighting-style' | 'epic-boon';
	repeatable?: boolean; // feat: can be taken more than once
	needsLineage?: boolean; // species: the player picks a lineage
	abilityOptions?: Ability[]; // background: the scores its bonuses can go to; missing = any (older books)
	originFeat?: { id: string; spellList?: string }; // background: its feat; missing = the player picks one
	originFeats?: number; // species: origin feats the player picks
	skillChoice?: SkillChoice;
	spells?: GrantedSpell[]; // always prepared, by class level (subclass) or character level (everything else)
	effects?: Effects;
}

export interface GrantedSpell {
	level: number;
	spellId: string;
	swap?: boolean; // a cantrip the player can replace (high elf)
}

/** Numbers an entry adds to the sheet. */
export interface Effects {
	abilities?: Partial<Scores>; // fixed increases
	caster?: CasterKind; // for subclasses like Eldritch Knight ('third')
	castAbility?: Ability;
	ac?: number;
	unarmoredAbility?: Ability; // subclass: without armor, AC is 10 + Dexterity + this
	initiative?: number;
	initiativeProficiency?: boolean; // Alert
	hpPerLevel?: number; // per class level on a subclass, per character level on everything else
	speed?: number; // added to the species' speed
	saves?: Partial<Scores>;
	skills?: Record<string, number>; // skill -> bonus
	passive?: Bonuses['passive'];
	saveProficiencies?: Ability[];
	skillProficiencies?: string[];
	savant?: boolean; // wizard subclass: free spells for the spellbook
}

export type Lookup = (id: string) => Entry | undefined;

export interface Issue {
	code: string;
	message: string;
	path?: string;
	severity?: 'error' | 'warning';
	missing?: boolean; // a choice nobody has made yet, rather than a broken rule
	allowed?: string; // why the DM accepted it
}
