import { fail, redirect } from '@sveltejs/kit';
import { LOCKOUT_MINUTES, ipThrottle, usernameOf, usernameThrottle } from '#lib/server/auth/core.ts';
import { missingSettings, requireConfig, signIn } from '#lib/server/auth/config.ts';
import { checkPassword } from '#lib/server/auth/store.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (({ locals }) => {
	if (locals.user) redirect(303, '/');
	return { missing: missingSettings() };
}) satisfies PageServerLoad;

export const actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		const config = requireConfig();
		const form = await request.formData();
		const typed = String(form.get('username') ?? '').slice(0, 64);
		const username = usernameOf(typed);
		const password = form.get('password');

		const nameKey = `name:${username ?? typed}`;
		const ipKey = `ip:${getClientAddress()}`;
		if (usernameThrottle.blocked(nameKey) || ipThrottle.blocked(ipKey)) {
			return fail(429, { username: typed, message: `Too many wrong tries. Wait ${LOCKOUT_MINUTES} minutes, or ask the DM for a reset link.` });
		}

		const user = username && typeof password === 'string' ? await checkPassword(username, password) : undefined;
		if (!user) {
			usernameThrottle.fail(nameKey);
			ipThrottle.fail(ipKey);
			return fail(400, { username: typed, message: "That username and password don't match an account." });
		}

		usernameThrottle.clear(nameKey);
		signIn(cookies, user.id, config.sessionSecret);
		redirect(303, '/');
	}
} satisfies Actions;
