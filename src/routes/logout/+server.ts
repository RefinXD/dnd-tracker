import { redirect } from '@sveltejs/kit';
import { SESSION_COOKIE } from '$lib/server/auth/core.ts';
import { authConfig } from '$lib/server/auth/config.ts';
import { deleteSession } from '$lib/server/auth/store.ts';
import type { RequestHandler } from './$types';

// POST only, so a link or image elsewhere can't sign someone out. SvelteKit's origin check covers the form post.
export const POST: RequestHandler = ({ cookies }) => {
	const token = cookies.get(SESSION_COOKIE);
	const config = authConfig();
	if (token && config) deleteSession(token, config.sessionSecret);
	cookies.delete(SESSION_COOKIE, { path: '/' });
	redirect(303, '/login');
};
