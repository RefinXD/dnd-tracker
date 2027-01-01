// Requests to change an accepted character: a player's level-up or change, until the DM accepts it. There is one open
// request per character. Every function that takes `me` reads the character and its request again inside the
// transaction that writes, and checks there who is asking. The others leave that to the caller. Imported drafts are in ./store.ts.
import { isDeepStrictEqual } from 'node:util';
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import { buildChanges } from '../../builder/changes.ts';
import { readBuild } from '../../builder/read.ts';
import type { Allowed, Build, Item, Lookup } from '../../rules/types.ts';
import { loadContent } from '../content.ts';
import { db, schema } from '../db/index.ts';
import { allow, dropUnusedAllowed, readReason, reviewBuild } from './core.ts';
import { acChange, acOf } from './equipment.ts';
import { getCharacter, OPEN_REQUEST, openRequests, versionOf, type Me } from './store.ts';

const { characters, changeRequests, users } = schema;

export const MAX_NOTE = 1000;

export interface OpenRequest {
	id: string;
	characterId: string;
	kind: 'level-up' | 'fix';
	state: 'draft' | 'submitted' | 'returned';
	base: Build; // the approved build it started from
	proposed: Build;
	playerNote: string;
	dmNote: string | null;
	version: string; // of `proposed` and the player's note
	submittedAt: Date | null;
}

export type Refused = { ok: false; reason: 'stale' | 'gone' | 'not-yours' | 'invalid' | 'blocked' | 'nothing'; message: string };

const refuse = (reason: Refused['reason'], message: string): Refused => ({ ok: false, reason, message });
const STALE = refuse('stale', 'This changed in another tab. Reload the page to go on from there.');
const CHANGED = refuse('stale', 'This has changed since the page loaded. Reload the page and look again.');
const GONE = refuse('gone', "This request can't be changed now. Reload the page.");
const NOTHING = refuse('nothing', 'Nothing has changed yet.');
const BLOCKED = refuse('blocked', 'Resolve or allow every rule problem first.');

const toRequest = ({ id, characterId, kind, state, base, proposed, playerNote, dmNote, submittedAt }: typeof changeRequests.$inferSelect): OpenRequest => ({
	id,
	characterId,
	kind: kind as OpenRequest['kind'],
	state: state as OpenRequest['state'],
	base: base!, // the first save always sets it
	proposed,
	playerNote: playerNote ?? '',
	dmNote,
	version: versionOf(proposed, playerNote ?? ''),
	submittedAt
});

/** The open request of a character. Only for its player and the DM: check that with `canManage` before showing any of it. */
export function openRequest(campaignId: string, characterId: string): OpenRequest | null {
	const row = db
		.select({ request: changeRequests })
		.from(changeRequests)
		.innerJoin(characters, eq(changeRequests.characterId, characters.id))
		.where(and(eq(characters.campaignId, campaignId), eq(characters.id, characterId), openRequests))
		.get();
	return row ? toRequest(row.request) : null;
}

/** What waits for the DM, the newest first: requests that were sent, and any whose player was removed, since only the DM can clear those. */
export function waitingRequests(campaignId: string): (OpenRequest & { name: string; owner: string | null })[] {
	return db
		.select({ request: changeRequests, name: characters.name, owner: users.name })
		.from(changeRequests)
		.innerJoin(characters, eq(changeRequests.characterId, characters.id))
		.leftJoin(users, eq(characters.ownerId, users.id))
		.where(and(eq(characters.campaignId, campaignId), openRequests, or(eq(changeRequests.state, 'submitted'), isNull(characters.ownerId))))
		.orderBy(desc(changeRequests.submittedAt), asc(characters.name))
		.all()
		.map(({ request, name, owner }) => ({ ...toRequest(request), name, owner }));
}

/** The accepted character and its open request, if this person has that part in it. Other people don't learn whether there is a request. */
function find(me: Me, characterId: string, ...parts: ('player' | 'dm')[]) {
	const c = getCharacter(me.campaignId, characterId)?.character;
	if (!c?.build) return GONE;
	const mine = parts.some((part) => (part === 'dm' ? me.role === 'dm' : c.ownerId === me.id));
	if (!mine) return refuse('not-yours', parts.includes('player') ? "Only this character's player can do this." : 'Only the DM can do this.');
	return { ok: true as const, build: c.build, items: c.items, ownerId: c.ownerId, request: openRequest(me.campaignId, characterId) };
}

