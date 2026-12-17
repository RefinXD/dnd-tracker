// Seeds the campaign and the SRD 5.1 content library from the open 5e-database project
// (https://github.com/5e-bits/5e-database, MIT; content under the SRD's open licence).
// Safe to re-run: SRD rows are upserted, DM-made entries and characters are never touched.
//
//   npm run seed              campaign + SRD + one sample character
//   npm run seed:no-sample    campaign + SRD only
import { eq } from 'drizzle-orm';
import { db, schema } from '../src/lib/server/db/index.ts';
import { CAMPAIGN_ID } from '../src/lib/server/content.ts';
import type { EntryData } from '../src/lib/server/db/schema.ts';
import type { Ability, Build, Entry, Scores } from '../src/lib/rules/types.ts';

const CANDIDATE_BASES = [
	process.env.SRD_BASE_URL,
	'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2014/en/',
	'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2014/',
	'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/'
].filter(Boolean) as string[];

async function findBase(): Promise<string> {
	for (const base of CANDIDATE_BASES) {
		const res = await fetch(base + '5e-SRD-Spells.json', { method: 'HEAD' }).catch(() => undefined);
		if (res?.ok) return base;
	}
	throw new Error(`Could not find the 5e-database files. Tried:\n${CANDIDATE_BASES.join('\n')}\nSet SRD_BASE_URL to the folder holding 5e-SRD-Spells.json.`);
}

async function load<T>(base: string, file: string): Promise<T[]> {
	const res = await fetch(base + file);
	if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
	return (await res.json()) as T[];
}

type Ref = { index: string; name?: string };
type Bonus = { ability_score: Ref; bonus: number };
const bonuses = (list: Bonus[] = []): Partial<Scores> =>
	Object.fromEntries(list.map((b) => [b.ability_score.index as Ability, b.bonus]));
const text = (d?: string[] | string) => (Array.isArray(d) ? d.join('\n\n') : (d ?? null));

interface Row {
	id: string;
	type: Entry['type'];
	name: string;
	data: EntryData;
	description: string | null;
}

async function srdRows(): Promise<Row[]> {
	const base = await findBase();
	console.log(`Loading SRD data from ${base}`);
	const [races, subraces, backgrounds, feats, subclasses, spells] = await Promise.all([
		load<any>(base, '5e-SRD-Races.json'),
		load<any>(base, '5e-SRD-Subraces.json'),
		load<any>(base, '5e-SRD-Backgrounds.json'),
		load<any>(base, '5e-SRD-Feats.json'),
		load<any>(base, '5e-SRD-Subclasses.json'),
		load<any>(base, '5e-SRD-Spells.json')
	]);
	const subclassClass = new Map<string, string>(subclasses.map((s: any) => [s.index, s.class.index]));
	const rows: Row[] = [];

	for (const r of races)
		rows.push({ id: r.index, type: 'race', name: r.name, data: { effects: { abilityBonuses: bonuses(r.ability_bonuses) } }, description: text([r.age, r.size_description, r.alignment].filter(Boolean)) });
	for (const r of subraces)
		rows.push({ id: r.index, type: 'subrace', name: r.name, data: { parent: r.race.index, effects: { abilityBonuses: bonuses(r.ability_bonuses) } }, description: text(r.desc) });
	for (const r of backgrounds)
		rows.push({ id: r.index, type: 'background', name: r.name, data: {}, description: text(r.feature?.desc) });
	for (const f of feats) {
		const need = Object.fromEntries((f.prerequisites ?? []).filter((p: any) => p.ability_score).map((p: any) => [p.ability_score.index, p.minimum_score]));
		rows.push({ id: f.index, type: 'feat', name: f.name, data: Object.keys(need).length ? { prereq: { abilities: need } } : {}, description: text(f.desc) });
	}
	for (const s of subclasses)
		rows.push({ id: s.index, type: 'subclass', name: s.name, data: { classes: [s.class.index] }, description: text(s.desc) });
	for (const s of spells) {
		const lists = (s.classes ?? []).map((c: Ref) => c.index);
		for (const sc of s.subclasses ?? []) {
			const cls = subclassClass.get(sc.index);
			if (cls) lists.push(`${cls}:${sc.index}`);
		}
		rows.push({
			id: s.index,
			type: 'spell',
			name: s.name,
			data: {
				level: s.level,
				classes: lists,
				school: s.school?.name,
				castingTime: s.casting_time,
				range: s.range,
				components: [...(s.components ?? [])].join(', ') + (s.material ? ` (${s.material})` : ''),
				duration: s.duration,
				concentration: !!s.concentration,
				ritual: !!s.ritual
			},
			description: text([...(s.desc ?? []), ...(s.higher_level ?? [])])
		});
	}
	return rows;
}

const sampleBuild: Build = {
	version: 1,
	name: 'Sample Wizard',
	raceId: 'human',
	backgroundId: 'acolyte',
	abilityMethod: 'point-buy',
	baseScores: { str: 8, dex: 14, con: 14, int: 15, wis: 12, cha: 8 },
	racialBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
	customOrigin: false,
	classes: [{ classId: 'wizard', level: 5, subclassId: 'evocation' }],
	hpMethod: 'average',
	choices: [{ classId: 'wizard', classLevel: 4, kind: 'asi', asi: { int: 2 } }],
	skills: ['arcana', 'investigation', 'insight', 'religion'],
	expertise: [],
	spells: ['fire-bolt', 'mage-hand', 'light', 'magic-missile', 'shield', 'detect-magic', 'misty-step', 'scorching-ray', 'fireball', 'counterspell'].map((spellId) => ({ classId: 'wizard', spellId, prepared: true }))
};

async function main() {
	const withSample = !process.argv.includes('--no-sample');

	db.insert(schema.campaigns)
		.values({ id: CAMPAIGN_ID, name: 'Main campaign', options: { multiclassing: true, feats: true, customOrigin: true } })
		.onConflictDoNothing()
		.run();

	const rows = await srdRows();
	db.transaction((tx) => {
		for (const r of rows) {
			const values = { ...r, campaignId: CAMPAIGN_ID, source: 'SRD 5.1', srd: true, status: 'approved' as const };
			tx.insert(schema.entries)
				.values(values)
				.onConflictDoUpdate({ target: schema.entries.id, set: { name: r.name, type: r.type, data: r.data, description: r.description } })
				.run();
		}
	});
	const count = (t: string) => rows.filter((r) => r.type === t).length;
	console.log(`SRD: ${count('race')} races, ${count('subrace')} subraces, ${count('background')} backgrounds, ${count('feat')} feats, ${count('subclass')} subclasses, ${count('spell')} spells.`);

	if (withSample) {
		const existing = db.select().from(schema.characters).where(eq(schema.characters.isSample, true)).get();
		if (!existing) {
			db.insert(schema.characters)
				.values({ id: crypto.randomUUID(), campaignId: CAMPAIGN_ID, name: sampleBuild.name, build: sampleBuild, isSample: true, notes: 'Sample character to show the sheet. Delete it once real characters exist.' })
				.run();
			console.log('Added one sample character.');
		}
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
