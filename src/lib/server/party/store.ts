// Database side of characters and imported drafts. What a review looks for is in ./core.ts.
import { createHash } from 'node:crypto';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db, schema } from '../db/index.ts';
import { loadContent } from '../content.ts';
import type { Build } from '../../rules/types.ts';
import type { Imported } from '../db/schema.ts';
import { mergeAllowed, reviewBuild } from './core.ts';
import { readItems } from './read-items.ts';
import { applyAnswers } from './settle.ts';

const { characters, changeRequests, users } = schema;

/** Who has to act on a draft. A player who is removed loses the character, so their draft goes back to the DM. */
export type Holder = 'dm' | 'player';

/**
 * Every character with its import, if it has one. `draft` is set until the DM accepts that import; only the DM and the
 * character's player may see those. The other sheet's numbers matter only until then: afterwards the character changes here.
 */
export function listParty(campaignId: string) {
	return db
		.select({ character: characters, owner: users.name, request: changeRequests })
		.from(characters)
		.leftJoin(users, eq(characters.ownerId, users.id))
		.leftJoin(changeRequests, and(eq(changeRequests.characterId, characters.id), eq(changeRequests.kind, 'import')))
		.where(eq(characters.campaignId, campaignId))
		.orderBy(asc(characters.isSample), sql`${characters.name} collate nocase`)
		.all()
		.map(({ character, owner, request }) => {
			const open = !character.build && request && request.state !== 'approved' ? request : null;
			const imported = request?.imported ?? null;
			const holder: Holder = open && character.ownerId && open.state !== 'submitted' ? 'player' : 'dm';
			return {
				character,
				owner,
				draft: open?.proposed ?? null,
				state: open?.state ?? null,
				holder,
				dmNote: open?.dmNote ?? null,
				imported: open || !imported ? imported : { ...imported, numbers: {} }
			};
		});
}

export type Listed = ReturnType<typeof listParty>[number];
export const getCharacter = (campaignId: string, id: string) => listParty(campaignId).find((c) => c.character.id === id);

/** Who is asking. */
export interface Me {
	id: string;
	role: string;
	campaignId: string;
}

/** Players see accepted characters, and their own drafts. */
export const canSee = (me: Pick<Me, 'id' | 'role'>, c: Listed) => !c.draft || me.role === 'dm' || c.character.ownerId === me.id;

/** Who changes what an accepted character carries: its player and the DM. */
export const canManage = (me: Pick<Me, 'id' | 'role'>, c: Listed) => !!c.character.build && !c.draft && (me.role === 'dm' || c.character.ownerId === me.id);

/** Identifies a build, or a request with its note, so that what the DM accepts is what they looked at. */
export const versionOf = (b: Build, note?: string) => createHash('sha256').update(JSON.stringify(note === undefined ? b : [b, note])).digest('hex').slice(0, 16);

const theImport = (id: string) => and(eq(changeRequests.characterId, id), eq(changeRequests.kind, 'import'));

/** Requests to change an accepted character that aren't approved yet, see ./requests.ts. An imported draft isn't one. */
export const openRequests = and(inArray(changeRequests.kind, ['level-up', 'fix']), ne(changeRequests.state, 'approved'));
export const OPEN_REQUEST = 'Finish or discard the open request first.';
const hasOpenRequest = (id: string) => !!db.select({ id: changeRequests.id }).from(changeRequests).where(and(eq(changeRequests.characterId, id), openRequests)).get();

/**
 * Changes the build on the character's page: the draft before it's accepted, the approved build after. An open request
 * keeps the approved build as it is, since accepting it would undo the change.
 */
export function changeBuild(campaignId: string, id: string, change: (b: Build) => Build): boolean {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (c?.draft) return tx.update(changeRequests).set({ proposed: change(c.draft) }).where(theImport(id)).run().changes === 1;
		if (!c?.character.build || hasOpenRequest(id)) return false;
		return tx.update(characters).set({ build: change(c.character.build), updatedAt: new Date() }).where(eq(characters.id, id)).run().changes === 1;
	});
}