const contentOf = (campaignId: string) => {
	const { lookup, catalog } = loadContent(campaignId);
	return { lookup, catalog: catalog() };
};
const levels = (b: Build) => b.classes.reduce((sum, c) => sum + c.level, 0);

/** Whether the DM would see no difference. That leaves out the order of picks, and rolls while hit points are the average. */
function looksSame(before: Build, after: Build, lookup: Lookup): boolean {
	const { choices, numbers } = buildChanges(before, after, lookup);
	return !choices.length && !numbers.length;
}

/**
 * Saves the player's work. `version` is what the page started from: the request, or the approved build when there is none.
 * Sending the same save again is fine, since the answer to the first one can get lost.
 */
export function saveRequest(me: Me, characterId: string, input: { build: unknown; note: string; version: string }): { ok: true; version: string } | Refused {
	return db.transaction((tx) => {
		const c = find(me, characterId, 'player');
		if (!c.ok) return c;
		const { build, request } = c;
		if (request?.state === 'submitted') return GONE;
		const playerNote = input.note.trim();
		if (playerNote.length > MAX_NOTE) return refuse('invalid', 'Your note is too long: keep it under 1,000 characters.');

		const stored = request?.proposed ?? build;
		const base = request?.base ?? build;
		// What can't come from the page comes from the approved build, except the rules the DM allowed on the request.
		const read = readBuild(input.build, { ...base, allowed: stored.allowed }, contentOf(me.campaignId), stored);
		if (!read.ok) return refuse('invalid', read.problem);
		const proposed = read.build;
		if ((request?.version ?? versionOf(build)) !== input.version) {
			const again = request && request.playerNote === playerNote && isDeepStrictEqual(proposed, request.proposed);
			return again ? { ok: true, version: request.version } : STALE;
		}

		const values = { kind: levels(proposed) > levels(base) ? ('level-up' as const) : ('fix' as const), proposed, playerNote };
		if (request) tx.update(changeRequests).set(values).where(eq(changeRequests.id, request.id)).run();
		else tx.insert(changeRequests).values({ id: crypto.randomUUID(), characterId, base, ...values }).run();
		return { ok: true, version: versionOf(proposed, playerNote) };
	});
}

/** Hands the request to the DM. The player can't change it until it's returned, or they take it back. */
export function sendRequest(me: Me, characterId: string, version: string): { ok: true } | Refused {
	return db.transaction((tx) => {
		const c = find(me, characterId, 'player');
		if (!c.ok) return c;
		const { request } = c;
		if (!request || request.state === 'submitted') return GONE;
		if (request.version !== version) return STALE;
		if (looksSame(request.base, request.proposed, loadContent(me.campaignId).lookup)) return NOTHING;
		tx.update(changeRequests).set({ state: 'submitted', submittedAt: new Date() }).where(eq(changeRequests.id, request.id)).run();
		return { ok: true };
	});
}

/** Needs no version, since taking a request back loses nothing. */
export function takeBackRequest(me: Me, characterId: string): { ok: true } | Refused {
	return db.transaction((tx) => {
		const c = find(me, characterId, 'player');
		if (!c.ok) return c;
		if (c.request?.state !== 'submitted') return GONE;
		tx.update(changeRequests).set({ state: 'draft' }).where(eq(changeRequests.id, c.request.id)).run();
		return { ok: true };
	});
}

/** Deletes an open request. The player can't while the DM has it. The DM always can, so that a forgotten one never blocks a character. */
export function discardRequest(me: Me, characterId: string, version: string): { ok: true } | Refused {
	return db.transaction((tx) => {
		const c = find(me, characterId, 'player', 'dm');
		if (!c.ok) return c;
		if (!c.request || (me.role !== 'dm' && c.request.state === 'submitted')) return GONE;
		if (c.request.version !== version) return CHANGED;
		tx.delete(changeRequests).where(eq(changeRequests.id, c.request.id)).run();
		return { ok: true };
	});
}

