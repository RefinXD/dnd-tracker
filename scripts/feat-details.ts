// Works out what ./fill-feats.ts adds to the library. Kept free of the database so the tests can run it.
import { isDeepStrictEqual } from 'node:util';
import { parseEntry, toValues } from '../src/lib/server/library/core.ts';
import type { EntryData } from '../src/lib/server/db/schema.ts';
import type { Effects } from '../src/lib/rules/types.ts';

const FIELDS = ['raises', 'saveFromRaise', 'expertiseChoice', 'skillOrExpertise', 'spellChoice', 'weaponMastery', 'asks', 'effects'] as const;
type Field = (typeof FIELDS)[number];

interface Feat {
	id: string;
	name: string;
	data: EntryData;
}
interface Detail {
	name: string;
	data: Pick<EntryData, Field>;
}
export interface Filled {
	changes: { id: string; data: EntryData }[];
	kept: string[]; // fields that were already set, by feat
	leftAlone: number; // feats with nothing left to fill in
}

const stop = (why: string) => new Error(`${why} Nothing was changed.`);

/** What is wrong with one feat's fields. They have to survive the library form, so the DM can edit the feat afterwards. */
function problemsIn(data: Record<string, unknown>): string[] {
	const unknown = Object.keys(data).filter((k) => !(FIELDS as readonly string[]).includes(k));
	if (unknown.length) return [`${unknown.join(', ')} can't be filled in; use ${FIELDS.join(', ')}.`];
	const about = { name: 'x', source: 'x', summary: 'x', wikidotUrl: null };
	const read = parseEntry('feat', toValues({ ...about, data: data as EntryData }, (id) => id), () => undefined, () => undefined);
	if (!read.ok) return read.problems;
	const lost = FIELDS.filter((k) => k in data && !isDeepStrictEqual(read.value.data[k], data[k]));
	return lost.length ? [`${lost.join(', ')} isn't written the way the library stores it.`] : [];
}

/** Checks every feat's fields before any are used, so one run lists all the mistakes in them. */
function readDetails(input: unknown): Detail[] {
	if (!Array.isArray(input)) throw stop('The file has to be a list of feats, each with a name and data.');
	const problems: string[] = [];
	const seen = new Set<string>();
	for (const [i, d] of input.entries()) {
		if (typeof d?.name !== 'string' || !d.name) {
			problems.push(`Feat ${i + 1} in the file has no name.`);
			continue;
		}
		if (seen.has(d.name.toLowerCase())) problems.push(`${d.name} is in the file twice.`);
		seen.add(d.name.toLowerCase());
		const empty = !d.data || typeof d.data !== 'object' || !Object.keys(d.data).length;
		for (const p of empty ? ['there is nothing to fill in.'] : problemsIn(d.data)) problems.push(`${d.name}: ${p}`);
	}
	if (problems.length) throw stop(problems.join('\n'));
	return input;
}

/** A feat's fields one by one, with each effect as a field of its own: 'effects.training'. */
const flat = ({ effects, ...rest }: Partial<Pick<EntryData, Field>>): Record<string, unknown> => ({ ...rest, ...Object.fromEntries(Object.entries(effects ?? {}).map(([k, v]) => [`effects.${k}`, v])) });

/** Adds the file's fields to the feats with those names. A field that is already set stays as it is. */
export function fillFeats(feats: Feat[], input: unknown): Filled {
	const details = readDetails(input);
	const byName = new Map(feats.map((f) => [f.name.toLowerCase(), f]));
	const lost = details.filter((d) => !byName.has(d.name.toLowerCase()));
	if (lost.length) throw stop(`Not in the library: ${lost.map((d) => d.name).join(', ')}.`);

	const out: Filled = { changes: [], kept: [], leftAlone: 0 };
	for (const d of details) {
		const feat = byName.get(d.name.toLowerCase())!;
		const [has, given] = [flat(feat.data), flat(d.data)];
		const fresh = Object.keys(given).filter((k) => has[k] === undefined);
		const kept = Object.keys(given).filter((k) => !fresh.includes(k)).map((k) => (isDeepStrictEqual(has[k], given[k]) ? k : `${k} (the file says something else)`));
		if (fresh.includes('raises') && feat.data.effects?.abilities) throw stop(`${feat.name}: it has a fixed increase in the library, so it can't have scores to choose from too.`);
		if (fresh.includes('effects.abilities') && feat.data.raises) throw stop(`${feat.name}: it has scores to choose from in the library, so it can't have a fixed increase too.`);
		if (kept.length) out.kept.push(`${feat.name}: ${kept.join(', ')}`);
		const own = Object.fromEntries(fresh.filter((k) => !k.startsWith('effects.')).map((k) => [k, given[k]]));
		const effects: Effects = { ...d.data.effects, ...feat.data.effects }; // what the feat has goes over what the file says
		if (fresh.length) out.changes.push({ id: feat.id, data: { ...feat.data, ...own, ...(d.data.effects ? { effects } : {}) } });
		else out.leftAlone++;
	}
	return out;
}
