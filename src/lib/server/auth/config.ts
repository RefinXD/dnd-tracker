// Login settings from .env, read at request time so a restart isn't needed to fix a typo in dev.
import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { readConfig, type AuthConfig } from './core.ts';

export function authConfig(): AuthConfig | undefined {
	return readConfig(env).config;
}

export function missingSettings(): string[] {
	return readConfig(env).missing;
}

/** For routes that can't work without login settings: a 500 that says which .env values to fill in. */
export function requireConfig(): AuthConfig {
	const { config, missing } = readConfig(env);
	if (!config) error(500, `Discord login isn't set up. Fill in these values in .env and restart: ${missing.join(', ')}`);
	return config;
}
