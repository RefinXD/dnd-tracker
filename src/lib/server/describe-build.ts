// A build in words, for the character page: names instead of ids, and choices grouped the way a player reads them.
import { ABILITIES, ABILITY_NAMES, CLASSES, PICK_GROUPS, grantedSpells, type Sheet } from '#lib/rules/index.ts';
import type { Build, FeatPick } from '#lib/rules/types.ts';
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
			ritual: !!r?.data.ritual,
			wikidotUrl: r?.wikidotUrl ?? null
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

function featSource(f: FeatPick, species: string, background: string): string {
	if (f.from === 'background') return background;
	if (f.from === 'species') return species;
	return f.from === 'level' ? `${className(f.classId)} ${f.classLevel}` : `${className(f.classId)}, Fighting Style`;
}
