import { error, fail } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth/guard.ts';
import { hiddenHelp, setHidden } from '#lib/server/auth/store.ts';
import { loadContent } from '#lib/server/content.ts';
import { describeActions, describeBuild, describeItems } from '#lib/server/describe-build.ts';
import { allow, disallow, readReason, reviewBuild } from '#lib/server/party/core.ts';
import { buildChanges } from '#lib/builder/changes.ts';
import { swapFields, swapText, swapTitle } from '#lib/builder/swaps.ts';
import { acLine, gearReminders, isProficient, wear } from '#lib/rules/index.ts';
import { changeItem, itemChangeFrom, itemChoices, setAcBonus, setTraining } from '#lib/server/party/equipment.ts';
import { acceptRequest, changeRequestBuild, discardRequest, latestSwap, openRequest, returnRequest, takeBackRequest, type Refused } from '#lib/server/party/requests.ts';
import { shownPlay } from '#lib/server/party/play.ts';
import { dateOf, requestFor } from '#lib/server/party/request-view.ts';
import { openPoints } from '#lib/server/party/settle.ts';
import { acceptDraft, canManage, canSee, changeBuild, getCharacter, members, OPEN_REQUEST, returnDraft, saveAnswers, sendToPlayer, setOwner, submitDraft, takeBack, versionOf } from '#lib/server/party/store.ts';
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

export const load = (({ locals, params, url }) => {
	const found = find(locals, params.id);
	const { me, dm, character: c, owner, draft, state, holder, dmNote, imported } = found;
	const build = c.build ?? draft;
	if (!build) return { name: c.name, pending: true as const };

	const content = loadContent(me.campaignId);
	const { lookup } = content;
	const { sheet, ...review } = reviewBuild(build, lookup, imported, c.items);
	const canEdit = canManage(me, found) && !!c.items;
	const canChange = canManage(me, found) && !c.isSample;
	const swaps = canChange ? swapFields(build) : [];
	const lastSwap = c.build && latestSwap(params.id, lookup);
	const search = canEdit ? (url.searchParams.get('find') ?? '').trim().slice(0, 100) : '';
	return {
		pending: false as const,
		name: c.name,
		isSample: c.isSample,
		notes: c.notes,
		equipment: {
			text: c.equipment,
			items: c.items && describeItems(c.items, build, lookup),
			canEdit,
			search,
			found: itemChoices(me.campaignId, search),
			// What a magic item can count as.
			gear: canEdit && c.items?.some((i) => lookup(i.entryId ?? '')?.type === 'magic-item')
				? content.catalog().filter((e) => e.type === 'equipment' && (e.weapon || e.armor || e.shield)).map((e) => ({ id: e.id, name: e.name, weapon: !!e.weapon })).sort((x, y) => x.name.localeCompare(y.name))
				: [],
			acBonus: dm && canEdit ? (build.bonuses?.ac ?? 0) : null,
			training: dm && canEdit
				? {
						has: (build.bonuses?.weapons ?? []).map((id) => ({ id, name: lookup(id)?.name ?? id })),
						more: content.catalog().filter((e) => e.type === 'equipment' && e.weapon && !isProficient(build, e.id, lookup)).map((e) => ({ id: e.id, name: e.name })).sort((x, y) => x.name.localeCompare(y.name))
					}
				: null,
			acChange: c.acChange && { on: new Date(c.acChange.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }), text: c.acChange.text },
			reminders: gearReminders(build, c.items, lookup).map((i) => i.message)
		},
		request: requestFor(me, found, lookup),
		acLine: acLine(build, c.items, lookup),
		owner,
		draft: draft && {
			state,
			holder,
			dmNote,
			playerNote: imported?.playerNote ?? '',
			version: versionOf(draft),
			sections: !dm && holder === 'player' && imported?.before ? openPoints(imported.before, draft, { lookup, catalog: content.catalog() }) : [],
			changes: imported?.before ? buildChanges(wear(imported.before, c.items, lookup), wear(draft, c.items, lookup), lookup) : null
		},
		dm,
		canChange,
		swap: swaps.length ? swapTitle(swaps) : null,
		lastSwap: lastSwap && `Last swap, ${dateOf(lastSwap.at)}: ${swapText(lastSwap.swaps)}.`,
		tipsHidden: hiddenHelp(me.id).includes('tips'),
		importedFrom: imported?.from,
		people: dm ? members(me.campaignId) : [],
		ownerId: dm ? c.ownerId : null,
		sheet,
		actions: describeActions(build, c.items, sheet, content),
		play: shownPlay(me, found, sheet, lookup),
		review,
		...describeBuild(build, sheet, content)
	};
}) satisfies PageServerLoad;

