import { error } from '@sveltejs/kit';

/** The signed-in user. src/hooks.server.ts already sends everyone else to /login. */
export function requireUser(locals: App.Locals) {
	if (!locals.user) error(401, 'Sign in first.');
	return locals.user;
}
