import { fail, redirect } from '@sveltejs/kit';
import { LINK_ERRORS, linkState, passwordProblem } from '#lib/server/auth/core.ts';
import { requireConfig, signIn } from '#lib/server/auth/config.ts';
import { findReset, useReset } from '#lib/server/auth/store.ts';
import type { Actions, PageServerLoad } from './$types';

// A one-time reset link from the DM: the player sets a new password and is signed in; other sessions end.
export const load = (({ params }) => {
	const config = requireConfig();
	const link = findReset(params.token, config.sessionSecret);
	const state = linkState(link, new Date());
	return { state, name: state === 'ok' ? link!.name : null, message: state === 'ok' ? null : LINK_ERRORS[`reset-${state}`] };
}) satisfies PageServerLoad;

export const actions = {
	default: async ({ params, request, cookies }) => {
		const config = requireConfig();
		const form = await request.formData();
		const problem = passwordProblem(form.get('password'), form.get('confirm'));
		if (problem) return fail(400, { problem });

		const userId = await useReset(params.token, String(form.get('password')), config.sessionSecret);
		if (!userId) return fail(400, { problem: LINK_ERRORS['reset-used'] });

		signIn(cookies, userId, config.sessionSecret);
		redirect(303, '/');
	}
} satisfies Actions;
