// Login settings from .env, read at request time so a restart isn't needed to fix a typo in dev.
import { error, type Cookies } from '@sveltejs/kit';
import { SESSION_SECRET } from '$app/env/private';
import { SESSION_COOKIE, readConfig, type AuthConfig } from './core.ts';
import { createSession } from './store.ts';

export function authConfig(): AuthConfig | undefined {
	return readConfig({ SESSION_SECRET }).config;
}

export function missingSettings(): string[] {
	return readConfig({ SESSION_SECRET }).missing;
}

/** For routes that can't work without login settings: a 500 that says which .env values to fill in. */
export function requireConfig(): AuthConfig {
	const { config, missing } = readConfig({ SESSION_SECRET });
	if (!config) error(500, `Login isn't set up. Fill in these values in .env and restart: ${missing.join(', ')}`);
	return config;
}

/** Starts a 30-day session and sets the HTTP-only cookie (Secure everywhere except http://localhost). */
export function signIn(cookies: Cookies, userId: string, secret: string) {
	const session = createSession(userId, secret);
	cookies.set(SESSION_COOKIE, session.token, { path: '/', httpOnly: true, sameSite: 'lax', expires: session.expiresAt });
}
