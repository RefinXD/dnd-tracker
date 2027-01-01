import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from './db/index.ts';
import { makeLookup } from '../rules/lookup.ts';
import type { Entry } from '../rules/types.ts';
import type { EntryData } from './db/schema.ts';

export const CAMPAIGN_ID = 'main'; // one campaign for now; every table already carries campaign_id

type Row = typeof schema.entries.$inferSelect;

export function toEntry({ id, type, name, data }: Pick<Row, 'id' | 'type' | 'name' | 'data'>): Entry {
	if (!data.ownActions) return { ...data, id, type, name };
	const { ownActions, ...rest } = data;
	return { ...rest, actions: ownActions, id, type, name };
}

/** All approved entries for a campaign, as a rules-engine lookup plus the raw rows for display. */
export function loadContent(campaignId = CAMPAIGN_ID) {
	const rows = db
		.select()
		.from(schema.entries)
		.where(and(eq(schema.entries.campaignId, campaignId), eq(schema.entries.status, 'approved')))
		.all();
	const byId = new Map(rows.map((r) => [r.id, r]));
	const entries = rows.map(toEntry);
	return { lookup: makeLookup(entries), row: (id: string) => byId.get(id), catalog: () => entries };
}

const BUILDER_TYPES: Entry['type'][] = ['species', 'lineage', 'background', 'feat', 'spell', 'subclass', 'class-option', 'equipment', 'magic-item'];
/** What the builder doesn't need: fields for an entry's own page or for `actionsFor`. A new one that isn't in `Entry` has to be added here to compile. */
const SHOWN_ONLY: Record<Exclude<keyof EntryData, keyof Entry> | 'castingTime' | 'range' | 'cantrip' | 'actions' | 'concentration', true> = {
	castingTime: true, range: true, cantrip: true, actions: true, ownActions: true, components: true, duration: true, concentration: true,
	category: true, cost: true, weight: true, rarity: true, attunement: true
};

/** The entries the character builder offers, small enough to send to the page. `makeContent` turns them into a lookup there. */
export function builderEntries(campaignId: string): Entry[] {
	const { id, type, name, data } = schema.entries;
	const rows = db
		.select({ id, type, name, data })
		.from(schema.entries)
		.where(and(eq(schema.entries.campaignId, campaignId), eq(schema.entries.status, 'approved'), inArray(type, BUILDER_TYPES)))
		.all();
	return rows
		.map(toEntry)
		// Weapons for the masteries, and anything that can be worn. A magic weapon isn't a kind of weapon to master.
		.filter((e) => (e.type !== 'equipment' && e.type !== 'magic-item') || e.armor || e.shield || (e.type === 'equipment' && e.weapon))
		.map((e) => Object.fromEntries(Object.entries(e).filter(([key]) => !Object.hasOwn(SHOWN_ONLY, key))) as unknown as Entry);
}
