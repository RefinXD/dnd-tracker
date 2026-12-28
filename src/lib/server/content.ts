import { and, eq } from 'drizzle-orm';
import { db, schema } from './db/index.ts';
import type { Entry, Lookup } from '../rules/types.ts';

export const CAMPAIGN_ID = 'main'; // one campaign for now; every table already carries campaign_id

type Row = typeof schema.entries.$inferSelect;

export const toEntry = (r: Row): Entry => ({ ...r.data, id: r.id, type: r.type, name: r.name });

/** All approved entries for a campaign, as a rules-engine lookup plus the raw rows for display. */
export function loadContent(campaignId = CAMPAIGN_ID) {
	const rows = db
		.select()
		.from(schema.entries)
		.where(and(eq(schema.entries.campaignId, campaignId), eq(schema.entries.status, 'approved')))
		.all();
	const byId = new Map(rows.map((r) => [r.id, r]));
	const lookup: Lookup = (id) => {
		const r = byId.get(id);
		return r ? toEntry(r) : undefined;
	};
	return { lookup, row: (id: string) => byId.get(id), catalog: () => rows.map(toEntry) };
}
