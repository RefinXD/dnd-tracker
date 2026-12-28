import { error, fail } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth/guard.ts';
import { loadContent } from '#lib/server/content.ts';
import { describeBuild } from '#lib/server/describe-build.ts';
import { allow, disallow, readReason, reviewBuild } from '#lib/server/party/core.ts';
import { acceptDraft, changeBuild, getCharacter, members, setOwner } from '#lib/server/party/store.ts';
import type { Actions, PageServerLoad } from './$types';

/** The character, or a 404. Players get the same 404 for a draft as for a character that doesn't exist. */
function find(locals: App.Locals, id: string) {
	const me = requireUser(locals);
	const found = getCharacter(me.campaignId, id);
	if (!found || (found.draft && me.role !== 'dm')) error(404, 'Character not found');
	return { me, dm: me.role === 'dm', ...found };
}

function findAsDm(locals: App.Locals, id: string) {
	const found = find(locals, id);
	if (!found.dm) error(403, 'Only the DM can do this.');
	return found;
}

export const load = (({ locals, params }) => {
	const { me, dm, character: c, owner, draft, imported } = find(locals, params.id);
	const build = c.build ?? draft;
	if (!build) return { name: c.name, pending: true as const };

	const content = loadContent(me.campaignId);
	const { sheet, ...review } = reviewBuild(build, content.lookup, imported);
	return {
		pending: false as const,
		name: c.name,
		isSample: c.isSample,
		notes: c.notes,
		equipment: c.equipment,
		owner,
		draft: !!draft,
		dm,
		importedFrom: imported?.from,
		people: dm ? members(me.campaignId) : [],
		ownerId: dm ? c.ownerId : null,
		sheet,
		review,
		...describeBuild(build, sheet, content)
	};
}) satisfies PageServerLoad;

const ownerFrom = (form: FormData) => String(form.get('owner') ?? '') || null;

export const actions = {
	allow: async ({ locals, params, request }) => {
		const { me, character, draft, imported } = findAsDm(locals, params.id);
		const form = await request.formData();
		const reason = readReason(form.get('reason'));
		const build = character.build ?? draft;
		if (!reason) return fail(400, { problem: 'Write a short reason, at most 300 characters.' });
		const r = build && reviewBuild(build, loadContent(me.campaignId).lookup, imported);
		const issue = r && [...r.differences, ...r.problems].find((i) => i.code === form.get('code') && i.message === form.get('message'));
		if (!issue) return fail(400, { problem: 'That has changed since the page loaded. Look at the list again.' });
		changeBuild(me.campaignId, params.id, (b) => allow(b, issue, reason));
		return { done: 'Allowed.' };
	},
	disallow: async ({ locals, params, request }) => {
		const { me } = findAsDm(locals, params.id);
		const form = await request.formData();
		changeBuild(me.campaignId, params.id, (b) => disallow(b, { code: String(form.get('code')), message: String(form.get('message')) }));
		return { done: 'No longer allowed.' };
	},
	accept: async ({ locals, params, request }) => {
		const { me, character } = findAsDm(locals, params.id);
		const result = acceptDraft(me.campaignId, params.id, ownerFrom(await request.formData()));
		if (result === 'accepted') return { done: `${character.name} is in the party.` };
		if (result === 'gone') return fail(400, { problem: 'This draft was already accepted.' });
		if (result === 'no-such-player') return fail(400, { problem: 'That player is no longer in the campaign. Pick someone else.' });
		return fail(400, { problem: 'Resolve or allow every difference and rule problem first.' });
	},
	owner: async ({ locals, params, request }) => {
		const { me } = findAsDm(locals, params.id);
		if (!setOwner(me.campaignId, params.id, ownerFrom(await request.formData()))) return fail(400, { problem: 'That player is no longer in the campaign. Pick someone else.' });
		return { done: 'Player saved.' };
	}
} satisfies Actions;