/** A note from a form: '' when empty, undefined when it's too long. */
function noteFrom(form: FormData): string | undefined {
	const note = String(form.get('note') ?? '').trim();
	return note.length > 1000 ? undefined : note;
}

/** Who may decide on a request is checked where it's saved. The message goes next to the buttons. */
const answered = (result: { ok: true } | Refused, done: string) => (result.ok ? { done } : fail(400, { requestProblem: result.message }));

const ownerFrom = (form: FormData) => String(form.get('owner') ?? '') || null;

export const actions = {
	allow: async ({ locals, params, request }) => {
		const { me, character, draft, imported } = findAsDm(locals, params.id);
		const form = await request.formData();
		const reason = readReason(form.get('reason'));
		const open = openRequest(me.campaignId, params.id);
		const build = open?.proposed ?? character.build ?? draft;
		if (!reason) return fail(400, { problem: 'Write a short reason, at most 300 characters.' });
		const r = build && reviewBuild(build, loadContent(me.campaignId).lookup, imported, character.items);
		const issue = r && [...r.differences, ...r.problems].find((i) => i.code === form.get('code') && i.message === form.get('message'));
		if (!issue) return fail(400, { problem: 'That has changed since the page loaded. Look at the list again.' });
		const saved = (open ? changeRequestBuild : changeBuild)(me.campaignId, params.id, (b) => allow(b, issue, reason));
		if (!saved) return fail(400, { problem: OPEN_REQUEST });
		return { done: 'Allowed.' };
	},
	disallow: async ({ locals, params, request }) => {
		const { me } = findAsDm(locals, params.id);
		const form = await request.formData();
		const change = openRequest(me.campaignId, params.id) ? changeRequestBuild : changeBuild;
		if (!change(me.campaignId, params.id, (b) => disallow(b, { code: String(form.get('code')), message: String(form.get('message')), allowed: String(form.get('reason')) }))) return fail(400, { problem: OPEN_REQUEST });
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
		if (result === 'open-request') return fail(400, { problem: OPEN_REQUEST });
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

	// Requests to change an accepted character.
	acceptRequest: async ({ locals, params, request }) => {
		const { me, character } = find(locals, params.id);
		return answered(acceptRequest(me, params.id, String((await request.formData()).get('version') ?? '')), `Accepted. The sheet of ${character.name} is up to date.`);
	},
	returnRequest: async ({ locals, params, request }) => {
		const { me, owner } = find(locals, params.id);
		const form = await request.formData();
		return answered(returnRequest(me, params.id, { note: String(form.get('note') ?? ''), version: String(form.get('version') ?? '') }), `Returned to ${owner} with your note.`);
	},
	discardRequest: async ({ locals, params, request }) => {
		const { me, character } = find(locals, params.id);
		return answered(discardRequest(me, params.id, String((await request.formData()).get('version') ?? '')), `Discarded. ${character.name} stays as they are.`);
	},
	takeBackRequest: ({ locals, params }) => {
		const { me } = find(locals, params.id);
		return answered(takeBackRequest(me, params.id), 'You have it again. The DM no longer sees it.');
	},

	// The equipment list. Who may change it is checked where it's saved.
	item: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const change = itemChangeFrom(formValues(await request.formData()));
		if (!change) return fail(400, { itemProblem: "That didn't work. Reload the page and try again." });
		const result = changeItem(me, params.id, change);
		return result.ok ? { itemDone: result.message ?? '' } : fail(400, { itemProblem: result.message });
	},
	acBonus: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const bonus = String((await request.formData()).get('bonus') ?? '').trim();
		const result = setAcBonus(me, params.id, bonus ? Number(bonus) : 0);
		return result.ok ? { itemDone: result.message ?? '' } : fail(400, { itemProblem: result.message });
	},
	training: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const form = await request.formData();
		const result = setTraining(me, params.id, String(form.get('weapon') ?? ''), form.get('on') === 'yes');
		return result.ok ? { itemDone: result.message ?? '' } : fail(400, { itemProblem: result.message });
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
