// Login rules: passwords, invites, reset links and the wrong-guess limit.
// Kept free of SvelteKit and the database so they run under plain `node --test`.
// The database side is in ./store.ts.
import { createHmac, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

export const SESSION_COOKIE = 'session';

export const SESSION_DAYS = 30;
export const INVITE_DAYS = 7;
export const RESET_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

export const sessionExpiry = (now: Date) => new Date(now.getTime() + SESSION_DAYS * 24 * HOUR_MS);
export const inviteExpiry = (now: Date) => new Date(now.getTime() + INVITE_DAYS * 24 * HOUR_MS);
export const resetExpiry = (now: Date) => new Date(now.getTime() + RESET_HOURS * HOUR_MS);

/** A random, URL-safe token for a session cookie, an invite link or a reset link (256 bits). */
export const randomToken = () => randomBytes(32).toString('base64url');

/**
 * What the database stores for a session, invite or reset token: an HMAC keyed with SESSION_SECRET.
 * A copy of the database alone can't be turned back into a working cookie or link.
 */
export function hashToken(token: string, secret: string): string {
	return createHmac('sha256', secret).update(token).digest('hex');
}

// ---- Settings ----

export interface AuthConfig {
	sessionSecret: string;
}

/** Reads the login settings from an env object and lists anything missing, so the app can say what to fix. */
export function readConfig(env: Record<string, string | undefined>): { config?: AuthConfig; missing: string[] } {
	const sessionSecret = env.SESSION_SECRET?.trim() ?? '';
	if (sessionSecret.length < 32) return { missing: ['SESSION_SECRET (at least 32 characters)'] };
	return { config: { sessionSecret }, missing: [] };
}

// ---- Passwords: scrypt from Node itself, so there's no native package to build. ----

/** One of the settings OWASP recommends for scrypt: 32 MB of memory, three times over. */
const SCRYPT = { N: 2 ** 15, r: 8, p: 3, keylen: 32 };

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
	return new Promise((resolve, reject) => scrypt(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))));
}

const scryptOpts = (N: number, r: number, p: number): ScryptOptions => ({ N, r, p, maxmem: 256 * N * r });