/** Gives a draft to its player, to fill in what's open. The build as it is now is kept, to show what they change. */
export function sendToPlayer(campaignId: string, id: string, playerId: string): 'sent' | 'gone' | 'no-such-player' {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (!c?.draft || !c.imported || c.holder !== 'dm' || (c.state === 'submitted' && c.character.ownerId)) return 'gone';
		if (!tx.select({ id: users.id }).from(users).where(and(eq(users.id, playerId), eq(users.campaignId, campaignId), eq(users.role, 'player'))).get()) return 'no-such-player';
		tx.update(characters).set({ ownerId: playerId }).where(eq(characters.id, id)).run();
		tx.update(changeRequests).set({ state: 'draft', dmNote: null, imported: { ...c.imported, before: c.imported.before ?? c.draft } }).where(theImport(id)).run();
		return 'sent';
	});
}

/** Takes a draft back from its player. What they saved stays. */
export function takeBack(campaignId: string, id: string): boolean {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (!c?.draft || c.holder !== 'player') return false;
		tx.update(characters).set({ ownerId: null }).where(eq(characters.id, id)).run();
		return tx.update(changeRequests).set({ state: 'draft', dmNote: null }).where(theImport(id)).run().changes === 1;
	});
}

export type SaveResult = { ok: true; open: number } | { ok: false; problems: string[] };

/** Saves a player's answers. `open` counts what is still to settle or against the rules. */
export function saveAnswers(campaignId: string, id: string, playerId: string, form: Record<string, string[]>, note: string): SaveResult {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (!c?.draft || !c.imported?.before || c.holder !== 'player' || c.character.ownerId !== playerId) return { ok: false, problems: ['The DM has this character now, so nothing was saved.'] };
		const { lookup, catalog } = loadContent(campaignId);
		const answered = applyAnswers(c.imported.before, c.draft, form, { lookup, catalog: catalog() });
		if (!answered.ok) return answered;
		const imported = { ...c.imported, playerNote: note };
		tx.update(changeRequests).set({ proposed: answered.build, imported }).where(theImport(id)).run();
		tx.update(characters).set({ updatedAt: new Date() }).where(eq(characters.id, id)).run();
		const r = reviewBuild(answered.build, lookup, imported, c.character.items);
		return { ok: true, open: r.toSettle.length + r.problems.length };
	});
}

/** Hands a draft to the DM. The player can't change it until it's returned. */
export function submitDraft(campaignId: string, id: string, playerId: string): boolean {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (!c?.draft || c.holder !== 'player' || c.character.ownerId !== playerId) return false;
		return tx.update(changeRequests).set({ state: 'submitted', submittedAt: new Date() }).where(theImport(id)).run().changes === 1;
	});
}

export function returnDraft(campaignId: string, id: string, note: string): boolean {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (!c?.draft || c.state !== 'submitted' || !c.character.ownerId) return false;
		return tx.update(changeRequests).set({ state: 'returned', dmNote: note }).where(theImport(id)).run().changes === 1;
	});
}

export type AcceptResult = 'accepted' | 'gone' | 'with-player' | 'changed' | 'blocked' | 'no-such-player';

/** Makes a draft the character's approved build. Checks again first: the draft or the library may have changed since the page loaded. */
export function acceptDraft(campaignId: string, id: string, ownerId: string | null, version: string): AcceptResult {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (!c?.draft) return 'gone';
		if (c.holder === 'player') return 'with-player';
		if (versionOf(c.draft) !== version) return 'changed';
		if (!isMember(campaignId, ownerId)) return 'no-such-player';
		if (!reviewBuild(c.draft, loadContent(campaignId).lookup, c.imported, c.character.items).canAccept) return 'blocked';
		const now = new Date();
		tx.update(characters).set({ build: c.draft, ownerId, updatedAt: now }).where(eq(characters.id, id)).run();
		tx.update(changeRequests).set({ state: 'approved', decidedAt: now }).where(theImport(id)).run();
		return 'accepted';
	});
}

const isMember = (campaignId: string, userId: string | null) => userId === null || !!db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.campaignId, campaignId))).get();

