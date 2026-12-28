// Environment variables the app reads through $app/env/private (values come from .env in dev).
import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	// Optional here so the app still starts without it and the login page can say what's missing (see readConfig).
	SESSION_SECRET: { schema: (value: string | undefined) => value }
});
