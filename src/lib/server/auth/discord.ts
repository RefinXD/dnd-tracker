// The two Discord API calls login needs: swap the code for a token, then read who signed in.
import type { DiscordUser } from './core.ts';

const API = 'https://discord.com/api/v10';

export async function exchangeCode(code: string, redirectUri: string, clientId: string, clientSecret: string): Promise<string> {
	const res = await fetch(`${API}/oauth2/token`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
		body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, client_secret: clientSecret })
	});
	if (!res.ok) throw new Error(`Discord token exchange failed: HTTP ${res.status}`);
	const body = (await res.json()) as { access_token?: string };
	if (!body.access_token) throw new Error('Discord token exchange returned no access token');
	return body.access_token;
}

export async function fetchUser(accessToken: string): Promise<DiscordUser> {
	const res = await fetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } });
	if (!res.ok) throw new Error(`Discord user lookup failed: HTTP ${res.status}`);
	const u = (await res.json()) as DiscordUser;
	if (!u?.id || !u.username) throw new Error('Discord user lookup returned no id');
	return { id: String(u.id), username: u.username, global_name: u.global_name ?? null };
}

/** We only need the token once, so hand it back to Discord straight away. Failures are harmless. */
export async function revokeToken(accessToken: string, clientId: string, clientSecret: string): Promise<void> {
	await fetch(`${API}/oauth2/token/revoke`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ token: accessToken, token_type_hint: 'access_token', client_id: clientId, client_secret: clientSecret })
	}).catch(() => undefined);
}
