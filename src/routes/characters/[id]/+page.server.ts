import { error, fail } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth/guard.ts';
import { hiddenHelp, setHidden } from '#lib/server/auth/store.ts';
import { loadContent } from '#lib/server/content.ts';
import { describeBuild } from '#lib/server/describe-build.ts';
import { allow, disallow, readReason, reviewBuild } from '#lib/server/party/core.ts';
import { buildChanges } from '#lib/builder/changes.ts';
import { openPoints } from '#lib/server/party/settle.ts';
import { acceptDraft, canSee, changeBuild, getCharacter, members, returnDraft, saveAnswers, sendToPlayer, setOwner, submitDraft, takeBack, versionOf } from '#lib/server/party/store.ts';
import { formValues } from '#lib/server/library/core.ts';
import type { Actions, PageServerLoad } from './$types';

/** The character, or a 404. Players get the same 404 for someone else's draft as for a character that doesn't exist. */
function find(locals: App.Locals, id: string) {
	const me = requireUser(locals);
	const found = getCharacter(me.campaignId, id);
	if (!found || !canSee(me, found)) error(404, 'Character not found');
	return { me, dm: me.role === 'dm', ...found };
}

function findAsDm(locals: App.Locals, id: string) {
	const found = find(locals, id);
	if (!found.dm) error(403, 'Only the DM can do this.');
	return found;
}

export const load = (({ locals, params }) => {
	const { me, dm, character: c, owner, draft, state, holder, dmNote, imported } = find(locals, params.id);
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
		draft: draft && {
			state,
			holder,
			dmNote,
			playerNote: imported?.playerNote ?? '',
			version: versionOf(draft),
			sections: !dm && holder === 'player' && imported?.before ? openPoints(imported.before, draft, { lookup: content.lookup, catalog: content.catalog() }) : [],
			changes: imported?.before ? buildChanges(imported.before, draft, content.lookup) : null
		},
		dm,
		tipsHidden: hiddenHelp(me.id).includes('tips'),
		importedFrom: imported?.from,
		people: dm ? members(me.campaignId) : [],
		ownerId: dm ? c.ownerId : null,
		sheet,
		review,
		...describeBuild(build, sheet, content)
	};
}) satisfies PageServerLoad;

/** A note from a form: '' when empty, undefined when it's too long. */
function noteFrom(form: FormData): string | undefined {
	const note = String(form.get('note') ?? '').trim();
	return note.length > 1000 ? undefined : note;
}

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
		const form = await request.formData();
		const result = acceptDraft(me.campaignId, params.id, ownerFrom(form), String(form.get('version') ?? ''));
		if (result === 'accepted') return { done: `${character.name} is in the party.` };
		if (result === 'gone') return fail(400, { problem: 'This draft was already accepted.' });
		if (result === 'with-player') return fail(400, { problem: 'The player has this character now. Take it back first.' });
		if (result === 'changed') return fail(400, { problem: 'It has changed since the page loaded. Reload the page and look again.' });
		if (result === 'no-such-player') return fail(400, { problem: 'That player is no longer in the campaign. Pick someone else.' });
		return fail(400, { problem: 'Resolve or allow every difference and rule problem first.' });
	},
	owner: async ({ locals, params, request }) => {
		const { me } = findAsDm(locals, params.id);
		const result = setOwner(me.campaignId, params.id, ownerFrom(await request.formData()));
		if (result === 'draft') return fail(400, { problem: 'Send the draft to the player instead.' });
		if (result === 'no-such-player') return fail(400, { problem: 'That player is no longer in the campaign. Pick someone else.' });
		return { done: 'Player saved.' };
	},
	send: async ({ locals, params, request }) => {
		const { me } = findAsDm(locals, params.id);
		const result = sendToPlayer(me.campaignId, params.id, ownerFrom(await request.formData()) ?? '');
		if (result === 'no-such-player') return fail(400, { problem: 'Pick a player first.' });
		if (result === 'gone') return fail(400, { problem: "This draft can't be sent now. Reload the page." });
		return { done: 'Sent. The player sees it on their home page.' };
	},
	takeBack: ({ locals, params }) => {
		const { me } = findAsDm(locals, params.id);
		if (!takeBack(me.campaignId, params.id)) return fail(400, { problem: 'The player has already sent it to you.' });
		return { done: 'You have it again. What the player saved is kept.' };
	},
	return: async ({ locals, params, request }) => {
		const { me } = findAsDm(locals, params.id);
		const note = noteFrom(await request.formData());
		if (!note) return fail(400, { problem: 'Write what the player should change, at most 1,000 characters.' });
		if (!returnDraft(me.campaignId, params.id, note)) return fail(400, { problem: "There's nothing to return. Reload the page." });
		return { done: 'Returned to the player with your note.' };
	},

	tips: async ({ locals, request }) => {
		setHidden(requireUser(locals).id, 'tips', !!(await request.formData()).get('hide'));
	},

	// The player's side. Only the character's player gets this far with a draft, and saving checks it again.
	save: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const form = await request.formData();
		const note = noteFrom(form);
		if (note === undefined) return fail(400, { problem: 'Your note is too long: keep it under 1,000 characters.' });
		const saved = saveAnswers(me.campaignId, params.id, me.id, formValues(form), note);
		if (!saved.ok) return fail(400, { problem: saved.problems.join(' ') });
		return { done: 'Saved.' };
	},
	submit: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const form = await request.formData();
		const note = noteFrom(form);
		if (note === undefined) return fail(400, { problem: 'Your note is too long: keep it under 1,000 characters.' });
		const saved = saveAnswers(me.campaignId, params.id, me.id, formValues(form), note);
		if (!saved.ok) return fail(400, { problem: saved.problems.join(' ') });
		if (saved.open && !form.has('anyway')) return { confirm: saved.open };
		if (!submitDraft(me.campaignId, params.id, me.id)) return fail(400, { problem: 'The DM has this character now.' });
		return { done: 'Sent to the DM.', sent: true };
	}
} satisfies Actions;
