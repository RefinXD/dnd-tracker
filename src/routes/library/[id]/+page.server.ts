import { error, fail, redirect } from '@sveltejs/kit';
import { facts, shortLine } from '#lib/library/describe.ts';
import { TYPE_LABELS } from '#lib/library/fields.ts';
import { requireUser } from '#lib/server/auth/guard.ts';
import { loadContent } from '#lib/server/content.ts';
import { canEdit } from '#lib/server/library/core.ts';
import { decide, getEntry, nameTaken, removeEntry } from '#lib/server/library/store.ts';
import type { Actions, PageServerLoad } from './$types';

function find(locals: App.Locals, id: string) {
	const me = requireUser(locals);
	const found = getEntry(me.campaignId, id, me);
	if (!found) error(404, "That entry isn't in the library.");
	return { me, ...found };
}

export const load = (({ locals, params }) => {
	const { me, entry, by } = find(locals, params.id);
	const { row } = loadContent(me.campaignId);
	const dm = me.role === 'dm';
	return {
		id: entry.id,
		name: entry.name,
		line: shortLine(entry),
		source: entry.source,
		srd: entry.srd,
		summary: entry.summary,
		description: entry.description,
		wikidotUrl: entry.wikidotUrl,
		inDdbHomebrew: entry.inDdbHomebrew,
		facts: facts(entry, (id) => row(id)?.name ?? id),
		status: entry.status,
		by,
		dmNote: entry.dmNote,
		dm,
		canEdit: canEdit(me, entry),
		canDelete: canEdit(me, entry) && !entry.srd
	};
}) satisfies PageServerLoad;

export const actions = {
	approve: ({ locals, params }) => {
		const { me, entry } = find(locals, params.id);
		if (me.role !== 'dm') error(403, 'Only the DM can do this.');
		if (nameTaken(me.campaignId, entry.type, entry.name, entry.id)) return fail(400, { problem: `The library already has a ${TYPE_LABELS[entry.type].toLowerCase()} called ${entry.name}. Rename or decline this one.` });
		if (!decide(me.campaignId, entry.id, 'approved', null)) return fail(400, { problem: 'This suggestion is no longer waiting.' });
		return { done: 'Approved. Everyone can see it now.' };
	},
	decline: async ({ locals, params, request }) => {
		const { me, entry } = find(locals, params.id);
		if (me.role !== 'dm') error(403, 'Only the DM can do this.');
		const note = String((await request.formData()).get('note') ?? '').trim().slice(0, 500);
		if (!note) return fail(400, { problem: 'Add a short note so the player knows why.' });
		if (!decide(me.campaignId, entry.id, 'declined', note)) return fail(400, { problem: 'This suggestion is no longer waiting.' });
		return { done: 'Declined. The player can see your note and send it again.' };
	},
	remove: ({ locals, params }) => {
		const { me, entry } = find(locals, params.id);
		if (!canEdit(me, entry)) error(403, "You can't delete this entry.");
		if (entry.srd) return fail(400, { problem: "SRD entries can't be deleted." });
		const r = removeEntry(me.campaignId, entry.id);
		if (!r.ok) return fail(400, { problem: `Can't delete it: used by ${r.uses.join(', ')}.` });
		redirect(303, '/library');
	}
} satisfies Actions;