/**
 * Sets who plays an accepted character. A draft changes hands with sendToPlayer and takeBack instead. An open request
 * belongs to the player who made it, so nobody else gets the character while there is one.
 */
export function setOwner(campaignId: string, id: string, ownerId: string | null): 'saved' | 'draft' | 'open-request' | 'no-such-player' {
	return db.transaction((tx) => {
		if (!isMember(campaignId, ownerId)) return 'no-such-player';
		const c = getCharacter(campaignId, id);
		if (c?.draft) return 'draft';
		if (c && hasOpenRequest(id)) return 'open-request';
		tx.update(characters).set({ ownerId }).where(and(eq(characters.campaignId, campaignId), eq(characters.id, id))).run();
		return 'saved';
	});
}

// ---- Characters nobody plays, and players without one ----

/** Characters that can be given to someone: drafts the DM has, and accepted ones without a player or an open request. */
export const unclaimed = (campaignId: string) =>
	listParty(campaignId)
		.filter(({ character: c, draft }) => !c.ownerId && !c.isSample && (c.build || draft) && !hasOpenRequest(c.id))
		.map(({ character: c }) => ({ id: c.id, name: c.name }));

/** Gives an unclaimed character to a player: a draft to fill in, or an accepted one to play. */
export function giveCharacter(campaignId: string, id: string, playerId: string): 'given' | 'gone' | 'no-such-player' {
	return db.transaction(() => {
		if (!unclaimed(campaignId).some((c) => c.id === id)) return 'gone';
		if (!members(campaignId).some((m) => m.id === playerId && m.role === 'player')) return 'no-such-player';
		const done = getCharacter(campaignId, id)?.draft ? sendToPlayer(campaignId, id, playerId) : setOwner(campaignId, id, playerId);
		return done === 'sent' || done === 'saved' ? 'given' : 'gone';
	});
}

export function playersWithout(campaignId: string) {
	const owners = new Set(listParty(campaignId).map((c) => c.character.ownerId));
	return members(campaignId).filter((m) => m.role === 'player' && !owners.has(m.id));
}

/** People who can own a character, for the picker. */
export const members = (campaignId: string) => db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(eq(users.campaignId, campaignId)).orderBy(desc(users.role), asc(users.name)).all();

export interface ImportedCharacter {
	build: Build;
	equipment: string;
	notes: string;
	imported: Imported;
}

/** Adds a draft, or updates it while the DM still has it as imported. Once a player has had it, or it's accepted, it's left alone. */
export function saveDraft(campaignId: string, c: ImportedCharacter): 'added' | 'updated' | 'already accepted' | 'already sent to a player' {
	return db.transaction((tx) => {
		const old = tx
			.select({ request: changeRequests })
			.from(changeRequests)
			.innerJoin(characters, eq(changeRequests.characterId, characters.id))
			.where(and(eq(characters.campaignId, campaignId), eq(changeRequests.kind, 'import'), sql`json_extract(${changeRequests.imported}, '$.key') = ${c.imported.key}`))
			.orderBy(desc(changeRequests.createdAt))
			.get()?.request;
		const { lookup, catalog } = loadContent(campaignId);
		const { items, rest } = readItems(c.equipment, c.build, { lookup, catalog: catalog() });
		const text = { name: c.build.name, items, equipment: rest, notes: c.notes };
		if (!old) {
			const id = crypto.randomUUID();
			tx.insert(characters).values({ id, campaignId, ...text }).run();
			tx.insert(changeRequests).values({ id: crypto.randomUUID(), characterId: id, kind: 'import', proposed: c.build, imported: c.imported }).run();
			return 'added';
		}
		if (old.state === 'approved') return 'already accepted';
		if (old.imported?.before) return 'already sent to a player';
		tx.update(characters).set({ ...text, updatedAt: new Date() }).where(eq(characters.id, old.characterId)).run();
		tx.update(changeRequests).set({ proposed: mergeAllowed(c.build, old.proposed), imported: c.imported }).where(eq(changeRequests.id, old.id)).run();
		return 'updated';
	});
}
