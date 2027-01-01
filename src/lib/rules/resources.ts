// What a character can use a limited number of times, and what a rest gives back. A long rest always gives back everything.
// Numbers from the 2024 class tables. Pure functions of a Build plus the content library. Tested in ./resources.test.ts.
import type { Act } from './actions.ts';
import { entriesOf, finalScores, modsOf, proficiencyBonus, totalLevel } from './calc.ts';
import { CLASSES, MAGIC_INITIATE } from './data.ts';
import type { Ability, ActionKind, Build, Lookup } from './types.ts';

export interface Resource {
	id: string;
	name: string;
	max: number;
	short?: 'all' | 'one'; // what a short rest gives back
	pool?: boolean; // points to spend several of at once
	from?: string; // what gives it, when the name doesn't say
	entryId?: string; // the entry it belongs to, or
	spellId?: string; // the spell it casts without a slot
}

interface Use {
	id: string; // the entry id of the feature
	name: string;
	max: [level: number, count: number][] | Ability | 'proficiency' | 'level'; // an ability counts for at least 1
	level?: number; // the class level it comes at, when `max` doesn't say
	times?: number; // 'level': points for each level
	short?: 'all' | 'one';
	shortFrom?: number; // the class level its `short` starts at
	pool?: boolean;
	spellId?: string;
}

const once = (level: number): [number, number][] => [[level, 1]];

const CLASS_USES: Record<string, Use[]> = {
	barbarian: [
		{ id: 'feature-barbarian-rage', name: 'Rage', max: [[1, 2], [3, 3], [6, 4], [12, 5], [17, 6]], short: 'one' },
		{ id: 'feature-barbarian-persistent-rage', name: 'Persistent Rage', max: once(15) }
	],
	bard: [{ id: 'feature-bard-bardic-inspiration', name: 'Bardic Inspiration', max: 'cha', short: 'all', shortFrom: 5 }],
	cleric: [
		{ id: 'feature-cleric-channel-divinity', name: 'Channel Divinity', max: [[2, 2], [6, 3], [18, 4]], short: 'one' },
		{ id: 'feature-cleric-divine-intervention', name: 'Divine Intervention', max: once(10) }
	],
	druid: [
		{ id: 'feature-druid-wild-shape', name: 'Wild Shape', max: [[2, 2], [6, 3], [17, 4]], short: 'one' },
		{ id: 'feature-druid-wild-resurgence', name: 'Wild Resurgence', max: once(5) },
		{ id: 'feature-druid-archdruid', name: 'Nature Magician', max: once(20) }
	],
	fighter: [
		{ id: 'feature-fighter-second-wind', name: 'Second Wind', max: [[1, 2], [4, 3], [10, 4]], short: 'one' },
		{ id: 'feature-fighter-action-surge', name: 'Action Surge', max: [[2, 1], [17, 2]], short: 'all' },
		{ id: 'feature-fighter-indomitable', name: 'Indomitable', max: [[9, 1], [13, 2], [17, 3]] }
	],
	monk: [
		{ id: 'feature-monk-monks-focus', name: 'Focus Points', max: 'level', level: 2, short: 'all', pool: true },
		{ id: 'feature-monk-uncanny-metabolism', name: 'Uncanny Metabolism', max: once(2) }
	],
	paladin: [
		{ id: 'feature-paladin-lay-on-hands', name: 'Lay on Hands', max: 'level', times: 5, pool: true },
		{ id: 'feature-paladin-paladins-smite', name: "Paladin's Smite", max: once(2), spellId: 'divine-smite' },
		{ id: 'feature-paladin-channel-divinity', name: 'Channel Divinity', max: [[3, 2], [11, 3]], short: 'one' },
		{ id: 'feature-paladin-faithful-steed', name: 'Faithful Steed', max: once(5), spellId: 'find-steed' }
	],
	ranger: [
		{ id: 'feature-ranger-favored-enemy', name: 'Favored Enemy', max: [[1, 2], [5, 3], [9, 4], [13, 5], [17, 6]], spellId: 'hunters-mark' },
		{ id: 'feature-ranger-tireless', name: 'Tireless', max: 'wis', level: 10 },
		{ id: 'feature-ranger-natures-veil', name: "Nature's Veil", max: 'wis', level: 14 }
	],
	rogue: [{ id: 'feature-rogue-stroke-of-luck', name: 'Stroke of Luck', max: once(20), short: 'all' }],
	sorcerer: [
		{ id: 'feature-sorcerer-innate-sorcery', name: 'Innate Sorcery', max: [[1, 2]] },
		{ id: 'feature-sorcerer-font-of-magic', name: 'Sorcery Points', max: 'level', level: 2, pool: true },
		{ id: 'feature-sorcerer-sorcerous-restoration', name: 'Sorcerous Restoration', max: once(5) }
	],
	warlock: [
		{ id: 'feature-warlock-magical-cunning', name: 'Magical Cunning', max: once(2) },
		{ id: 'feature-warlock-contact-patron', name: 'Contact Patron', max: once(9), spellId: 'contact-other-plane' },
		...([[11, 6], [13, 7], [15, 8], [17, 9]] as const).map(([level, spell]) => ({ id: `feature-warlock-mystic-arcanum:${spell}`, name: `Mystic Arcanum, ${spell}th level`, max: once(level) }))
	],
	wizard: [
		{ id: 'feature-wizard-arcane-recovery', name: 'Arcane Recovery', max: once(1) },
		{ id: 'feature-wizard-signature-spells', name: 'Signature Spells', max: [[20, 2]], short: 'all' }
	]
};

