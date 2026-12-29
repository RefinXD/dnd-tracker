// Database side of login: users, invites, reset links and sessions through Drizzle.
import { and, eq, gt, isNull, lte } from 'drizzle-orm';
import { db, schema } from '../db/index.ts';
import type { Hideable } from '../../onboarding.ts';
import {
	InviteRace,
	dummyHash,
	hashPassword,
	hashToken,
	inviteExpiry,
	needsRehash,
	randomToken,
	resetExpiry,
	sessionExpiry,
	signupWithInvite,
	usernameOf,
	verifyPassword,
	type Role,
	type SignupResult,
	type SignupStore
} from './core.ts';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// ---- Signing in ----

/** The user for this username and password, or undefined. Takes about as long whether or not the username exists. */
export async function checkPassword(username: string, password: string) {
	const user = db.select().from(schema.users).where(eq(schema.users.username, username)).get();
	const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash()));
	if (!ok || !user) return undefined;
	if (needsRehash(user.passwordHash)) {
		const passwordHash = await hashPassword(password);
		// Only if it's still the same hash: the password may have been reset in the meantime.
		db.update(schema.users)
			.set({ passwordHash })
			.where(and(eq(schema.users.id, user.id), eq(schema.users.passwordHash, user.passwordHash)))
			.run();
	}
	return user;
}

// ---- Joining with an invite ----

function signupStore(tx: Tx): SignupStore {
	const { users, invites } = schema;
	return {
		findInvite: (tokenHash) =>
			tx
				.select({ campaignId: invites.campaignId, usedBy: invites.usedBy, expiresAt: invites.expiresAt })
				.from(invites)
				.where(eq(invites.token, tokenHash))
				.get(),
		usernameTaken: (username) => !!tx.select({ id: users.id }).from(users).where(eq(users.username, username)).get(),
		createUser(u) {
			const id = crypto.randomUUID();
			tx.insert(users).values({ id, ...u }).run();
			return id;
		},
		claimInvite(tokenHash, userId) {
			const r = tx
				.update(invites)
				.set({ usedBy: userId })
				.where(and(eq(invites.token, tokenHash), isNull(invites.usedBy)))
				.run();
			return r.changes === 1;
		}
	};
}

export async function signup(input: { inviteToken: string; password: string; name: string; campaignId: string; secret: string }): Promise<SignupResult> {
	const passwordHash = await hashPassword(input.password);
	const inviteHash = hashToken(input.inviteToken, input.secret);
	try {
		return db.transaction((tx) =>
			signupWithInvite(signupStore(tx), { inviteHash, passwordHash, name: input.name, campaignId: input.campaignId, now: new Date() })
		);
	} catch (e) {
		if (e instanceof InviteRace) return { ok: false, reason: 'invite-used' };
		throw e;
	}
}

// ---- The DM's account (scripts/create-dm.ts) ----

/** Creates the DM, or resets the password of the account with that username and makes it the DM. */
export async function upsertDm(input: { password: string; name: string; campaignId: string }): Promise<'created' | 'updated'> {
	const username = usernameOf(input.name);
	if (!username) throw new Error('That name can\'t be used as a username.');
	const passwordHash = await hashPassword(input.password);
	const { users, sessions, campaigns } = schema;
	return db.transaction((tx) => {
		tx.insert(campaigns)
			.values({ id: input.campaignId, name: 'Main campaign', ruleset: '2024', options: { multiclassing: true } })
			.onConflictDoNothing()
			.run();
		const existing = tx.select().from(users).where(eq(users.username, username)).get();
		if (existing) {
			tx.update(users).set({ passwordHash, role: 'dm', name: input.name }).where(eq(users.id, existing.id)).run();
			tx.delete(sessions).where(eq(sessions.userId, existing.id)).run();
			return 'updated' as const;
		}
		tx.insert(users).values({ id: crypto.randomUUID(), campaignId: input.campaignId, username, passwordHash, name: input.name, role: 'dm' }).run();
		return 'created' as const;
	});
}

// ---- Sessions: the cookie holds a random token; the table holds only its HMAC. ----

export function createSession(userId: string, secret: string, now = new Date()) {
	const token = randomToken();
	const expiresAt = sessionExpiry(now);
	db.delete(schema.sessions).where(lte(schema.sessions.expiresAt, now)).run(); // tidy up old ones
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
	return { id: row.id, name: row.name, role: row.role, campaignId: row.campaignId };
}

export function deleteSession(token: string, secret: string) {
	db.delete(schema.sessions).where(eq(schema.sessions.id, hashToken(token, secret))).run();
}

