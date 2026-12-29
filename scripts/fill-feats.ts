// Fills in what the DM's own feats ask the player to choose, from a private file that isn't in git. Only adds fields
// that a feat doesn't have yet, so a second run changes nothing. Changes nothing at all if the file has a mistake.
//
//   npm run fill-feats [file]
import { existsSync, readFileSync } from 'node:fs';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '../src/lib/server/db/index.ts';
import { CAMPAIGN_ID } from '../src/lib/server/content.ts';
import { fillFeats } from './feat-details.ts';

const file = process.argv[2] ?? './characters/feat-details.json';
const { entries } = schema;

function readJson(): unknown {
	if (!existsSync(file)) throw new Error(`${file} doesn't exist. Nothing was changed.`);
	try {
		return JSON.parse(readFileSync(file, 'utf8'));
	} catch (e) {
		throw new Error(`${file} isn't valid JSON: ${(e as Error).message}. Nothing was changed.`);
	}
}

try {
	const input = readJson();
	const { changes, kept, leftAlone } = db.transaction((tx) => {
		const feats = tx.select().from(entries).where(and(eq(entries.campaignId, CAMPAIGN_ID), eq(entries.type, 'feat'), eq(entries.srd, false), eq(entries.status, 'approved'))).all();
		const filled = fillFeats(feats, input);
		for (const { id, data } of filled.changes) tx.update(entries).set({ data }).where(eq(entries.id, id)).run();
		return filled;
	});
	if (kept.length) console.log(`Already set, so left alone:\n${kept.join('\n')}`);
	console.log(`${changes.length} filled in, ${leftAlone} left alone.`);
} catch (e) {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
}
