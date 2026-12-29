import { fail, redirect } from '@sveltejs/kit';
import { ADDABLE, SRD_SOURCE, TYPE_LABELS, type EntryType } from '#lib/library/fields.ts';
import { requireUser } from '#lib/server/auth/guard.ts';
import { formValues, parseEntry } from '#lib/server/library/core.ts';
import { addEntry, choices, finder, nameTaken, spellFinder, sources } from '#lib/server/library/store.ts';
import type { Actions, PageServerLoad } from './$types';

const typeFrom = (url: URL): EntryType | null => ADDABLE.find((t) => t === url.searchParams.get('type')) ?? null;

// Pick a type first (?type=feat), then fill in the fields that type has.
export const load = (({ locals, url }) => {
	const me = requireUser(locals);
	const type = typeFrom(url);
	return {
		type,
		label: type && TYPE_LABELS[type],
		types: ADDABLE.map((id) => ({ id, name: TYPE_LABELS[id] })),
		species: type === 'lineage' ? choices(me.campaignId, 'species') : [],
		originFeats: type === 'background' ? choices(me.campaignId, 'feat').filter((f) => f.featKind === 'origin') : [],
		subclasses: type === 'spell' || type === 'subclass-feature' ? choices(me.campaignId, 'subclass') : [],
		classOptions: type === 'class-option' ? choices(me.campaignId, 'class-option') : [],
		sources: sources(me.campaignId).filter((s) => s !== SRD_SOURCE),
		dm: me.role === 'dm'
	};
}) satisfies PageServerLoad;

export const actions = {
	default: async ({ locals, request, url }) => {
		const me = requireUser(locals);
		const values = formValues(await request.formData());
		const type = typeFrom(url);
		if (!type) return fail(400, { values, problems: ['Pick what kind of entry it is.'] });
		const parsed = parseEntry(type, values, finder(me.campaignId), spellFinder(me.campaignId));
		if (!parsed.ok) return fail(400, { values, problems: parsed.problems });
		if (nameTaken(me.campaignId, type, parsed.value.name)) return fail(400, { values, problems: [`The library already has a ${TYPE_LABELS[type].toLowerCase()} called ${parsed.value.name}.`] });
		redirect(303, `/library/${addEntry(me.campaignId, me, type, parsed.value, !!values.inDdbHomebrew)}`);
	}
} satisfies Actions;
