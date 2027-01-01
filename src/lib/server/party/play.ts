// What a character has spent, in the database. Every step reads the character again inside one transaction, and checks who is
// asking. The steps themselves: src/lib/rules/play.ts.
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { computeSheet, entriesOf, limitsOf, resourcesOf, settled, step, wear, type Limits, type Play, type Sheet, type Step } from '../../rules/index.ts';
import type { Lookup } from '../../rules/types.ts';
import { loadContent } from '../content.ts';
import { db, schema } from '../db/index.ts';
import { canManage, canSee, getCharacter, type Listed, type Me } from './store.ts';

const { characters } = schema;

export interface PlayNow {
	play: Play;
	stamp: string; // changes with `play`
	sheet: string; // changes with the build and the equipment, so the page knows when to load its numbers again
}

const stampOf = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const now = ({ character: c }: Listed, play: Play): PlayNow => ({ play, stamp: stampOf(play), sheet: stampOf([c.build, c.items]) });

/** An accepted character this person may see, with its limits. Drafts aren't played yet. */
function find(me: Me, characterId: string): { c: Listed; limits: Limits; play: Play } | null {
	const c = getCharacter(me.campaignId, characterId);
	const build = c?.character.build;
	if (!c || !build || c.draft || !canSee(me, c)) return null;
	const { lookup } = loadContent(me.campaignId);
	const limits = limitsOf(build, computeSheet(wear(build, c.character.items, lookup), lookup), { lookup });
	return { c, limits, play: settled(c.character.play, limits) };
}

export function readPlay(me: Me, characterId: string): PlayNow | null {
	const found = find(me, characterId);
	return found && now(found.c, found.play);
}

/** Everything the character page needs to show what is left and to change it. Nothing for a draft. */
export function shownPlay(me: Me, c: Listed, sheet: Sheet, lookup: Lookup) {
	const build = c.character.build;
	if (!build || c.draft) return null;
	const limits = limitsOf(build, sheet, { lookup });
	const steady = entriesOf(build, lookup).some((e) => e.name === 'War Caster') || build.options.some((o) => o.name === 'Eldritch Mind');
	return {
		...now(c, settled(c.character.play, limits)),
		limits,
		resources: resourcesOf(build, lookup),
		canEdit: canManage(me, c),
		save: { bonus: sheet.saves.con.bonus, advantage: steady } // to keep concentrating after taking damage
	};
}
export type ShownPlay = NonNullable<ReturnType<typeof shownPlay>>;

export type Taken = ({ ok: true; message?: string } & PlayNow) | { ok: false; status: 400 | 403 | 404 | 409; message: string };

/**
 * Saves one step. A rest doesn't say what it starts from, so the page sends the `stamp` it was looking at along: a tap that
 * arrives twice then gives back one use, not two.
 */
export function takeStep(me: Me, characterId: string, s: Step, seen?: string): Taken {
	return db.transaction((tx) => {
		const found = find(me, characterId);
		if (!found) return { ok: false, status: 404, message: "That character isn't there any more." };
		const { c, limits, play } = found;
		if (!canManage(me, c)) return { ok: false, status: 403, message: "Only this character's player and the DM can change this." };
		if (seen !== undefined && seen !== stampOf(play)) return { ok: false, status: 409, message: 'Someone changed this first. Look again.' };
		const did = step(play, s, limits);
		if (!did.ok) return { ok: false, status: did.reason === 'stale' ? 409 : 400, message: did.message };
		tx.update(characters).set({ play: did.play }).where(eq(characters.id, characterId)).run();
		return { ok: true, ...now(c, did.play), ...(did.message && { message: did.message }) };
	});
}
