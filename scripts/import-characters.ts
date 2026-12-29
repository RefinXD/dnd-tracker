// Adds the characters in characters/import.json as drafts for the DM to review. That folder is private: it's not in git.
// Safe to re-run: drafts the DM still has are updated. Drafts sent to a player and accepted characters are never touched.
//
//   npm run import-characters
import { existsSync, readFileSync } from 'node:fs';
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '../src/lib/server/db/index.ts';
import { CAMPAIGN_ID, loadContent } from '../src/lib/server/content.ts';
import { remapIds, reviewBuild } from '../src/lib/server/party/core.ts';
import { readItems } from '../src/lib/server/party/read-items.ts';
import { saveDraft, type ImportedCharacter } from '../src/lib/server/party/store.ts';
import { entryIdsIn } from '../src/lib/server/library/core.ts';
import type { EntryData } from '../src/lib/server/db/schema.ts';
import type { Entry } from '../src/lib/rules/types.ts';

interface NewEntry {
	id: string;
	type: Entry['type'];
	name: string;
	source: string;
	summary?: string;
	wikidotUrl?: string;
	data: EntryData;
}

const file = process.argv[2] ?? './characters/import.json';

function main() {
	if (!existsSync(file)) throw new Error(`${file} doesn't exist. Nothing was imported.`);
	const input = JSON.parse(readFileSync(file, 'utf8')) as { entries: NewEntry[]; characters: ImportedCharacter[] };
	const { entries, campaigns } = schema;
	if (db.select().from(campaigns).where(eq(campaigns.id, CAMPAIGN_ID)).get()?.ruleset !== '2024') throw new Error('Run npm run db:migrate and npm run seed:no-sample first.');

	db.transaction((tx) => {
		// An entry the DM already made with the same type and name is used instead of adding a second one.
		const ids = new Map<string, string>();
		for (const e of input.entries) {
			const found = tx
				.select({ id: entries.id })
				.from(entries)
				.where(and(eq(entries.campaignId, CAMPAIGN_ID), eq(entries.type, e.type), eq(entries.status, 'approved'), sql`lower(${entries.name}) = lower(${e.name})`))
				.get();
			if (found) ids.set(e.id, found.id);
			else {
				tx.insert(entries).values({ ...e, campaignId: CAMPAIGN_ID, data: remapIds(e.data, ids), srd: false }).run();
				console.log(`Library: added ${e.name}.`);
			}
		}
		const { lookup, catalog } = loadContent();
		const content = { lookup, catalog: catalog() };
		for (const raw of input.characters) {
			const c = remapIds(raw, ids);
			const wanted = [...entryIdsIn(c.build)].filter((id) => !lookup(id));
			if (wanted.length) throw new Error(`${c.build.name} uses entries the library doesn't have: ${wanted.join(', ')}. Nothing was imported.`);
			const result = saveDraft(CAMPAIGN_ID, c);
			const r = reviewBuild(c.build, lookup, c.imported, readItems(c.equipment, c.build, content).items);
			console.log(`${c.build.name}: ${result}${result.startsWith('already') ? ', left alone' : `. ${r.differences.length} different, ${r.toSettle.length} to settle, ${r.problems.length} rule problems`}.`);
		}
	});
}

try {
	main();
} catch (e) {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
}