/** Stored as `scrypt$N$r$p$salt$hash`, so the cost can be raised later without breaking old passwords. */
export async function hashPassword(password: string): Promise<string> {
	const salt = randomBytes(16);
	const { N, r, p, keylen } = SCRYPT;
	const key = await scryptAsync(password.normalize('NFKC'), salt, keylen, scryptOpts(N, r, p));
	return ['scrypt', N, r, p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [algo, n, r, p, salt, hash] = stored.split('$');
	if (algo !== 'scrypt' || !salt || !hash) return false;
	const expected = Buffer.from(hash, 'base64');
	const N = Number(n), R = Number(r), P = Number(p);
	if (!Number.isInteger(N) || !Number.isInteger(R) || !Number.isInteger(P) || expected.length < 16) return false;
	const key = await scryptAsync(password.normalize('NFKC'), Buffer.from(salt, 'base64'), expected.length, scryptOpts(N, R, P));
	return timingSafeEqual(key, expected);
}

/** Whether a hash was made with other settings than today's. A new one needs the password itself, so that happens at sign-in. */
export const needsRehash = (stored: string) => !stored.startsWith(`scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$`);

/** A real hash of a random password, checked when a username isn't found so the answer takes as long either way. */
let dummy: Promise<string> | undefined;
export const dummyHash = () => (dummy ??= hashPassword(randomToken()));

// ---- Form checks ----

export const MIN_PASSWORD = 10;
const MAX_PASSWORD = 200;

export function passwordProblem(password: unknown, confirm: unknown): string | undefined {
	if (typeof password !== 'string' || password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for the password.`;
	if (password.length > MAX_PASSWORD) return `Use at most ${MAX_PASSWORD} characters for the password.`;
	if (password !== confirm) return "The two passwords don't match.";
	return undefined;
}

/** A username as the party sees it. Invisible characters are refused, so nobody can pass as someone else. */
export function cleanName(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const name = raw.trim().replace(/\s+/g, ' ');
	return name.length >= 1 && name.length <= 64 && !/\p{C}/u.test(name) ? name : undefined;
}

/** The form a username is stored and looked up in, so capitals and spacing don't matter when signing in. */
export const usernameOf = (raw: unknown): string | undefined => cleanName(raw)?.normalize('NFKC').toLowerCase();

// ---- One-time links (invites and password resets) ----

export interface StoredLink {
	usedBy?: string | null;
	expiresAt: Date;
}

export type LinkState = 'ok' | 'not-found' | 'used' | 'expired';

export function linkState(link: StoredLink | undefined, now: Date): LinkState {
	if (!link) return 'not-found';
	if (link.usedBy) return 'used';
	if (link.expiresAt.getTime() <= now.getTime()) return 'expired';
	return 'ok';
}

export type Role = 'dm' | 'player';

export interface StoredInvite extends StoredLink {
	campaignId: string;
}

/** The database operations joining with an invite needs. Drizzle in ./store.ts, in memory in the tests. */
export interface SignupStore {
	findInvite(tokenHash: string): StoredInvite | undefined;
	usernameTaken(username: string): boolean;
	createUser(user: { username: string; passwordHash: string; name: string; role: Role; campaignId: string }): string;
	/** Marks the invite used by this user. Returns false if someone else used it first. */
	claimInvite(tokenHash: string, userId: string): boolean;
}

export type SignupResult = { ok: true; userId: string } | { ok: false; reason: 'invite-not-found' | 'invite-used' | 'invite-expired' | 'username-taken' };

export class InviteRace extends Error {}

/**
 * Joins the campaign as a player with an invite. Call it inside one database transaction:
 * it throws InviteRace if another sign-up claimed the invite first, so the new user is rolled back.
 */
export function signupWithInvite(
	store: SignupStore,
	input: { inviteHash: string; passwordHash: string; name: string; campaignId: string; now: Date }
): SignupResult {
	const invite = store.findInvite(input.inviteHash);
	const state = invite && invite.campaignId === input.campaignId ? linkState(invite, input.now) : 'not-found';
	if (state !== 'ok') return { ok: false, reason: `invite-${state}` as const };
	const username = usernameOf(input.name);
	if (!username || store.usernameTaken(username)) return { ok: false, reason: 'username-taken' };
	const userId = store.createUser({ username, passwordHash: input.passwordHash, name: input.name, role: 'player', campaignId: input.campaignId });
	if (!store.claimInvite(input.inviteHash, userId)) throw new InviteRace('Invite was claimed by someone else');
	return { ok: true, userId };
}

// ---- Wrong-guess limit ----

/**
 * Counts failed sign-ins per key (a username, or an IP address) in a sliding window, in memory.
 * The app runs as one process, so this is enough; a restart clears it.
 */
export class Throttle {
	private fails = new Map<string, number[]>();
	private readonly limit: number;
	private readonly windowMs: number;
	constructor(limit: number, windowMs: number) {
		this.limit = limit;
		this.windowMs = windowMs;
	}

	private recent(key: string, now: number): number[] {
		const list = (this.fails.get(key) ?? []).filter((t) => now - t < this.windowMs);
		if (list.length) this.fails.set(key, list);
		else this.fails.delete(key);
		return list;
	}

	blocked(key: string, now = Date.now()): boolean {
		return this.recent(key, now).length >= this.limit;
	}

	fail(key: string, now = Date.now()) {
		this.fails.set(key, [...this.recent(key, now), now]);
	}

	clear(key: string) {
		this.fails.delete(key);
	}
}

export const LOCKOUT_MINUTES = 15;
/** 5 wrong passwords for one username, or 20 from one address, in 15 minutes. */
export const usernameThrottle = new Throttle(5, LOCKOUT_MINUTES * 60 * 1000);
export const ipThrottle = new Throttle(20, LOCKOUT_MINUTES * 60 * 1000);

export const LINK_ERRORS: Record<string, string> = {
	'invite-not-found': "That invite link isn't valid. Ask the DM for a new one.",
	'invite-used': 'That invite link has already been used. Ask the DM for a new one.',
	'invite-expired': 'That invite link has expired. Ask the DM for a new one.',
	'reset-not-found': "That reset link isn't valid. Ask the DM for a new one.",
	'reset-used': 'That reset link has already been used. Ask the DM for a new one.',
	'reset-expired': 'That reset link has expired. Ask the DM for a new one.',
	'username-taken': 'Someone already uses that username. Choose another one.'
};
