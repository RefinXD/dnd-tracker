// What each entry type is called and which fields it has. Shared by the form (browser) and its checks (server).
import type { ActionKind, ArmorKind, Entry } from '../rules/types.ts';

export type EntryType = Entry['type'];

export const TYPE_LABELS: Record<EntryType, string> = {
	class: 'Class',
	'class-feature': 'Class feature',
	subclass: 'Subclass',
	'subclass-feature': 'Subclass feature',
	species: 'Species',
	lineage: 'Lineage',
	background: 'Background',
	feat: 'Feat',
	spell: 'Spell',
	equipment: 'Equipment',
	'magic-item': 'Magic item',
	'class-option': 'Class option'
};
export const TYPES = Object.keys(TYPE_LABELS) as EntryType[];
export const isType = (t: unknown): t is EntryType => typeof t === 'string' && Object.hasOwn(TYPE_LABELS, t);

export type FieldGroup =
	| 'spell' // level, class lists, school, casting time...
	| 'class' // one class
	| 'featureLevel'
	| 'parentSpecies'
	| 'parentSubclass'
	| 'prereq'
	| 'speed'
	| 'background' // ability scores and origin feat
	| 'originFeats' // how many origin feats the player picks
	| 'featKind'
	| 'skillChoice' // skills the player picks
	| 'spells' // always prepared
	| 'abilities' // fixed ability score increases
	| 'feat-choices' // scores, skills, spells and so on that a feat lets the player pick
	| 'effects'
	| 'caster'
	| 'item' // category, cost, weight
	| 'gear' // what it is as a weapon, armor or shield
	| 'action' // the kind of action it takes on a turn
	| 'itemActions' // the same for an item, which can have several
	| 'magic' // rarity, attunement
	| 'option'; // class option: its kind, what it needs, what the DM checks

/** Types that can be added in the app. Classes come only from the seed: their mechanics are code (CLASSES). */
export const FIELDS: Partial<Record<EntryType, FieldGroup[]>> = {
	spell: ['spell'],
	feat: ['featKind', 'prereq', 'abilities', 'feat-choices', 'spells', 'skillChoice', 'effects', 'action'],
	subclass: ['class', 'caster', 'spells', 'skillChoice', 'effects'],
	'subclass-feature': ['parentSubclass', 'featureLevel', 'action'],
	'class-feature': ['class', 'featureLevel', 'action'],
	'class-option': ['option'],
	species: ['speed', 'originFeats', 'spells', 'skillChoice', 'effects'],
	lineage: ['parentSpecies', 'spells', 'effects'],
	background: ['background', 'skillChoice', 'effects'],
	'magic-item': ['item', 'gear', 'magic', 'effects', 'itemActions'],
	equipment: ['item', 'gear', 'itemActions']
};
export const MAX_ACTIONS = 6; // of one item
export const isItem = (type: EntryType) => type === 'equipment' || type === 'magic-item';
export const ADDABLE = Object.keys(FIELDS) as EntryType[];

export const SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'];
/** Where the seeded entries come from. */
export const SRD_SOURCE = 'SRD 5.2';
export const FEAT_KINDS: Record<NonNullable<Entry['featKind']>, string> = { origin: 'Origin feat', general: 'General feat', 'fighting-style': 'Fighting Style feat', 'epic-boon': 'Epic Boon feat' };
/** The class each kind of class option belongs to. */
export const OPTION_CLASS: Record<NonNullable<Entry['group']>, string> = { invocation: 'warlock', metamagic: 'sorcerer' };
/** How many spells a feat can let the player pick. */
export const SPELL_PICKS = ['1', '2', '3', '4', '5', '6', 'proficiency'];
export const WEAPON_KINDS = { simple: 'Simple', martial: 'Martial' };
export const WEAPON_PROPERTIES = ['ammunition', 'finesse', 'heavy', 'light', 'loading', 'reach', 'thrown', 'two-handed', 'versatile'];
export const MASTERIES = ['Cleave', 'Graze', 'Nick', 'Push', 'Sap', 'Slow', 'Topple', 'Vex'];
export const ACTION_KINDS: Record<ActionKind, string> = { action: 'Action', bonus: 'Bonus action', reaction: 'Reaction' };
export const ARMOR_KINDS: Record<ArmorKind, string> = { light: 'Light armor', medium: 'Medium armor', heavy: 'Heavy armor', shield: 'Shields' };
export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact', 'Varies'];

export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
export const spellLevel = (n: number) => (n === 0 ? 'Cantrip' : `${ordinal(n)} level`);
export const skillName = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** A form's values by field name. Every field can hold several values, as in a real form post. */
export type FormValues = Record<string, string[]>;
