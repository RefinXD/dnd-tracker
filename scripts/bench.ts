// Times the parts of the character pages that take the longest, on a copy of the database (see backup.ts). Prints counts
// and times only. It refuses the app's own database, since opening the file changes it.
//
//   npx tsx scripts/bench.ts <copy>
import { realpathSync } from 'node:fs';
import { basename, dirname } from 'node:path';

const WARM_UP = 100;
const RUNS = 200;

/** The full path of the copy, with links followed, so that no other spelling of data/ledger.db gets through. */
function copyFrom(path?: string): string {
	if (!path) throw new Error('Name a copy of the database: npx tsx scripts/bench.ts <copy>');
	let full: string;
	try {
		full = realpathSync.native(path);
	} catch {
		throw new Error(`${path} doesn't exist.`);
	}
	if (`${basename(dirname(full))}/${basename(full)}`.toLowerCase() === 'data/ledger.db') throw new Error("That is the app's own database. Use a copy.");
	return full;
}

function time(label: string, run: () => unknown) {
	for (let i = 0; i < WARM_UP; i++) run();
	const times = Array.from({ length: RUNS }, () => {
		const start = performance.now();
		run();
		return performance.now() - start;
	}).sort((a, b) => a - b);
	const at = (part: number) => `${times[Math.floor(RUNS * part)].toFixed(2)} ms`;
	console.log(`${label}: middle ${at(0.5)}, slowest 5% from ${at(0.95)}`);
}

async function main() {
	process.env.DATABASE_PATH = copyFrom(process.argv[2]);
	const { CAMPAIGN_ID, loadContent } = await import('../src/lib/server/content.ts');
	const { listParty } = await import('../src/lib/server/party/store.ts');
	const { openPoints } = await import('../src/lib/server/party/settle.ts');
	const { buildChanges } = await import('../src/lib/builder/changes.ts');
	const { checkBuild, computeSheet } = await import('../src/lib/rules/index.ts');

	const content = loadContent();
	const { lookup } = content;
	const catalog = content.catalog();
	// A draft that was never sent to its player has no earlier build, so it's compared with itself.
	const party = listParty(CAMPAIGN_ID).flatMap(({ character, draft, imported }) => {
		const now = character.build ?? draft;
		return now ? [{ before: imported?.before ?? now, now }] : [];
	});
	console.log(`${party.length} characters, ${catalog.length} entries, ${RUNS} runs each`);

	time('loadContent', () => loadContent());
	time('Check and sheet', () => party.map(({ now }) => [checkBuild(now, lookup), computeSheet(now, lookup)]));
	time('openPoints and buildChanges', () => party.map(({ before, now }) => [openPoints(before, now, { lookup, catalog }), buildChanges(before, now, lookup)]));
}

main().catch((e) => {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
});