// ---- Invites, for the DM's Players page ----

export function createInvite(campaignId: string, createdBy: string, secret: string, characterId: string | null = null, now = new Date()) {
	const token = randomToken();
	const expiresAt = inviteExpiry(now);
	db.insert(schema.invites).values({ token: hashToken(token, secret), campaignId, createdBy, characterId, expiresAt }).run();
	return { token, expiresAt };
}

/** Looks an invite up by the raw token from its link. */
export function findInvite(token: string, secret: string) {
	return db.select().from(schema.invites).where(eq(schema.invites.token, hashToken(token, secret))).get();
}

/** Invites nobody has used yet that haven't expired. The table only holds hashes, so links can't be shown again. */
export function openInvites(campaignId: string, now = new Date()) {
	const { invites, characters } = schema;
	return db
		.select({ id: invites.token, expiresAt: invites.expiresAt, createdAt: invites.createdAt, characterId: invites.characterId, character: characters.name, taken: characters.ownerId })
		.from(invites)
		.leftJoin(characters, eq(invites.characterId, characters.id))
		.where(and(eq(invites.campaignId, campaignId), isNull(invites.usedBy), gt(invites.expiresAt, now)))
		.all();
}

export function revokeInvite(campaignId: string, tokenHash: string) {
	const { invites } = schema;
	db.delete(invites).where(and(eq(invites.campaignId, campaignId), eq(invites.token, tokenHash), isNull(invites.usedBy))).run();
}

// ---- Password reset links: the DM makes one and sends it privately; no email service needed. ----

/** A new reset link for a player in this campaign. Any older link for them stops working. */
export function createReset(campaignId: string, userId: string, secret: string, now = new Date()) {
	const { users, passwordResets } = schema;
	const user = db.select().from(users).where(and(eq(users.id, userId), eq(users.campaignId, campaignId))).get();
	if (!user) return undefined;
	const token = randomToken();
	const expiresAt = resetExpiry(now);
	db.transaction((tx) => {
		tx.delete(passwordResets).where(eq(passwordResets.userId, userId)).run();
		tx.insert(passwordResets).values({ token: hashToken(token, secret), userId, expiresAt }).run();
	});
	return { token, expiresAt, name: user.name };
}

/** Looks a reset link up by the raw token, with the name of the player it's for. */
export function findReset(token: string, secret: string) {
	const { users, passwordResets } = schema;
	return db
		.select({ userId: passwordResets.userId, expiresAt: passwordResets.expiresAt, name: users.name })
		.from(passwordResets)
		.innerJoin(users, eq(passwordResets.userId, users.id))
		.where(eq(passwordResets.token, hashToken(token, secret)))
		.get();
}

/** Sets the new password, uses up the link and signs the player out everywhere else. Returns the user id, or undefined if the link is used up or expired. */
export async function useReset(token: string, password: string, secret: string, now = new Date()): Promise<string | undefined> {
	const passwordHash = await hashPassword(password);
	const { users, sessions, passwordResets } = schema;
	const tokenHash = hashToken(token, secret);
	return db.transaction((tx) => {
		const link = tx.select().from(passwordResets).where(eq(passwordResets.token, tokenHash)).get();
		if (!link || link.expiresAt.getTime() <= now.getTime()) return undefined;
		tx.delete(passwordResets).where(eq(passwordResets.token, tokenHash)).run();
		tx.update(users).set({ passwordHash }).where(eq(users.id, link.userId)).run();
		tx.delete(sessions).where(eq(sessions.userId, link.userId)).run();
		return link.userId;
	});
}

// ---- Help a player has hidden ----

export const hiddenHelp = (userId: string): Hideable[] => db.select({ hidden: schema.users.hidden }).from(schema.users).where(eq(schema.users.id, userId)).get()?.hidden ?? [];

export function setHidden(userId: string, what: Hideable, hide: boolean) {
	db.transaction((tx) => {
		const others = hiddenHelp(userId).filter((h) => h !== what);
		tx.update(schema.users).set({ hidden: hide ? [...others, what] : others }).where(eq(schema.users.id, userId)).run();
	});
}

// ---- Players, for the DM's Players page ----

export function listUsers(campaignId: string) {
	const { users } = schema;
	return db
		.select({ id: users.id, name: users.name, role: users.role, createdAt: users.createdAt })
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
		tx.delete(users).where(eq(users.id, userId)).run(); // reset links go with it (ON DELETE CASCADE)
		return true;
	});
}
