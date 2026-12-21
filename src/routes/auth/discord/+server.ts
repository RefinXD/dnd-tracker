import { redirect } from '@sveltejs/kit';
import { STATE_COOKIE, authorizeUrl, randomToken } from '$lib/server/auth/core.ts';
import { requireConfig } from '$lib/server/auth/config.ts';
import type { RequestHandler } from './$types';

// Starts the Discord sign-in. The state cookie ties Discord's answer to this browser.
export const GET: RequestHandler = ({ url, cookies }) => {
	const config = requireConfig();
	const state = randomToken();
	cookies.set(STATE_COOKIE, state, { path: '/auth', httpOnly: true, sameSite: 'lax', maxAge: 600 });
	redirect(302, authorizeUrl(config.clientId, `${url.origin}/auth/discord/callback`, state));
};
