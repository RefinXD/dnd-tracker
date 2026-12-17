import { eq } from 'drizzle-orm';
import { db, schema } from '$lib/server/db/index.ts';
import { CAMPAIGN_ID, loadContent } from '$lib/server/content.ts';
import { CLASSES, blocking, checkBuild, computeSheet } from '$lib/rules/index.ts';

export function load() {
	const { lookup } = loadContent();
	const rows = db.select().from(schema.characters).where(eq(schema.characters.campaignId, CAMPAIGN_ID)).all();

	const party = rows.map((c) => {
		if (!c.build) return { id: c.id, name: c.name, isSample: c.isSample, pending: true as const };
		const sheet = computeSheet(c.build, lookup);
		return {
			id: c.id,
			name: c.name,
			isSample: c.isSample,
			pending: false as const,
			race: lookup(c.build.subraceId ?? c.build.raceId)?.name ?? c.build.raceId,
			classes: c.build.classes.map((k) => `${CLASSES[k.classId]?.name ?? k.classId} ${k.level}`).join(' / '),
			level: sheet.level,
			hp: sheet.hp,
			ac: sheet.ac,
			passivePerception: sheet.passive.perception,
			problems: blocking(checkBuild(c.build, lookup)).length
		};
	});
	return { party };
}
