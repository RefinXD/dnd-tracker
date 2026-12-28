// Database side of characters and imported drafts. What a review looks for is in ./core.ts.
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '../db/index.ts';
import { loadContent } from '../content.ts';
import type { Build } from '../../rules/types.ts';
import type { Imported } from '../db/schema.ts';
import { mergeAllowed, reviewBuild } from './core.ts';

const { characters, changeRequests, users } = schema;

/**
 * Every character with its import, if it has one. `draft` means the DM hasn't accepted that import yet; only the DM may
 * see those. The other sheet's numbers matter only until then: afterwards the character changes here.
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
			const draft = !character.build && request?.state === 'draft' ? request.proposed : null;
			const imported = request?.imported ?? null;
			return { character, owner, draft, imported: draft || !imported ? imported : { ...imported, numbers: {} } };
		});
}

export const getCharacter = (campaignId: string, id: string) => listParty(campaignId).find((c) => c.character.id === id);

/** Changes the build on the character's page: the draft before it's accepted, the approved build after. */
export function changeBuild(campaignId: string, id: string, change: (b: Build) => Build): boolean {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (c?.draft) return tx.update(changeRequests).set({ proposed: change(c.draft) }).where(and(eq(changeRequests.characterId, id), eq(changeRequests.kind, 'import'), eq(changeRequests.state, 'draft'))).run().changes === 1;
		if (!c?.character.build) return false;
		return tx.update(characters).set({ build: change(c.character.build), updatedAt: new Date() }).where(eq(characters.id, id)).run().changes === 1;
	});
}

export type AcceptResult = 'accepted' | 'gone' | 'blocked' | 'no-such-player';

/** Makes a draft the character's approved build. Checks again first: the library may have changed since the page loaded. */
export function acceptDraft(campaignId: string, id: string, ownerId: string | null): AcceptResult {
	return db.transaction((tx) => {
		const c = getCharacter(campaignId, id);
		if (!c?.draft) return 'gone';
		if (!isMember(campaignId, ownerId)) return 'no-such-player';
		if (!reviewBuild(c.draft, loadContent(campaignId).lookup, c.imported).canAccept) return 'blocked';
		const now = new Date();
		tx.update(characters).set({ build: c.draft, ownerId, updatedAt: now }).where(eq(characters.id, id)).run();
		tx.update(changeRequests).set({ state: 'approved', decidedAt: now }).where(and(eq(changeRequests.characterId, id), eq(changeRequests.kind, 'import'))).run();
		return 'accepted';
	});
}

const isMember = (campaignId: string, userId: string | null) => userId === null || !!db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.campaignId, campaignId))).get();

export function setOwner(campaignId: string, id: string, ownerId: string | null): boolean {
	if (!isMember(campaignId, ownerId)) return false;
	return db.update(characters).set({ ownerId }).where(and(eq(characters.campaignId, campaignId), eq(characters.id, id))).run().changes === 1;
}

/** People who can own a character, for the picker. */
export const members = (campaignId: string) => db.select({ id: users.id, name: users.name }).from(users).where(eq(users.campaignId, campaignId)).orderBy(desc(users.role), asc(users.name)).all();

export interface ImportedCharacter {
	build: Build;
	equipment: string;
	notes: string;
	imported: Imported;
}

/** Adds a draft, or updates it if the DM hasn't accepted it yet. An accepted character is left alone. */
export function saveDraft(campaignId: string, c: ImportedCharacter): 'added' | 'updated' | 'already accepted' {
	return db.transaction((tx) => {
		const old = tx
			.select({ request: changeRequests })
			.from(changeRequests)
			.innerJoin(characters, eq(changeRequests.characterId, characters.id))
			.where(and(eq(characters.campaignId, campaignId), eq(changeRequests.kind, 'import'), sql`json_extract(${changeRequests.imported}, '$.key') = ${c.imported.key}`))
			.orderBy(desc(changeRequests.createdAt))
			.get()?.request;
		const text = { name: c.build.name, equipment: c.equipment, notes: c.notes };
		if (!old) {
			const id = crypto.randomUUID();
			tx.insert(characters).values({ id, campaignId, ...text }).run();
			tx.insert(changeRequests).values({ id: crypto.randomUUID(), characterId: id, kind: 'import', proposed: c.build, imported: c.imported }).run();
			return 'added';
		}
		if (old.state !== 'draft') return 'already accepted';
		tx.update(characters).set({ ...text, updatedAt: new Date() }).where(eq(characters.id, old.characterId)).run();
		tx.update(changeRequests).set({ proposed: mergeAllowed(c.build, old.proposed), imported: c.imported }).where(eq(changeRequests.id, old.id)).run();
		return 'updated';
	});
}
