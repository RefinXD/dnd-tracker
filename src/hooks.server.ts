import { error, redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { SESSION_COOKIE } from '#lib/server/auth/core.ts';
import { authConfig } from '#lib/server/auth/config.ts';
import { validateSession } from '#lib/server/auth/store.ts';

// Pages anyone can open. Everything else needs a signed-in account.
const PUBLIC = [/^\/login\/?$/, /^\/invite\//, /^\/reset\//];

export const handle: Handle = async ({ event, resolve }) => {
	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const config = authConfig();
		const user = config ? validateSession(token, config.sessionSecret) : undefined;
		if (user) event.locals.user = user;
		else event.cookies.delete(SESSION_COOKIE, { path: '/' });
	}

	const path = event.url.pathname;
	if (!event.locals.user && !PUBLIC.some((p) => p.test(path))) redirect(303, '/login');
	if (path === '/admin' || path.startsWith('/admin/')) {
		if (event.locals.user?.role !== 'dm') error(403, 'Only the DM can open this page.');
	}

	return resolve(event);
};
