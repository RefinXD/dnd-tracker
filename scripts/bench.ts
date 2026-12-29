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
	const { CAMPAIGN_ID, builderEntries, loadContent } = await import('../src/lib/server/content.ts');
	const { listParty } = await import('../src/lib/server/party/store.ts');
	const { openPoints } = await import('../src/lib/server/party/settle.ts');
	const { buildChanges } = await import('../src/lib/builder/changes.ts');
	const { choicesFor } = await import('../src/lib/builder/choices.ts');
	const { setField } = await import('../src/lib/builder/edits.ts');
	const { makeContent } = await import('../src/lib/builder/options.ts');
	const { readBuild } = await import('../src/lib/builder/read.ts');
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

	// What the builder page does after each change, for one character at a time. It has to fit in one screen frame, 16 ms.
	const entries = builderEntries(CAMPAIGN_ID);
	const page = makeContent(entries);
	const levelled = party.map(({ now }) => ({ now, next: { ...now, classes: now.classes.map((c, i) => (i ? c : { ...c, level: c.level + 1 })) } }));
	let turn = 0;
	time('choicesFor, sheet and buildChanges, one character', () => {
		const { now, next } = levelled[turn++ % levelled.length];
		return [choicesFor(now, next, page), computeSheet(next, page.lookup), buildChanges(now, next, page.lookup)];
	});
	// Changes to every field of every character, taken in turn: the last option, or 9 where there are none. Some take more out than others.
	const changes = levelled.flatMap(({ now, next }) =>
		choicesFor(next, next, page).sections.flatMap((s) => s.fields.map((f) => ({ now, next, name: f.name, values: 'options' in f ? f.options.slice(-1).map((o) => o.id) : ['9'] })))
	);
	time(`setField and all of the above, ${changes.length} different changes`, () => {
		const { now, next, name, values } = changes[turn++ % changes.length];
		const { build } = setField(next, name, values, page, now);
		return [choicesFor(now, build, page), computeSheet(build, page.lookup), buildChanges(now, build, page.lookup)];
	});
	time('setField alone', () => {
		const { now, next, name, values } = changes[turn++ % changes.length];
		return setField(next, name, values, page, now);
	});
	const posts = levelled.map(({ now, next }) => ({ now, post: JSON.stringify(next) }));
	time('readBuild, one character', () => {
		const { now, post } = posts[turn++ % posts.length];
		return readBuild(JSON.parse(post), now, page);
	});
	time('builderEntries', () => builderEntries(CAMPAIGN_ID));
	console.log(`builderEntries: ${entries.length} entries, ${(Buffer.byteLength(JSON.stringify(entries)) / 1024).toFixed(0)} KB as JSON`);
}

main().catch((e) => {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
});
