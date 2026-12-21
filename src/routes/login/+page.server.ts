import { redirect } from '@sveltejs/kit';
import { LOGIN_ERRORS } from '$lib/server/auth/core.ts';
import { missingSettings } from '$lib/server/auth/config.ts';
import type { PageServerLoad } from './$types';

export const load = (({ locals, url }) => {
	if (locals.user) redirect(303, '/');
	const code = url.searchParams.get('error');
	return {
		message: code ? (LOGIN_ERRORS[code] ?? LOGIN_ERRORS.discord) : null,
		missing: missingSettings()
	};
}) satisfies PageServerLoad;
