// Database side of the content library. The rules (who may do what, form checks) are in ./core.ts.
import { isDeepStrictEqual } from 'node:util';
import { and, asc, count, desc, eq, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '../db/index.ts';
import { CLASSES } from '../../rules/data.ts';
import { makeLookup, optionKey } from '../../rules/lookup.ts';
import type { ActionTag, Build } from '../../rules/types.ts';
import { SRD_SOURCE, isItem, type EntryType } from '../../library/fields.ts';
import type { Trait } from '../../library/spells.ts';
import { canSee, entryIdsIn, entryIdsInItems, likePattern, newEntryId, type FindEntry, type FindSpell, type ParsedEntry, type Viewer } from './core.ts';

const { entries, users, characters, changeRequests, checklistItems } = schema;

export type EntryRow = typeof entries.$inferSelect;
export const PAGE_SIZE = 50;

export interface Filters {
	q?: string;
	type?: EntryType;
	classId?: string;
	level?: number;
	source?: string;
	trait?: Trait;
	damage?: string; // a damage type
	page: number;
}

const summaryColumns = { id: entries.id, type: entries.type, name: entries.name, source: entries.source, summary: entries.summary, data: entries.data, status: entries.status };

/** One page of approved entries. Full text is left out: it can be long, and the list doesn't show it. */
export function searchEntries(campaignId: string, f: Filters) {
	const where: (SQL | undefined)[] = [eq(entries.campaignId, campaignId), eq(entries.status, 'approved')];
	const like = f.q ? likePattern(f.q) : undefined;
	if (like) where.push(sql`(${entries.name} like ${like} escape '\\' or ${entries.summary} like ${like} escape '\\')`);
	if (f.type) where.push(eq(entries.type, f.type));
	if (f.source) where.push(eq(entries.source, f.source));
	if (f.level !== undefined) where.push(sql`json_extract(${entries.data}, '$.level') = ${f.level}`);
	const has = (list: string, value: string) => sql`exists (select 1 from json_each(${entries.data}, ${`$.${list}`}) t where t.value = ${value})`;
	if (f.trait) where.push(has('traits', f.trait));
	if (f.damage) where.push(has('damageTypes', f.damage));
	if (f.classId) {
		// A class that can't cast finds what its subclasses can take: 'fighter' matches 'fighter:eldritch-knight'.
		// Casters match their own list only, or bards would see every spell the College of Lore can pick up.
		const viaSubclass = CLASSES[f.classId]?.caster === 'none' ? sql`or c.value like ${`${f.classId}:%`}` : sql``;
		where.push(
			or(
				and(eq(entries.type, 'class'), eq(entries.id, f.classId)),
				sql`exists (select 1 from json_each(${entries.data}, '$.classes') c where c.value = ${f.classId} ${viaSubclass})`
			)
		);
	}
	const total = db.select({ n: count() }).from(entries).where(and(...where)).get()!.n;
	const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
	const page = Math.min(f.page, pages);
	const rows = db
		.select(summaryColumns)
		.from(entries)
		.where(and(...where))
		// Matches in the name come before matches only in the summary.
		.orderBy(...(like ? [sql`${entries.name} not like ${like} escape '\\'`] : []), sql`${entries.name} collate nocase`, asc(entries.type), asc(entries.id))
		.limit(PAGE_SIZE)
		.offset((page - 1) * PAGE_SIZE)
		.all();
	return { rows, total, page, pages };
}

export const sources = (campaignId: string): string[] =>
	db.selectDistinct({ s: entries.source }).from(entries).where(and(eq(entries.campaignId, campaignId), eq(entries.status, 'approved'))).orderBy(asc(entries.source)).all().map((r) => r.s);

/** Suggestions still open: all waiting ones for the DM; a player's own, declined ones included. */
export function suggestionsFor(campaignId: string, v: Viewer) {
	return db
		.select({ ...summaryColumns, by: users.name })
		.from(entries)
		.leftJoin(users, eq(entries.suggestedBy, users.id))
		.where(and(eq(entries.campaignId, campaignId), v.role === 'dm' ? eq(entries.status, 'suggested') : and(ne(entries.status, 'approved'), eq(entries.suggestedBy, v.id))))
		.orderBy(desc(entries.createdAt), asc(entries.name))
		.all();
}

/** An entry this person may see, or undefined. */
export function getEntry(campaignId: string, id: string, v: Viewer) {
	const r = db
		.select({ entry: entries, by: users.name })
		.from(entries)
		.leftJoin(users, eq(entries.suggestedBy, users.id))
		.where(and(eq(entries.campaignId, campaignId), eq(entries.id, id)))
		.get();
	return r && canSee(v, r.entry) ? r : undefined;
}

/** Approved entries of one type, for the form's pickers. */
export const choices = (campaignId: string, type: EntryType) =>
	db
		.select({ id: entries.id, name: entries.name, data: entries.data })
		.from(entries)
		.where(and(eq(entries.campaignId, campaignId), eq(entries.type, type), eq(entries.status, 'approved')))
		.orderBy(sql`${entries.name} collate nocase`)
		.all()
		.map((r) => ({ id: r.id, name: r.name, classes: r.data.classes ?? [], featKind: r.data.featKind, group: r.data.group }));

export const finder =
	(campaignId: string): FindEntry =>
	(id) => {
		const r = db.select({ type: entries.type, data: entries.data }).from(entries).where(and(eq(entries.campaignId, campaignId), eq(entries.id, id), eq(entries.status, 'approved'))).get();
		return r && { type: r.type, classes: r.data.classes, featKind: r.data.featKind, group: r.data.group };
	};

export const spellFinder =
	(campaignId: string): FindSpell =>
	(name) =>
		db.select({ id: entries.id }).from(entries).where(and(eq(entries.campaignId, campaignId), eq(entries.type, 'spell'), eq(entries.status, 'approved'), sql`lower(${entries.name}) = lower(${name})`)).get()?.id;

/** Another approved entry of this type with the same name, so the builder never shows two alike. */
export const nameTaken = (campaignId: string, type: EntryType, name: string, exceptId = '') =>
	!!db
		.select({ id: entries.id })
		.from(entries)
		.where(and(eq(entries.campaignId, campaignId), eq(entries.type, type), eq(entries.status, 'approved'), ne(entries.id, exceptId), sql`lower(${entries.name}) = lower(${name})`))
		.get();

/** Adds an entry: approved straight away from the DM, a suggestion from a player. */
export function addEntry(campaignId: string, v: Viewer, type: EntryType, e: ParsedEntry, inDdbHomebrew: boolean): string {
	const id = newEntryId(e.name);
	const dm = v.role === 'dm';
	db.insert(entries)
		.values({ id, campaignId, type, ...e, srd: false, status: dm ? 'approved' : 'suggested', suggestedBy: dm ? null : v.id, inDdbHomebrew: dm && inDdbHomebrew })
		.run();
	return id;
}

/** The DM's edit. The status stays as it is: approving is its own step. */
export const saveAsDm = (campaignId: string, id: string, change: Partial<ParsedEntry> & { inDdbHomebrew: boolean }) =>
	db.update(entries).set(change).where(and(eq(entries.campaignId, campaignId), eq(entries.id, id))).run().changes === 1;

export type SrdRow = Pick<EntryRow, 'id' | 'type' | 'name' | 'data' | 'description'>;

/** Adds the free rules' entries, or brings them up to date. What the DM can change on them stays: summary, link, and an item's own actions. */
export function saveSrd(campaignId: string, rows: SrdRow[]): void {
	const data = sql`case when json_type(${entries.data}, '$.ownActions') is null then excluded.data else json_set(excluded.data, '$.ownActions', json(json_extract(${entries.data}, '$.ownActions'))) end`;
	db.transaction((tx) => {
		for (const r of rows)
			tx.insert(entries)
				.values({ ...r, campaignId, source: SRD_SOURCE, srd: true, status: 'approved' })
				.onConflictDoUpdate({ target: entries.id, set: { name: r.name, type: r.type, source: SRD_SOURCE, data, description: r.description } })
				.run();
	});
}

/** The DM's own actions for an item from the free rules. Null, or the same as the original, goes back to the original. */
export function setItemActions(campaignId: string, id: string, actions: ActionTag[] | null): boolean {
	return db.transaction((tx) => {
		const own = and(eq(entries.campaignId, campaignId), eq(entries.id, id));
		const row = tx.select().from(entries).where(own).get();
		if (!row?.srd || !isItem(row.type)) return false;
		const { ownActions: _, ...data } = row.data;
		const same = !actions || isDeepStrictEqual(actions, data.actions ?? []);
		return tx.update(entries).set({ data: same ? data : { ...data, ownActions: actions } }).where(own).run().changes === 1;
	});
}

/** A player's edit of their own suggestion; it goes (back) to the DM. Does nothing if it was approved meanwhile. */
export const saveAsPlayer = (campaignId: string, id: string, userId: string, change: ParsedEntry) =>
	db
		.update(entries)
		.set({ ...change, status: 'suggested', dmNote: null })
		.where(and(eq(entries.campaignId, campaignId), eq(entries.id, id), eq(entries.suggestedBy, userId), ne(entries.status, 'approved')))
		.run().changes === 1;

/** Approves or declines a waiting suggestion. Returns false if it's no longer waiting. */
export const decide = (campaignId: string, id: string, status: 'approved' | 'declined', dmNote: string | null) =>
	db.update(entries).set({ status, dmNote }).where(and(eq(entries.campaignId, campaignId), eq(entries.id, id), eq(entries.status, 'suggested'))).run().changes === 1;

/** Names of whatever still uses an entry: characters, open change requests, checklists and other entries. */
export function usesOf(campaignId: string, id: string): string[] {
	const out = new Set<string>();
	// Builds store class options by name. A name means the approved option, never a suggestion that shares it.
	const option = db.select().from(entries).where(and(eq(entries.campaignId, campaignId), eq(entries.id, id), eq(entries.type, 'class-option'), eq(entries.status, 'approved'))).get();
	const named = option && makeLookup([{ ...option.data, id, type: option.type, name: option.name }]);
	const uses = (b: Build) => entryIdsIn(b).has(id) || (!!named && b.options.some((o) => named(optionKey(o.group, o.name))));
	const party = db.select({ id: characters.id, name: characters.name, build: characters.build, items: characters.items }).from(characters).where(eq(characters.campaignId, campaignId)).all();
	const names = new Map(party.map((c) => [c.id, c.name]));
	for (const c of party) if ((c.build && uses(c.build)) || entryIdsInItems(c.items).has(id)) out.add(c.name);
	if (party.length) {
		const ids = party.map((c) => c.id);
		for (const r of db.select().from(changeRequests).where(and(inArray(changeRequests.characterId, ids), ne(changeRequests.state, 'approved'))).all())
			if (uses(r.proposed)) out.add(`${names.get(r.characterId)} (change request)`);
		for (const r of db.select({ c: checklistItems.characterId }).from(checklistItems).where(eq(checklistItems.entryId, id)).all())
			out.add(`${names.get(r.c)} (D&D Beyond checklist)`);
	}
	const others = db
		.select({ name: entries.name })
		.from(entries)
		.where(and(eq(entries.campaignId, campaignId), sql`(json_extract(${entries.data}, '$.parent') = ${id} or json_extract(${entries.data}, '$.originFeat.id') = ${id} or json_extract(${entries.data}, '$.needs') = ${id} or exists (select 1 from json_each(${entries.data}, '$.spells') g where json_extract(g.value, '$.spellId') = ${id}) or exists (select 1 from json_each(${entries.data}, '$.classes') c where substr(c.value, instr(c.value, ':') + 1) = ${id} and instr(c.value, ':') > 0))`))
		.all();
	for (const o of others) out.add(o.name);
	return [...out];
}

/** Deletes an entry nothing uses. SRD entries stay: the next seed would bring them back. */
export function removeEntry(campaignId: string, id: string): { ok: true } | { ok: false; uses: string[] } {
	return db.transaction(() => {
		const uses = usesOf(campaignId, id);
		if (uses.length) return { ok: false as const, uses };
		db.delete(entries).where(and(eq(entries.campaignId, campaignId), eq(entries.id, id), eq(entries.srd, false))).run();
		return { ok: true as const };
	});
}
