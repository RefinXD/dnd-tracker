// What a player can pick, and the names it goes by. Kept free of the server and the database, so a page can use it too.
// Tested in ./options.test.ts.
import { ABILITIES, ABILITY_NAMES, CLASSES, MAGIC_INITIATE, MAGIC_INITIATE_LISTS } from '../rules/index.ts';
import type { Build, Entry, FeatPick, Lookup, Scores, SpellPick } from '../rules/types.ts';
import { signed } from '../library/fields.ts';
import type { SpellTags } from '../library/spells.ts';

export interface Option extends SpellTags {
	id: string;
	name: string;
	level?: number; // spells: the form groups them by level
}

export interface Content {
	lookup: Lookup;
	catalog: Entry[]; // every approved entry
}

export const byName = (a: Option, b: Option) => (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name);
export const option = (e: Entry): Option => ({
	id: e.id,
	name: e.name,
	...(e.type === 'spell' ? { level: e.level ?? 0, ...(e.traits && { traits: e.traits }), ...(e.damageTypes && { damageTypes: e.damageTypes }) } : {})
});

// ---- Background bonuses, written as 'con:1,wis:2'

export const splitId = (s: Partial<Scores>) => ABILITIES.filter((a) => s[a]).map((a) => `${a}:${s[a]}`).join(',');
export const splitName = (s: Partial<Scores>) => ABILITIES.filter((a) => s[a]).sort((x, y) => s[y]! - s[x]!).map((a) => `${signed(s[a]!)} ${ABILITY_NAMES[a]}`).join(', ');
export const readSplit = (id: string): Partial<Scores> => Object.fromEntries(id.split(',').filter(Boolean).map((p) => [p.split(':')[0], Number(p.split(':')[1])]));
export const minus = (s: Scores, split: Partial<Scores>) => Object.fromEntries(ABILITIES.map((a) => [a, s[a] - (split[a] ?? 0)])) as Scores;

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
