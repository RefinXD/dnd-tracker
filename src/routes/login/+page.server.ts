import { fail, redirect } from '@sveltejs/kit';
import { LOCKOUT_MINUTES, emailThrottle, ipThrottle, normalizeEmail } from '#lib/server/auth/core.ts';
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
		const typed = String(form.get('email') ?? '').slice(0, 254);
		const email = normalizeEmail(typed);
		const password = form.get('password');

		const emailKey = `email:${email ?? typed}`;
		const ipKey = `ip:${getClientAddress()}`;
		if (emailThrottle.blocked(emailKey) || ipThrottle.blocked(ipKey)) {
			return fail(429, { email: typed, message: `Too many wrong tries. Wait ${LOCKOUT_MINUTES} minutes, or ask the DM for a reset link.` });
		}

		const user = email && typeof password === 'string' ? await checkPassword(email, password) : undefined;
		if (!user) {
			emailThrottle.fail(emailKey);
			ipThrottle.fail(ipKey);
			return fail(400, { email: typed, message: "That email and password don't match an account." });
		}

		emailThrottle.clear(emailKey);
		signIn(cookies, user.id, config.sessionSecret);
		redirect(303, '/');
	}
} satisfies Actions;
