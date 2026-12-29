import { fail, redirect } from '@sveltejs/kit';
import { LINK_ERRORS, cleanName, linkState, passwordProblem } from '#lib/server/auth/core.ts';
import { requireConfig, signIn } from '#lib/server/auth/config.ts';
import { findInvite, signup } from '#lib/server/auth/store.ts';
import { CAMPAIGN_ID } from '#lib/server/content.ts';
import { giveCharacter, unclaimed } from '#lib/server/party/store.ts';
import type { Actions, PageServerLoad } from './$types';

// A one-time invite link from the DM: the player picks a username and password, and is signed in.
export const load = (({ params, locals }) => {
	if (locals.user) return { state: 'signed-in' as const, message: null, character: null };
	const config = requireConfig();
	const invite = findInvite(params.token, config.sessionSecret);
	const state = linkState(invite, new Date());
	const character = state === 'ok' && invite?.characterId ? (unclaimed(CAMPAIGN_ID).find((c) => c.id === invite.characterId)?.name ?? null) : null;
	return { state, character, message: state === 'ok' ? null : LINK_ERRORS[`invite-${state}`] };
}) satisfies PageServerLoad;

export const actions = {
	default: async ({ params, request, cookies }) => {
		const config = requireConfig();
		const form = await request.formData();
		const values = { name: String(form.get('name') ?? '').slice(0, 64) };

		const name = cleanName(form.get('name'));
		if (!name) return fail(400, { ...values, problem: 'Choose a username of 1 to 64 characters.' });
		const problem = passwordProblem(form.get('password'), form.get('confirm'));
		if (problem) return fail(400, { ...values, problem });

		const characterId = findInvite(params.token, config.sessionSecret)?.characterId;
		const result = await signup({ inviteToken: params.token, password: String(form.get('password')), name, campaignId: CAMPAIGN_ID, secret: config.sessionSecret });
		if (!result.ok) return fail(400, { ...values, problem: LINK_ERRORS[result.reason] });

		// If someone else got the character meanwhile, they join without one: the home page says so, to them and to the DM.
		if (characterId) giveCharacter(CAMPAIGN_ID, characterId, result.userId);
		signIn(cookies, result.userId, config.sessionSecret);
		redirect(303, '/');
	}
} satisfies Actions;
