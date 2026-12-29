// Fills in what each spell is good for, and its damage types, from ./spell-tags.ts. Only for spells that have no traits
// yet, so a second run changes nothing and traits the DM ticked stay. Safe while the app is running.
//
//   npm run tag-spells
import { and, eq } from 'drizzle-orm';
import { db, schema } from '../src/lib/server/db/index.ts';
import { CAMPAIGN_ID } from '../src/lib/server/content.ts';
import { tagsFor } from './spell-tags.ts';

const { entries } = schema;

const { tagged, kept, unknown } = db.transaction((tx) => {
	const result = { tagged: 0, kept: 0, unknown: [] as string[] };
	for (const s of tx.select().from(entries).where(and(eq(entries.campaignId, CAMPAIGN_ID), eq(entries.type, 'spell'))).all()) {
		const tags = tagsFor(s);
		if (s.data.traits) result.kept++;
		else if (!tags) result.unknown.push(s.name);
		else {
			tx.update(entries).set({ data: { ...s.data, ...tags } }).where(eq(entries.id, s.id)).run();
			result.tagged++;
		}
	}
	return result;
});
console.log(`Tagged ${tagged} spells. ${kept} already had traits.`);
if (unknown.length) console.log(`No tags for: ${unknown.join(', ')}. Tick their traits in the library.`);