const SUBCLASS_USES: Record<string, Use[]> = {
	'path-of-the-berserker': [{ id: 'feature-berserker-intimidating-presence', name: 'Intimidating Presence', max: once(14) }],
	'circle-of-the-land': [
		{ id: 'feature-land-natural-recovery', name: 'Natural Recovery, a free spell', max: once(6) },
		{ id: 'feature-land-natural-recovery:slots', name: 'Natural Recovery, spell slots', max: once(6) }
	],
	'warrior-of-the-open-hand': [{ id: 'feature-open-hand-wholeness-of-body', name: 'Wholeness of Body', max: 'wis', level: 6 }],
	'oath-of-devotion': [{ id: 'feature-devotion-holy-nimbus', name: 'Holy Nimbus', max: once(20) }],
	'draconic-sorcery': [
		{ id: 'feature-draconic-sorcery-dragon-wings', name: 'Dragon Wings', max: once(14) },
		{ id: 'feature-draconic-sorcery-dragon-companion', name: 'Dragon Companion', max: once(18) }
	],
	'fiend-patron': [
		{ id: 'feature-fiend-patron-dark-ones-own-luck', name: "Dark One's Own Luck", max: 'cha', level: 6 },
		{ id: 'feature-fiend-patron-hurl-through-hell', name: 'Hurl Through Hell', max: once(14) }
	]
};

/** Species, lineages and feats, by entry id. Levels are of the character. */
const OTHER_USES: Record<string, Omit<Use, 'id'>[]> = {
	dragonborn: [{ name: 'Draconic Flight', max: once(5) }],
	dwarf: [{ name: 'Stonecunning', max: 'proficiency' }],
	goliath: [{ name: 'Large Form', max: once(5) }],
	orc: [{ name: 'Adrenaline Rush', max: 'proficiency', short: 'all' }, { name: 'Relentless Endurance', max: once(1) }],
	'phb24-lucky': [{ name: 'Lucky', max: 'proficiency' }],
	'boon-of-fate': [{ name: 'Boon of Fate', max: once(1), short: 'all' }]
};
/** Lineage spells with more free castings than one. */
const SPELL_USES: Record<string, 'proficiency'> = { 'gnomish-lineage-forest-gnome': 'proficiency' };

