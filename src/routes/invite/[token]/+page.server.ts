import { INVITE_COOKIE, inviteState, LOGIN_ERRORS } from '$lib/server/auth/core.ts';
import { requireConfig } from '$lib/server/auth/config.ts';
import { findInvite } from '$lib/server/auth/store.ts';
import type { PageServerLoad } from './$types';

// A one-time invite link from the DM. Opening it remembers the invite for an hour, then the player signs in with Discord.
export const load = (({ params, cookies, locals }) => {
	if (locals.user) return { state: 'signed-in' as const, message: null };
	const config = requireConfig();
	const state = inviteState(findInvite(params.token, config.sessionSecret), new Date());
	if (state !== 'ok') return { state, message: LOGIN_ERRORS[state] };
	cookies.set(INVITE_COOKIE, params.token, { path: '/auth', httpOnly: true, sameSite: 'lax', maxAge: 3600 });
	return { state, message: null };
}) satisfies PageServerLoad;
