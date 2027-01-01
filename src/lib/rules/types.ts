// Shared types for the rules engine. Type-only syntax so Node can run it with --experimental-strip-types.

import type { Trait } from '../library/spells.ts';

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type Scores = Record<Ability, number>;

export type CasterKind = 'full' | 'half' | 'third' | 'pact' | 'none';

export interface ClassLevel {
	classId: string; // e.g. 'wizard'
	level: number; // levels taken in this class
	subclassId?: string; // entry id of the subclass
	hpRolls?: (number | null)[]; // hpRolls[i] = hit die roll for level i+1 in this class (ignored for character level 1); null: not entered, counts as the average
}

export interface FeatPick {
	featId: string;
	from: 'background' | 'species' | 'level' | 'fighting-style';
	classId?: string; // for 'level' and 'fighting-style'
	classLevel?: number; // for 'level': the class level that granted it
	asi?: Partial<Scores>; // the scores this feat raises
	spellList?: string; // Magic Initiate: the class list it uses
	skill?: string; // from the feat's `skillOrExpertise`
	mastery?: string; // the weapon a `weaponMastery` feat is for, by name
	detail?: string; // the answer to the feat's `asks`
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
	strength?: number; // a lower Strength costs 10 feet of speed
}

/** What a character can be trained with. */
export type ArmorKind = 'light' | 'medium' | 'heavy' | 'shield';

export interface Weapon {
	kind: 'simple' | 'martial';
	ranged: boolean;
	properties: string[]; // lower case, such as 'finesse' and 'two-handed'
	mastery: string; // its mastery property, such as 'Sap'
	damage?: { dice: string; type: string; twoHands?: string }; // '1d8', 'slashing', '1d10'; homebrew may lack it
	range?: [number, number]; // in feet, for ranged and thrown weapons: normal and long
}

/** What using something takes on a turn. */
export type ActionKind = 'action' | 'bonus' | 'reaction';

export interface ActionTag {
	kind: ActionKind;
	name?: string; // when it isn't the entry's own
	level?: number; // species: the character level it comes at
	text?: string; // items: what it does, in one line of our own
}

/** A cantrip that deals damage, with its dice at level 1. */
export interface DamageCantrip {
	dice: string;
	type: string;
	roll: 'attack' | Ability; // an ability: the target makes this saving throw
	beams?: boolean; // higher levels give more attacks, not more dice (Eldritch Blast)
	range?: string; // when it isn't the spell's own (Produce Flame)
}

/** Something a character carries. The list is kept beside the build, never in it. */
export interface Item {
	id: string;
	entryId?: string; // its library entry; without one it's only a name
	name: string;
	count: number;
	inUse?: boolean; // armor and shields: worn; weapons: in use
	bonus?: 1 | 2 | 3; // weapons, armor and shields
	actsAs?: string; // the weapon, armor or shield a magic item is, by entry id
}

export interface Bonuses {
	ac?: number;
	initiative?: number;
	hpPerLevel?: number;
	passive?: Partial<Record<'perception' | 'insight' | 'investigation', number>>;
	saves?: Partial<Record<Ability, number>>;
	weapons?: string[]; // entry ids of weapons the DM says they are trained with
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
	armor?: Armor; // what the import said is worn. Sheets go by the equipment list, see `wear`
	shield?: boolean;
	bonuses?: Bonuses;
	allowed?: Allowed[];
}

/** A build with what is worn now put on, as `wear` gives it. Only for calculating: it's never saved. */
export interface Worn extends Build {
	armorName?: string;
	armorBonus?: number; // from the item, on top of `armor.base`
	shieldBonus?: number;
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
		| 'equipment'
		| 'class-option';
	name: string;
	parent?: string; // lineage -> species id, subclass feature -> subclass id
	speed?: number; // species: base walking speed in feet
	level?: number; // spell level, the level a feature arrives, or the class level a class option needs
	classes?: string[]; // classes (or 'class:subclassId') that may take it
	prereq?: {
		abilities?: Partial<Scores>; // all must be met
		anyAbility?: Partial<Scores>; // at least one must be met
		minLevel?: number;
		spellcasting?: boolean;
		proficiency?: string;
	};
	featKind?: 'origin' | 'general' | 'fighting-style' | 'epic-boon';
	repeatable?: boolean; // feat, class option: can be taken more than once
	needsLineage?: boolean; // species: the player picks a lineage
	abilityOptions?: Ability[]; // background: the scores its bonuses can go to; missing = any (older books)
	originFeat?: { id: string; spellList?: string }; // background: its feat; missing = the player picks one
	originFeats?: number; // species: origin feats the player picks
	skillChoice?: SkillChoice;
	raises?: Ability[]; // feat: the scores its +1 can go to; epic boons without it: any score
	saveFromRaise?: boolean; // feat: proficiency in saving throws with the raised score
	expertiseChoice?: SkillChoice; // feat: expertise in skills the character is proficient in
	skillOrExpertise?: string[]; // feat: one of these: proficiency, or expertise if already proficient
	spellChoice?: SpellChoice; // feat: spells the player picks, stored with the feat's id in `grantedBy`
	weaponMastery?: boolean; // feat: one more weapon mastery
	asks?: string; // feat: a label for a choice the app only writes down, such as 'Damage type'
	school?: string; // spell
	ritual?: boolean; // spell
	concentration?: boolean; // spell
	castingTime?: string; // spell: 'Action', 'Bonus Action', 'Reaction, which you take when...', '1 minute'
	range?: string; // spell
	cantrip?: DamageCantrip; // spell
	traits?: Trait[]; // spell: what it's good for
	damageTypes?: string[]; // spell with the trait 'damage'
	group?: 'invocation' | 'metamagic'; // class option
	needs?: string; // class option: entry id of another option
	reminder?: string; // class option: a prerequisite the DM checks
	weapon?: Weapon; // equipment, magic item
	armor?: Armor; // equipment, magic item
	shield?: boolean; // equipment, magic item
	actions?: ActionTag[]; // class and subclass feature, feat, species, lineage, magic item: how it's used on a turn
	spells?: GrantedSpell[]; // always prepared, by class level (subclass) or character level (everything else)
	effects?: Effects;
}

/** Spells a feat lets the player pick. */
export interface SpellChoice {
	count: number | 'proficiency'; // 'proficiency': as many as the proficiency bonus
	level: number;
	schools?: string[];
	ritual?: boolean;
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
	acInArmor?: number; // only while wearing armor (Defense)
	mediumDexCap?: number; // the most Dexterity that counts in medium armor (Medium Armor Master)
	training?: ArmorKind[];
	martial?: boolean; // proficiency with all martial weapons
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
	pick?: string; // the pick it is about: its list and place in the build, such as 'feats.2'
	severity?: 'error' | 'warning';
	missing?: boolean; // a choice nobody has made yet, rather than a broken rule
	allowed?: string; // why the DM accepted it
}
