import { CLASSES } from '#lib/rules/data.ts';
import { shortLine } from '#lib/library/describe.ts';
import { TYPES, TYPE_LABELS, isType, spellLevel } from '#lib/library/fields.ts';
import { DAMAGE_TYPES, TRAITS, isTrait } from '#lib/library/spells.ts';
import { requireUser } from '#lib/server/auth/guard.ts';
import { searchEntries, sources, suggestionsFor } from '#lib/server/library/store.ts';
import type { PageServerLoad } from './$types';

// Filters live in the address, so a filtered list can be shared or bookmarked.
export const load = (({ locals, url }) => {
	const me = requireUser(locals);
	const get = (k: string) => url.searchParams.get(k)?.trim() ?? '';
	const type = get('type');
	const cls = get('class');
	const level = get('level');
	const trait = get('trait');
	const filters = {
		q: get('q').slice(0, 100),
		type: isType(type) ? type : '',
		class: Object.hasOwn(CLASSES, cls) ? cls : '',
		level: /^\d$|^1\d$|^20$/.test(level) ? level : '',
		source: get('source'),
		trait: isTrait(trait) ? trait : '',
		damage: DAMAGE_TYPES.includes(get('damage')) ? get('damage') : ''
	};
	const { rows, total, page, pages } = searchEntries(me.campaignId, {
		q: filters.q || undefined,
		type: isType(filters.type) ? filters.type : undefined,
		classId: filters.class || undefined,
		level: filters.level ? Number(filters.level) : undefined,
		source: filters.source || undefined,
		trait: isTrait(filters.trait) ? filters.trait : undefined,
		damage: filters.damage || undefined,
		page: Math.max(1, Math.trunc(Number(get('page'))) || 1)
	});
	const pageLink = (n: number) => {
		const p = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
		if (n > 1) p.set('page', String(n));
		return `/library?${p}`;
	};
	const show = (r: (typeof rows)[number]) => ({ id: r.id, type: r.type, name: r.name, source: r.source, summary: r.summary, line: shortLine(r) });
	return {
		filters,
		filtered: Object.values(filters).some(Boolean),
		entries: rows.map(show),
		total,
		page,
		pages,
		previous: page > 1 ? pageLink(page - 1) : null,
		next: page < pages ? pageLink(page + 1) : null,
		suggestions: suggestionsFor(me.campaignId, me).map((r) => ({ ...show(r), by: r.by, declined: r.status === 'declined' })),
		types: TYPES.map((id) => ({ id, name: TYPE_LABELS[id] })),
		classes: Object.entries(CLASSES).map(([id, c]) => ({ id, name: c.name })),
		levels: Array.from({ length: 21 }, (_, i) => ({ id: String(i), name: i ? `Level ${i}` : spellLevel(0) })),
		sources: sources(me.campaignId).map((s) => ({ id: s, name: s })),
		traits: Object.entries(TRAITS).map(([id, name]) => ({ id, name })),
		damages: DAMAGE_TYPES.map((t) => ({ id: t, name: t })),
		dm: me.role === 'dm'
	};
}) satisfies PageServerLoad;
