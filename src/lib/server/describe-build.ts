// A build in words, for the character page: names instead of ids, and choices grouped the way a player reads them.
import { ABILITIES, ABILITY_NAMES, CLASSES, OPPORTUNITY_ATTACK, PICK_GROUPS, actionsFor, gearOf, grantedSpells, trainedArmor, wear, type Act, type Sheet } from '#lib/rules/index.ts';
import { partOf } from '#lib/library/describe.ts';
import { isItem } from '#lib/library/fields.ts';
import type { Build, FeatPick, Item, Lookup } from '#lib/rules/types.ts';
import type { loadContent } from './content.ts';

const className = (id?: string) => CLASSES[id ?? '']?.name ?? id ?? '';

export function describeBuild(b: Build, sheet: Sheet, { lookup, row }: ReturnType<typeof loadContent>) {
	const nameOf = (id?: string) => (id ? (lookup(id)?.name ?? id) : undefined);
	const species = nameOf(b.speciesId)!;
	const lineage = nameOf(b.lineageId);

	const feats = b.feats.map((f) => {
		const r = row(f.featId);
		return {
			from: featSource(f, species, nameOf(b.backgroundId)!),
			name: `${r?.name ?? f.featId}${f.spellList ? ` (${className(f.spellList)})` : ''}`,
			increase: ABILITIES.filter((a) => f.asi?.[a]).map((a) => `+${f.asi![a]} ${ABILITY_NAMES[a]}`).join(', '),
			summary: r?.summary ?? null,
			wikidotUrl: r?.wikidotUrl ?? null
		};
	});

	const groups = new Map<string, string[]>();
	for (const o of b.options) {
		const key = `${className(o.classId)}: ${PICK_GROUPS[o.group]?.[1] ?? o.group}`;
		groups.set(key, [...(groups.get(key) ?? []), o.name]);
	}

	const spell = (id: string, note: string) => {
		const r = row(id);
		return {
			id,
			name: r?.name ?? id,
			level: r?.data.level ?? 0,
			note,
			school: r?.data.school,
			concentration: !!r?.data.concentration,
			ritual: !!r?.data.ritual
		};
	};
	type Spell = ReturnType<typeof spell>;
	const sorted = (list: Spell[]) => list.sort((x, y) => x.level - y.level || x.name.localeCompare(y.name));
	const granted = grantedSpells(b, lookup);

	const spellsByClass = sheet.casting.map((cast) => ({
		...cast,
		className: className(cast.classId),
		abilityName: ABILITY_NAMES[cast.ability],
		spells: sorted([
			...b.spells.filter((p) => p.classId === cast.classId).map((p) => spell(p.spellId, lookup(p.spellId)?.level && !p.prepared ? 'not prepared' : '')),
			...granted.filter((g) => g.classId === cast.classId).map((g) => spell(g.spellId, `always prepared, ${g.by}`))
		])
	}));

	/** 'magic-initiate:cleric' -> 'Magic Initiate (Cleric)'; a name such as 'Pact of the Tome' stays as it is. */
	const giver = (by: string) => {
		const [id, list] = by.split(':');
		return lookup(id) ? `${nameOf(id)}${list ? ` (${className(list)})` : ''}` : by;
	};
	const casts = new Set(sheet.casting.map((c) => c.classId));
	const otherSpells = sorted([
		...b.spells.filter((p) => p.grantedBy).map((p) => spell(p.spellId, giver(p.grantedBy!))),
		...granted.filter((g) => !g.classId || !casts.has(g.classId)).map((g) => spell(g.spellId, g.by))
	]);

	return {
		species: lineage ?? species,
		background: nameOf(b.backgroundId)!,
		classes: b.classes.map((k) => ({ name: className(k.classId), level: k.level, subclass: nameOf(k.subclassId) })),
		abilityMethod: b.abilityMethod,
		bonusesIncluded: !!b.bonusesIncluded,
		feats,
		options: [...groups].map(([label, names]) => ({ label, names })),
		spellsByClass,
		otherSpells
	};
}

/** What this character can do on a turn, with the text that explains each feature, feat and trait. */
export function describeActions(b: Build, items: Item[] | null, sheet: Sheet, { lookup, catalog, row }: ReturnType<typeof loadContent>) {
	const { times, attacks, action, bonus, reaction } = actionsFor(wear(b, items, lookup), items, sheet, { lookup, catalog: catalog() });
	const explained = (acts: Act[]) =>
		acts.map((a) => {
			const r = a.entryId ? row(a.entryId) : undefined;
			const text = r?.description ? partOf(r.description, a.name) : a.name === OPPORTUNITY_ATTACK.name ? OPPORTUNITY_ATTACK.text : null;
			// "Drink it" needs the name of the item with it.
			const item = r && isItem(r.type) && a.name !== r.name ? r.name : null;
			return { ...a, item, about: a.spellId ? null : { summary: r?.summary ?? null, description: text, srd: !!r?.srd, wikidotUrl: r?.wikidotUrl ?? null, facts: [] } };
		});
	return { times, attacks, action: explained(action), bonus: explained(bonus), reaction: explained(reaction) };
}
export type ShownActions = ReturnType<typeof describeActions>;

/** An equipment list for the page: what each item is, and what it gives this character. */
export const describeItems = (items: Item[], b: Build, lookup: Lookup) =>
	items.map((i) => {
		const { weapon, armor, shield } = gearOf(i, lookup);
		const kind = weapon ? ('weapon' as const) : armor ? ('armor' as const) : shield ? ('shield' as const) : null;
		return {
			id: i.id,
			name: i.name,
			count: i.count,
			bonus: i.bonus ?? 0,
			inUse: !!i.inUse,
			kind,
			gives: armor ? `${armor.base + (i.bonus ?? 0)}` : shield && trainedArmor(b, lookup).has('shield') ? `+${2 + (i.bonus ?? 0)}` : '',
			entryId: i.entryId && lookup(i.entryId) ? i.entryId : null,
			magic: lookup(i.entryId ?? '')?.type === 'magic-item',
			actsAs: i.actsAs ? { id: i.actsAs, name: lookup(i.actsAs)?.name ?? i.actsAs } : null
		};
	});
export type ShownItem = ReturnType<typeof describeItems>[number];

function featSource(f: FeatPick, species: string, background: string): string {
	if (f.from === 'background') return background;
	if (f.from === 'species') return species;
	return f.from === 'level' ? `${className(f.classId)} ${f.classLevel}` : `${className(f.classId)}, Fighting Style`;
}
