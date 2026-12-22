import { fail, redirect } from '@sveltejs/kit';
import { LINK_ERRORS, cleanName, linkState, normalizeEmail, passwordProblem } from '$lib/server/auth/core.ts';
import { requireConfig, signIn } from '$lib/server/auth/config.ts';
import { findInvite, signup } from '$lib/server/auth/store.ts';
import { CAMPAIGN_ID } from '$lib/server/content.ts';
import type { Actions, PageServerLoad } from './$types';

// A one-time invite link from the DM: the player picks a name, email and password, and is signed in.
export const load = (({ params, locals }) => {
	if (locals.user) return { state: 'signed-in' as const, message: null };
	const config = requireConfig();
	const state = linkState(findInvite(params.token, config.sessionSecret), new Date());
	return { state, message: state === 'ok' ? null : LINK_ERRORS[`invite-${state}`] };
}) satisfies PageServerLoad;

export const actions = {
	default: async ({ params, request, cookies }) => {
		const config = requireConfig();
		const form = await request.formData();
		const values = { name: String(form.get('name') ?? '').slice(0, 64), email: String(form.get('email') ?? '').slice(0, 254) };

		const name = cleanName(form.get('name'));
		if (!name) return fail(400, { ...values, problem: 'Enter the name the party knows you by.' });
		const email = normalizeEmail(form.get('email'));
		if (!email) return fail(400, { ...values, problem: "That email address doesn't look right." });
		const problem = passwordProblem(form.get('password'), form.get('confirm'));
		if (problem) return fail(400, { ...values, problem });

		const result = await signup({ inviteToken: params.token, email, password: String(form.get('password')), name, campaignId: CAMPAIGN_ID, secret: config.sessionSecret });
		if (!result.ok) return fail(400, { ...values, problem: LINK_ERRORS[result.reason] });

		signIn(cookies, result.userId, config.sessionSecret);
		redirect(303, '/');
	}
} satisfies Actions;
