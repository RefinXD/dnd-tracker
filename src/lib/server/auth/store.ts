// Database side of login: users, invites and sessions through Drizzle.
import { and, eq, gt, isNull, lte } from 'drizzle-orm';
import { db, schema } from '../db/index.ts';
import {
	hashToken,
	inviteExpiry,
	randomToken,
	resolveLogin,
	sessionExpiry,
	type DiscordUser,
	type LoginResult,
	type LoginStore,
	type Role
} from './core.ts';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function loginStore(tx: Tx): LoginStore {
	const { users, invites, campaigns } = schema;
	return {
		findUserByDiscordId: (discordId) =>
			tx.select({ id: users.id, role: users.role }).from(users).where(eq(users.discordId, discordId)).get(),
		findInvite: (tokenHash) =>
			tx
				.select({ campaignId: invites.campaignId, usedBy: invites.usedBy, expiresAt: invites.expiresAt })
				.from(invites)
				.where(eq(invites.token, tokenHash))
				.get(),
		createUser(u) {
			const id = crypto.randomUUID();
			tx.insert(users).values({ id, ...u }).run();
			return id;
		},
		updateUser(id, patch) {
			tx.update(users).set(patch).where(eq(users.id, id)).run();
		},
		claimInvite(tokenHash, userId) {
			const r = tx
				.update(invites)
				.set({ usedBy: userId })
				.where(and(eq(invites.token, tokenHash), isNull(invites.usedBy)))
				.run();
			return r.changes === 1;
		},
		ensureCampaign(campaignId) {
			tx.insert(campaigns)
				.values({ id: campaignId, name: 'Main campaign', options: { multiclassing: true, feats: true, customOrigin: true } })
				.onConflictDoNothing()
				.run();
		}
	};
}

/** Runs the login rules in one transaction. An invite lost to a simultaneous sign-in counts as used. */
export function login(
	who: DiscordUser,
	opts: { dmDiscordId: string; campaignId: string; inviteToken?: string; secret: string; now?: Date }
): LoginResult {
	const inviteHash = opts.inviteToken ? hashToken(opts.inviteToken, opts.secret) : undefined;
	try {
		return db.transaction((tx) =>
			resolveLogin(loginStore(tx), who, { dmDiscordId: opts.dmDiscordId, campaignId: opts.campaignId, inviteHash, now: opts.now ?? new Date() })
		);
	} catch (e) {
		if (e instanceof Error && e.message.startsWith('Invite was claimed')) return { ok: false, reason: 'invite-used' };
		throw e;
	}
}

// ---- Sessions: the cookie holds a random token; the table holds only its HMAC. ----

export function createSession(userId: string, secret: string, now = new Date()) {
	const token = randomToken();
	const expiresAt = sessionExpiry(now);
	db.insert(schema.sessions).values({ id: hashToken(token, secret), userId, expiresAt }).run();
	return { token, expiresAt };
}

export interface SessionUser {
	id: string;
	name: string;
	role: Role;
	campaignId: string;
}

export function validateSession(token: string, secret: string, now = new Date()): SessionUser | undefined {
	const { sessions, users } = schema;
	const row = db
		.select({ id: users.id, name: users.name, role: users.role, campaignId: users.campaignId, expiresAt: sessions.expiresAt })
		.from(sessions)
		.innerJoin(users, eq(sessions.userId, users.id))
		.where(eq(sessions.id, hashToken(token, secret)))
		.get();
	if (!row) return undefined;
	if (row.expiresAt.getTime() <= now.getTime()) {
		deleteSession(token, secret);
		return undefined;
	}
	const { expiresAt: _, ...user } = row;
	return user;
}

export function deleteSession(token: string, secret: string) {
	db.delete(schema.sessions).where(eq(schema.sessions.id, hashToken(token, secret))).run();
}

export function deleteExpiredSessions(now = new Date()) {
	db.delete(schema.sessions).where(lte(schema.sessions.expiresAt, now)).run();
}

// ---- Invites and players, for the DM's admin page. ----

export function createInvite(campaignId: string, createdBy: string, secret: string, now = new Date()) {
	const token = randomToken();
	const expiresAt = inviteExpiry(now);
	db.insert(schema.invites).values({ token: hashToken(token, secret), campaignId, createdBy, expiresAt }).run();
	return { token, expiresAt };
}

/** Looks an invite up by the raw token from its link. */
export function findInvite(token: string, secret: string) {
	return db.select().from(schema.invites).where(eq(schema.invites.token, hashToken(token, secret))).get();
}

/** Invites nobody has used yet that haven't expired. The table only holds hashes, so links can't be shown again. */
export function openInvites(campaignId: string, now = new Date()) {
	const { invites } = schema;
	return db
		.select({ id: invites.token, expiresAt: invites.expiresAt, createdAt: invites.createdAt })
		.from(invites)
		.where(and(eq(invites.campaignId, campaignId), isNull(invites.usedBy), gt(invites.expiresAt, now)))
		.all();
}

export function revokeInvite(campaignId: string, tokenHash: string) {
	const { invites } = schema;
	db.delete(invites).where(and(eq(invites.campaignId, campaignId), eq(invites.token, tokenHash), isNull(invites.usedBy))).run();
}

export function listUsers(campaignId: string) {
	const { users } = schema;
	return db
		.select({ id: users.id, name: users.name, role: users.role, discordId: users.discordId, createdAt: users.createdAt })
		.from(users)
		.where(eq(users.campaignId, campaignId))
		.all();
}

/**
 * Removes a player: signs them out everywhere and deletes their account.
 * Their characters stay in the party, unowned, so nothing about the campaign is lost; a new invite lets them back in.
 * The DM can't be removed this way.
 */
export function removePlayer(campaignId: string, userId: string): boolean {
	const { users, sessions, invites, characters, entries } = schema;
	return db.transaction((tx) => {
		const u = tx.select().from(users).where(and(eq(users.id, userId), eq(users.campaignId, campaignId))).get();
		if (!u || u.role !== 'player') return false;
		tx.delete(sessions).where(eq(sessions.userId, userId)).run();
		tx.delete(invites).where(eq(invites.usedBy, userId)).run(); // a used link must never work again
		tx.update(characters).set({ ownerId: null }).where(eq(characters.ownerId, userId)).run();
		tx.update(entries).set({ suggestedBy: null }).where(eq(entries.suggestedBy, userId)).run();
		tx.delete(users).where(eq(users.id, userId)).run();
		return true;
	});
}
