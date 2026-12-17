import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db, schema } from '$lib/server/db/index.ts';
import { loadContent } from '$lib/server/content.ts';
import { ABILITIES, ABILITY_NAMES, CLASSES, checkBuild, computeSheet } from '$lib/rules/index.ts';
import type { PageServerLoad } from './$types';

export const load = (({ params }) => {
	const c = db.select().from(schema.characters).where(eq(schema.characters.id, params.id)).get();
	if (!c) error(404, 'Character not found');
	if (!c.build) return { name: c.name, pending: true as const };

	const { lookup, row } = loadContent();
	const b = c.build;
	const sheet = computeSheet(b, lookup);
	const issues = checkBuild(b, lookup);
	const nameOf = (id?: string) => (id ? (lookup(id)?.name ?? id) : undefined);
	const link = (id: string) => {
		const r = row(id);
		return r ? { name: r.name, summary: r.summary, wikidotUrl: r.wikidotUrl, srd: r.srd } : { name: id, summary: null, wikidotUrl: null, srd: false };
	};

	const classes = b.classes.map((k) => ({
		name: CLASSES[k.classId]?.name ?? k.classId,
		level: k.level,
		subclass: nameOf(k.subclassId),
		hitDie: CLASSES[k.classId]?.hitDie
	}));

	const choices = b.choices
		.slice()
		.sort((x, y) => x.classId.localeCompare(y.classId) || x.classLevel - y.classLevel)
		.map((x) => {
			const inc = ABILITIES.filter((a) => x.asi?.[a]).map((a) => `+${x.asi![a]} ${ABILITY_NAMES[a]}`).join(', ');
			return {
				at: `${CLASSES[x.classId]?.name ?? x.classId} ${x.classLevel}`,
				what: x.kind === 'feat' ? link(x.featId ?? '') : null,
				increase: inc
			};
		});

	const spellsByClass = sheet.casting.map((cast) => {
		const picks = b.spells
			.filter((p) => p.classId === cast.classId)
			.map((p) => {
				const e = lookup(p.spellId);
				const r = row(p.spellId);
				return {
					id: p.spellId,
					name: e?.name ?? p.spellId,
					level: e?.level ?? 0,
					prepared: !!p.prepared,
					school: r?.data.school,
					concentration: !!r?.data.concentration,
					ritual: !!r?.data.ritual,
					summary: r?.summary ?? null,
					wikidotUrl: r?.wikidotUrl ?? null
				};
			})
			.sort((x, y) => x.level - y.level || x.name.localeCompare(y.name));
		return { ...cast, className: CLASSES[cast.classId]?.name ?? cast.classId, abilityName: ABILITY_NAMES[cast.ability], spells: picks };
	});

	return {
		pending: false as const,
		name: c.name,
		isSample: c.isSample,
		notes: c.notes,
		equipment: c.equipment,
		race: nameOf(b.raceId),
		subrace: nameOf(b.subraceId),
		background: nameOf(b.backgroundId),
		abilityMethod: b.abilityMethod,
		customOrigin: b.customOrigin,
		classes,
		choices,
		sheet,
		spellsByClass,
		issues
	};
}) satisfies PageServerLoad;
