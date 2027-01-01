import { error, fail, redirect } from '@sveltejs/kit';
import { SRD_SOURCE, TYPE_LABELS, isItem } from '#lib/library/fields.ts';
import { requireUser } from '#lib/server/auth/guard.ts';
import { loadContent } from '#lib/server/content.ts';
import { canEdit, formValues, parseEntry, parseItemActions, parseNotes, toValues } from '#lib/server/library/core.ts';
import { choices, finder, getEntry, nameTaken, spellFinder, saveAsDm, saveAsPlayer, setItemActions, sources } from '#lib/server/library/store.ts';
import type { Actions, PageServerLoad } from './$types';

function find(locals: App.Locals, id: string) {
	const me = requireUser(locals);
	const found = getEntry(me.campaignId, id, me);
	if (!found) error(404, "That entry isn't in the library.");
	if (!canEdit(me, found.entry)) error(403, "You can't edit this entry.");
	return { me, entry: found.entry };
}

export const load = (({ locals, params }) => {
	const { me, entry } = find(locals, params.id);
	const { row } = loadContent(me.campaignId);
	const values = toValues(entry, (id) => row(id)?.name ?? id);
	if (entry.inDdbHomebrew) values.inDdbHomebrew = ['on'];
	return {
		id: entry.id,
		name: entry.name,
		type: entry.type,
		srd: entry.srd,
		changed: entry.srd && !!entry.data.ownActions,
		values,
		species: entry.type === 'lineage' ? choices(me.campaignId, 'species') : [],
		originFeats: entry.type === 'background' ? choices(me.campaignId, 'feat').filter((f) => f.featKind === 'origin') : [],
		subclasses: entry.type === 'spell' || entry.type === 'subclass-feature' ? choices(me.campaignId, 'subclass') : [],
		classOptions: entry.type === 'class-option' ? choices(me.campaignId, 'class-option').filter((o) => o.id !== entry.id) : [],
		sources: sources(me.campaignId).filter((s) => s !== SRD_SOURCE),
		dm: me.role === 'dm'
	};
}) satisfies PageServerLoad;

export const actions = {
	default: async ({ locals, params, request }) => {
		const { me, entry } = find(locals, params.id);
		const values = formValues(await request.formData());
		const inDdbHomebrew = !!values.inDdbHomebrew;

		if (entry.srd) {
			const notes = parseNotes(values);
			// A page from before an update doesn't send the rows. That doesn't mean there are none.
			const actions = isItem(entry.type) && values.itemActions && !values.original ? parseItemActions(values) : null;
			const problems = [notes, actions].flatMap((x) => (x && !x.ok ? x.problems : []));
			if (!notes.ok || problems.length) return fail(400, { values, problems });
			saveAsDm(me.campaignId, entry.id, { ...notes.value, inDdbHomebrew });
			if (values.original) setItemActions(me.campaignId, entry.id, null);
			else if (actions?.ok) setItemActions(me.campaignId, entry.id, actions.value);
			if (values.original) redirect(303, `/library/${entry.id}/edit`);
		} else {
			const parsed = parseEntry(entry.type, values, finder(me.campaignId), spellFinder(me.campaignId));
			if (!parsed.ok) return fail(400, { values, problems: parsed.problems });
			if (nameTaken(me.campaignId, entry.type, parsed.value.name, entry.id))
				return fail(400, { values, problems: [`The library already has a ${TYPE_LABELS[entry.type].toLowerCase()} called ${parsed.value.name}.`] });
			const saved = me.role === 'dm' ? saveAsDm(me.campaignId, entry.id, { ...parsed.value, inDdbHomebrew }) : saveAsPlayer(me.campaignId, entry.id, me.id, parsed.value);
			if (!saved) return fail(400, { values, problems: ["It couldn't be saved: the DM has just approved it, or it was deleted."] });
		}
		redirect(303, `/library/${entry.id}`);
	}
} satisfies Actions;
