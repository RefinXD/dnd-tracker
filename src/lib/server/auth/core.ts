// Login rules for slice 2, kept free of SvelteKit and the database so they run under plain `node --test`.
// The database side is in ./store.ts; the Discord HTTP calls are in ./discord.ts.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'session';
export const STATE_COOKIE = 'oauth_state';
export const INVITE_COOKIE = 'invite';

export const SESSION_DAYS = 30;
export const INVITE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const sessionExpiry = (now: Date) => new Date(now.getTime() + SESSION_DAYS * DAY_MS);
export const inviteExpiry = (now: Date) => new Date(now.getTime() + INVITE_DAYS * DAY_MS);

/** A random, URL-safe token for a session cookie, an invite link or the OAuth state (256 bits). */
export const randomToken = () => randomBytes(32).toString('base64url');

/**
 * What the database stores for a session or invite token: an HMAC keyed with SESSION_SECRET.
 * A copy of the database alone can't be turned back into a working cookie or invite link.
 */
export function hashToken(token: string, secret: string): string {
	return createHmac('sha256', secret).update(token).digest('hex');
}

/** Constant-time string comparison, for the OAuth state check. */
export function safeEqual(a: string | undefined, b: string | undefined): boolean {
	if (!a || !b) return false;
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}

export interface AuthConfig {
	clientId: string;
	clientSecret: string;
	dmDiscordId: string;
	sessionSecret: string;
}

/** Reads the login settings from an env object and lists anything missing, so the app can say what to fix. */
export function readConfig(env: Record<string, string | undefined>): { config?: AuthConfig; missing: string[] } {
	const config = {
		clientId: env.DISCORD_CLIENT_ID?.trim() ?? '',
		clientSecret: env.DISCORD_CLIENT_SECRET?.trim() ?? '',
		dmDiscordId: env.DM_DISCORD_ID?.trim() ?? '',
		sessionSecret: env.SESSION_SECRET?.trim() ?? ''
	};
	const missing: string[] = [];
	if (!config.clientId) missing.push('DISCORD_CLIENT_ID');
	if (!config.clientSecret) missing.push('DISCORD_CLIENT_SECRET');
	if (!/^\d{15,22}$/.test(config.dmDiscordId)) missing.push('DM_DISCORD_ID (your numeric Discord user ID)');
	if (config.sessionSecret.length < 32) missing.push('SESSION_SECRET (at least 32 characters)');
	return missing.length ? { missing } : { config, missing };
}

/** Discord's authorize page, asking for the `identify` scope only (no bot, no server permissions). */
export function authorizeUrl(clientId: string, redirectUri: string, state: string): string {
	const q = new URLSearchParams({ response_type: 'code', client_id: clientId, scope: 'identify', redirect_uri: redirectUri, state, prompt: 'none' });
	return `https://discord.com/oauth2/authorize?${q}`;
}

export interface DiscordUser {
	id: string;
	username: string;
	global_name?: string | null;
}

export const displayName = (u: DiscordUser) => (u.global_name?.trim() || u.username).slice(0, 64);

export type Role = 'dm' | 'player';

export interface StoredUser {
	id: string;
	role: Role;
}

export interface StoredInvite {
	campaignId: string;
	usedBy: string | null;
	expiresAt: Date;
}

/** The database operations a login needs. Implemented with Drizzle in ./store.ts, and in memory in the tests. */
export interface LoginStore {
	findUserByDiscordId(discordId: string): StoredUser | undefined;
	findInvite(tokenHash: string): StoredInvite | undefined;
	createUser(user: { discordId: string; name: string; role: Role; campaignId: string }): string;
	updateUser(id: string, patch: { name: string; role: Role }): void;
	/** Marks the invite used by this user. Returns false if someone else used it first. */
	claimInvite(tokenHash: string, userId: string): boolean;
	ensureCampaign(campaignId: string): void;
}

export type LoginResult =
	| { ok: true; userId: string; created: boolean }
	| { ok: false; reason: 'not-invited' | 'invite-used' | 'invite-expired' };

/**
 * Decides who a Discord account is in this app. Call it inside one database transaction.
 * 1. Known account: signs in (name refreshed; the DM's account always keeps the DM role).
 * 2. DM_DISCORD_ID: becomes the DM on first login.
 * 3. Anyone else needs an unused, unexpired invite for this campaign, which they then own.
 */
export function resolveLogin(
	store: LoginStore,
	who: DiscordUser,
	opts: { dmDiscordId: string; campaignId: string; inviteHash?: string; now: Date }
): LoginResult {
	const name = displayName(who);
	const isDm = who.id === opts.dmDiscordId;

	const existing = store.findUserByDiscordId(who.id);
	if (existing) {
		store.updateUser(existing.id, { name, role: isDm ? 'dm' : existing.role });
		return { ok: true, userId: existing.id, created: false };
	}

	if (isDm) {
		store.ensureCampaign(opts.campaignId);
		const userId = store.createUser({ discordId: who.id, name, role: 'dm', campaignId: opts.campaignId });
		return { ok: true, userId, created: true };
	}

	if (!opts.inviteHash) return { ok: false, reason: 'not-invited' };
	const invite = store.findInvite(opts.inviteHash);
	if (!invite || invite.campaignId !== opts.campaignId) return { ok: false, reason: 'not-invited' };
	if (invite.usedBy) return { ok: false, reason: 'invite-used' };
	if (invite.expiresAt.getTime() <= opts.now.getTime()) return { ok: false, reason: 'invite-expired' };

	const userId = store.createUser({ discordId: who.id, name, role: 'player', campaignId: opts.campaignId });
	if (!store.claimInvite(opts.inviteHash, userId)) throw new Error('Invite was claimed by someone else');
	return { ok: true, userId, created: true };
}

/** Whether an invite link can still be used, for the invite landing page. */
export function inviteState(invite: StoredInvite | undefined, now: Date): 'ok' | 'not-invited' | 'invite-used' | 'invite-expired' {
	if (!invite) return 'not-invited';
	if (invite.usedBy) return 'invite-used';
	if (invite.expiresAt.getTime() <= now.getTime()) return 'invite-expired';
	return 'ok';
}

export const LOGIN_ERRORS: Record<string, string> = {
	'not-invited': "That Discord account hasn't been invited. Ask the DM for an invite link, open it, then sign in.",
	'invite-used': 'That invite link has already been used. Ask the DM for a new one.',
	'invite-expired': 'That invite link has expired. Ask the DM for a new one.',
	state: 'The sign-in took too long or was opened in another browser. Please try again.',
	denied: 'Discord sign-in was cancelled.',
	discord: "Discord didn't answer as expected. Please try again in a minute."
};
