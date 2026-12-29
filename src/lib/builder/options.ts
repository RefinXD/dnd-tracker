// What a player can pick, and the names it goes by. Kept free of the server and the database, so a page can use it too.
// Tested in ./options.test.ts.
import { ABILITIES, ABILITY_NAMES, CLASSES, FIXED_OPTIONS, MAGIC_INITIATE, MAGIC_INITIATE_LISTS, PICK_GROUPS, bonusSplits, makeLookup, methodProblems } from '../rules/index.ts';
import type { Armor, Build, Entry, FeatPick, Lookup, Scores, SpellPick } from '../rules/types.ts';
import { signed } from '../library/fields.ts';
import type { SpellTags } from '../library/spells.ts';

export interface Option extends SpellTags {
	id: string;
	name: string;
	level?: number; // spells: the form groups them by level
	blocked?: string; // why it breaks a rule
	repeatable?: boolean; // class options: can be picked more than once
}

export interface Content {
	lookup: Lookup;
	catalog: Entry[]; // the approved entries to choose from
}

export const makeContent = (entries: Entry[]): Content => ({ lookup: makeLookup(entries), catalog: entries });

export const byName = (a: Option, b: Option) => (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name);
export const option = (e: Entry): Option => ({
	id: e.id,
	name: e.name,
	...(e.type === 'spell' ? { level: e.level ?? 0, ...(e.traits && { traits: e.traits }), ...(e.damageTypes && { damageTypes: e.damageTypes }) } : {})
});

export const METHODS: Record<Build['abilityMethod'], string> = { 'point-buy': 'Point buy', 'standard-array': 'Standard array', rolled: 'Rolled', manual: 'Entered by hand' };

/** "weapon masteries", or "Primal Order", which a character has only one of. */
export const groupName = (group: string) => PICK_GROUPS[group]?.[group in FIXED_OPTIONS ? 0 : 1] ?? group;

// ---- Background bonuses, written as 'con:1,wis:2'

export const splitId = (s: Partial<Scores>) => ABILITIES.filter((a) => s[a]).map((a) => `${a}:${s[a]}`).join(',');
export const splitName = (s: Partial<Scores>) => ABILITIES.filter((a) => s[a]).sort((x, y) => s[y]! - s[x]!).map((a) => `${signed(s[a]!)} ${ABILITY_NAMES[a]}`).join(', ');
export const readSplit = (id: string): Partial<Scores> => Object.fromEntries(id.split(',').filter(Boolean).map((p) => [p.split(':')[0], Number(p.split(':')[1])]));
export const minus = (s: Scores, split: Partial<Scores>) => Object.fromEntries(ABILITIES.map((a) => [a, s[a] - (split[a] ?? 0)])) as Scores;

/** The ways this character's background bonuses can go. When its scores already include them, only the ways that fit its method, if there are any. */
export function splitOptions(b: Build, lookup: Lookup): Option[] {
	const every = bonusSplits(lookup(b.backgroundId)?.abilityOptions);
	const fit = b.bonusesIncluded ? every.filter((s) => !methodProblems(minus(b.baseScores, s), b.abilityMethod).found.length) : every;
	return (fit.length ? fit : every).map((s) => ({ id: splitId(s), name: splitName(s) }));
}

// ---- Origin feats, written as 'alert' or 'magic-initiate:cleric'

export const featId = (f?: FeatPick) => (f ? [f.featId, f.spellList].filter(Boolean).join(':') : '');
export const initiate = (list: string) => `${MAGIC_INITIATE}:${list}`;
export const featName = (id: string, lookup: Lookup) => {
	const [feat, list] = id.split(':');
	return `${lookup(feat)?.name ?? feat}${list ? ` (${CLASSES[list]?.name ?? list})` : ''}`;
};
export const originFeatOptions = ({ lookup, catalog }: Content): Option[] =>
	catalog.filter((e) => e.type === 'feat' && e.featKind === 'origin').flatMap((e) => (e.id === MAGIC_INITIATE ? MAGIC_INITIATE_LISTS.map(initiate) : [e.id])).map((id) => ({ id, name: featName(id, lookup) })).sort(byName);

export const classSpells = (b: Build, classId: string, lookup: Lookup) => {
	const own = b.spells.filter((p) => p.classId === classId);
	const level = (p: SpellPick) => lookup(p.spellId)?.level ?? 0;
	return { cantrips: own.filter((p) => !level(p)), levelled: own.filter((p) => level(p)) };
};
export const spellOptions = ({ catalog }: Content, list: string, levels: [number, number], without: string[] = []): Option[] =>
	catalog.filter((e) => e.type === 'spell' && e.classes?.includes(list) && (e.level ?? 0) >= levels[0] && (e.level ?? 0) <= levels[1] && !without.includes(e.id)).map(option).sort(byName);

export const subclassOptions = ({ catalog }: Content, classId: string): Option[] =>
	catalog.filter((e) => e.type === 'subclass' && e.classes?.includes(classId)).map(option).sort(byName);

/** Marks what the character already has from somewhere else, so nobody pays for it twice. */
export const markOwned = (options: Option[], owned: Set<string>): Option[] => options.map((o) => (owned.has(o.id) ? { ...o, name: `${o.name} (you already have it)` } : o));

// ---- Armor, written as its value: '14:2', or '11:any' when all of Dexterity counts

export const armorId = (a?: Armor) => (a ? `${a.base}:${a.dexCap ?? 'any'}` : '');
export const readArmor = (id: string): Armor | undefined => {
	const [base, cap] = id.split(':');
	return id ? { base: Number(base), dexCap: cap === 'any' ? null : Number(cap) } : undefined;
};
export const armorValue = ({ base, dexCap }: Armor) => (dexCap === 0 ? `${base}` : `${base} + Dexterity${dexCap === null ? '' : ` (at most ${dexCap})`}`);
export function armorOptions({ catalog }: Content): Option[] {
	const found = new Map<string, { armor: Armor; names: string[] }>();
	for (const { armor, name } of catalog) {
		if (!armor) continue;
		const same = found.get(armorId(armor));
		if (same) same.names.push(name);
		else found.set(armorId(armor), { armor, names: [name] });
	}
	return [...found]
		.sort(([, x], [, y]) => x.armor.base - y.armor.base)
		.map(([id, { armor, names }]) => ({ id, name: `${names.sort((x, y) => x.localeCompare(y)).join(', ')}: ${armorValue(armor)}` }));
}