export function returnRequest(me: Me, characterId: string, input: { note: string; version: string }): { ok: true } | Refused {
	return db.transaction((tx) => {
		const c = find(me, characterId, 'dm');
		if (!c.ok) return c;
		if (c.request?.state !== 'submitted') return GONE;
		if (!c.ownerId) return refuse('gone', 'Nobody plays this character now, so there is nobody to return it to. Accept the request or discard it.');
		if (c.request.version !== input.version) return CHANGED;
		const dmNote = input.note.trim();
		if (!dmNote || dmNote.length > MAX_NOTE) return refuse('invalid', 'Write what the player should change, at most 1,000 characters.');
		tx.update(changeRequests).set({ state: 'returned', dmNote }).where(eq(changeRequests.id, c.request.id)).run();
		return { ok: true };
	});
}

/**
 * Makes a request the character's approved build. Checks the rules again with the library as it is now. What the character
 * carries isn't part of the build, so it stays, and armor class follows from what is worn at this moment.
 */
export function acceptRequest(me: Me, characterId: string, version: string): { ok: true } | Refused {
	return db.transaction((tx) => {
		const c = find(me, characterId, 'dm');
		if (!c.ok) return c;
		const { request } = c;
		if (request?.state !== 'submitted') return GONE;
		// Nothing changes the approved build while a request is open. If something did, accepting would undo it.
		if (request.version !== version || !isDeepStrictEqual(request.base, c.build)) return CHANGED;
		const { lookup } = loadContent(me.campaignId);
		if (!reviewBuild(request.proposed, lookup, null, c.items).canAccept) return BLOCKED;
		const now = new Date();
		const did = request.kind === 'level-up' ? 'level-up accepted' : 'change accepted';
		tx.update(characters).set({ ...approve(did, c, request.proposed, lookup), updatedAt: now }).where(eq(characters.id, characterId)).run();
		tx.update(changeRequests).set({ state: 'approved', decidedAt: now }).where(eq(changeRequests.id, request.id)).run();
		return { ok: true };
	});
}

/** What to store for a new approved build, with a line for the sheet when armor class moves. */
function approve(did: string, before: { build: Build; items: Item[] | null }, after: Build, lookup: Lookup) {
	const [was, is] = [before.build, after].map((b) => acOf(b, before.items, lookup));
	return { build: dropUnusedAllowed(after, lookup), ...acChange(did, was, is) };
}

/**
 * A change by the DM, which needs nobody's approval. `version` is of the approved build. `allow` has a reason for each rule
 * the DM breaks on purpose: it counts only for a problem that the change really has.
 */
export function saveAsDm(me: Me, characterId: string, input: { build: unknown; version: string; allow?: Allowed[] }): { ok: true } | Refused {
	return db.transaction((tx) => {
		const c = find(me, characterId, 'dm');
		if (!c.ok) return c;
		if (c.request) return refuse('gone', OPEN_REQUEST);
		if (versionOf(c.build) !== input.version) return STALE;
		const content = contentOf(me.campaignId);
		const read = readBuild(input.build, c.build, content);
		if (!read.ok) return refuse('invalid', read.problem);
		if (looksSame(c.build, read.build, content.lookup)) return NOTHING;
		let build = read.build;
		for (const { code, message, reason } of input.allow ?? []) {
			const because = readReason(reason);
			const issue = reviewBuild(build, content.lookup, null, c.items).problems.find((i) => i.code === code && i.message === message);
			if (issue && because) build = allow(build, issue, because);
		}
		if (!reviewBuild(build, content.lookup, null, c.items).canAccept) return BLOCKED;
		tx.update(characters).set({ ...approve('changed by the DM', c, build, content.lookup), updatedAt: new Date() }).where(eq(characters.id, characterId)).run();
		return { ok: true };
	});
}

/** Changes the build of a request the DM has, to allow a rule on it. While the player has it, their page would lose its place. */
export function changeRequestBuild(campaignId: string, characterId: string, change: (b: Build) => Build): boolean {
	return db.transaction((tx) => {
		const request = openRequest(campaignId, characterId);
		if (request?.state !== 'submitted') return false;
		return tx.update(changeRequests).set({ proposed: change(request.proposed) }).where(eq(changeRequests.id, request.id)).run().changes === 1;
	});
}