/** Everything this character has a limited number of, apart from spell slots. */
export function resourcesOf(b: Build, lookup: Lookup): Resource[] {
	const mods = modsOf(finalScores(b, lookup));
	const total = totalLevel(b);
	const out: Resource[] = [];

	function add({ id, name, max, level = 1, times = 1, short, shortFrom = 1, pool, spellId }: Use, at: number, entryId = id.split(':')[0]) {
		const n =
			at < level ? 0
			: max === 'level' ? at * times
			: max === 'proficiency' ? proficiencyBonus(total)
			: typeof max === 'string' ? Math.max(1, mods[max])
			: (max.filter(([from]) => from <= at).at(-1)?.[1] ?? 0);
		if (n) out.push({ id, name, max: n, entryId, ...(short && at >= shortFrom && { short }), ...(pool && { pool }), ...(spellId && { spellId }) });
	}

	// Two classes can give a use with the same name, and each keeps its own count.
	const shared = (name: string) => b.classes.filter((c) => CLASS_USES[c.classId]?.some((u) => u.name === name)).length > 1;
	for (const { classId, subclassId, level } of b.classes) {
		for (const use of CLASS_USES[classId] ?? []) add(shared(use.name) ? { ...use, name: `${use.name} (${CLASSES[classId].name})` } : use, level);
		for (const use of SUBCLASS_USES[subclassId ?? ''] ?? []) add(use, level);
	}

	const subclasses = new Set(b.classes.map((c) => c.subclassId));
	const entries = [...new Set(entriesOf(b, lookup))].filter((e) => !subclasses.has(e.id));
	const proficiency = proficiencyBonus(total);
	const ancestry = entries.find((e) => e.parent === 'goliath' || e.parent === 'dragonborn');
	if (ancestry?.parent === 'dragonborn') add({ id: `${ancestry.id}:breath-weapon`, name: 'Breath Weapon', max: 'proficiency' }, total);
	if (b.speciesId === 'goliath') add({ id: 'goliath:giant-ancestry', name: /\((.+)\)$/.exec(ancestry?.name ?? '')?.[1] ?? 'Giant Ancestry', max: 'proficiency' }, total, ancestry?.id);
	for (const e of entries) for (const use of OTHER_USES[e.id] ?? []) add({ ...use, id: `${e.id}:${use.name.toLowerCase().replaceAll(' ', '-')}` }, total);

	// A spell of level 1 or higher from a lineage or a feat can be cast once without a slot.
	const free = (giver: string, spellId: string, from: string, max = 1) => {
		const spell = lookup(spellId);
		const id = `spell:${giver}:${spellId}`;
		if (spell?.level && !out.some((r) => r.id === id)) out.push({ id, name: spell.name, max, from, spellId });
	};
	for (const e of entries) for (const s of e.spells ?? []) if (s.level <= total) free(e.id, s.spellId, e.name, SPELL_USES[e.id] ? proficiency : 1);
	for (const { spellId, grantedBy } of b.spells) {
		const giver = entries.find((e) => e.id === grantedBy?.split(':')[0]);
		if (!giver || giver.spellChoice?.ritual) continue;
		const list = giver.id === MAGIC_INITIATE ? CLASSES[grantedBy!.split(':')[1]]?.name : undefined;
		free(grantedBy!, spellId, list ? `${giver.name}, ${list}` : giver.name);
	}
	return out;
}

/**
 * Puts each use with the action it belongs to, under a key such as 'bonus.2'. One that several actions share stands with
 * the first. `rest` has no action to stand with.
 */
export function placeUses(resources: Resource[], actions: Record<ActionKind, Act[]>): { at: Record<string, Resource[]>; rest: Resource[] } {
	const acts = (['action', 'bonus', 'reaction'] as const).flatMap((kind) => actions[kind].map((a, i) => ({ key: `${kind}.${i}`, a })));
	const at: Record<string, Resource[]> = {};
	const rest: Resource[] = [];
	for (const r of resources) {
		const own = acts.filter(({ a }) => a.entryId && a.entryId === r.entryId);
		const found =
			acts.find(({ a }) => a.spellId && a.spellId === r.spellId) ??
			own.find(({ a }) => a.name.startsWith(r.name)) ??
			// A species has several traits under one entry, so there only the name counts.
			(r.entryId?.startsWith('feature-') ? own[0] : undefined);
		if (found) (at[found.key] ??= []).push(r);
		else rest.push(r);
	}
	return { at, rest };
}
