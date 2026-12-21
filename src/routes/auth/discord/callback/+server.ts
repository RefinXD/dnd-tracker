import { redirect } from '@sveltejs/kit';
import { INVITE_COOKIE, SESSION_COOKIE, STATE_COOKIE, safeEqual, type DiscordUser } from '$lib/server/auth/core.ts';
import { requireConfig } from '$lib/server/auth/config.ts';
import { exchangeCode, fetchUser, revokeToken } from '$lib/server/auth/discord.ts';
import { createSession, deleteExpiredSessions, login } from '$lib/server/auth/store.ts';
import { CAMPAIGN_ID } from '$lib/server/content.ts';
import type { RequestHandler } from './$types';

// Discord sends the browser back here with ?code&state (or ?error if the player cancelled).
export const GET: RequestHandler = async ({ url, cookies }) => {
	const config = requireConfig();
	const expected = cookies.get(STATE_COOKIE);
	const inviteToken = cookies.get(INVITE_COOKIE);
	cookies.delete(STATE_COOKIE, { path: '/auth' });

	if (url.searchParams.get('error')) redirect(303, '/login?error=denied');
	const code = url.searchParams.get('code');
	if (!code || !safeEqual(url.searchParams.get('state') ?? undefined, expected)) redirect(303, '/login?error=state');

	let who: DiscordUser;
	try {
		const accessToken = await exchangeCode(code, `${url.origin}/auth/discord/callback`, config.clientId, config.clientSecret);
		who = await fetchUser(accessToken);
		void revokeToken(accessToken, config.clientId, config.clientSecret);
	} catch (e) {
		console.error(e);
		redirect(303, '/login?error=discord');
	}

	const result = login(who, { dmDiscordId: config.dmDiscordId, campaignId: CAMPAIGN_ID, inviteToken, secret: config.sessionSecret });
	cookies.delete(INVITE_COOKIE, { path: '/auth' });
	if (!result.ok) redirect(303, `/login?error=${result.reason}`);

	deleteExpiredSessions();
	const session = createSession(result.userId, config.sessionSecret);
	cookies.set(SESSION_COOKIE, session.token, { path: '/', httpOnly: true, sameSite: 'lax', expires: session.expiresAt });
	redirect(303, '/');
};
