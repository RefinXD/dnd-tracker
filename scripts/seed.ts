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
import { CLASSES } from '../src/lib/rules/data.ts';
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
const names = (list: Ref[] = []) => list.map((x) => x.name).join(', ');
/** Skill proficiencies in a list of proficiencies: 'skill-perception' -> 'perception'. */
const skillsIn = (list: Ref[] = []) => list.filter((p) => p.index.startsWith('skill-')).map((p) => p.index.slice(6));
const withSkills = (skills: string[]) => (skills.length ? { skillProficiencies: skills } : {});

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
	const [races, subraces, backgrounds, feats, subclasses, spells, traits, classes, features, equipment, magicItems] = await Promise.all([
		load<any>(base, '5e-SRD-Races.json'),
		load<any>(base, '5e-SRD-Subraces.json'),
		load<any>(base, '5e-SRD-Backgrounds.json'),
		load<any>(base, '5e-SRD-Feats.json'),
		load<any>(base, '5e-SRD-Subclasses.json'),
		load<any>(base, '5e-SRD-Spells.json'),
		load<any>(base, '5e-SRD-Traits.json'),
		load<any>(base, '5e-SRD-Classes.json'),
		load<any>(base, '5e-SRD-Features.json'),
		load<any>(base, '5e-SRD-Equipment.json'),
		load<any>(base, '5e-SRD-Magic-Items.json')
	]);
	const subclassClass = new Map<string, string>(subclasses.map((s: any) => [s.index, s.class.index]));
	const rows: Row[] = [];

	const traitSkills = (race: string) => traits.filter((t: any) => t.races.some((r: Ref) => r.index === race)).flatMap((t: any) => skillsIn(t.proficiencies));
	for (const r of races)
		rows.push({ id: r.index, type: 'race', name: r.name, data: { speed: r.speed, effects: { abilityBonuses: bonuses(r.ability_bonuses), ...withSkills(traitSkills(r.index)) } }, description: text([r.age, r.size_description, r.alignment].filter(Boolean)) });
	for (const r of subraces)
		rows.push({ id: r.index, type: 'subrace', name: r.name, data: { parent: r.race.index, effects: { abilityBonuses: bonuses(r.ability_bonuses), ...(r.index === 'hill-dwarf' ? { hpPerLevel: 1 } : {}) } }, description: text(r.desc) });
	for (const r of backgrounds)
		rows.push({ id: r.index, type: 'background', name: r.name, data: { effects: withSkills(skillsIn(r.starting_proficiencies)) }, description: text(r.feature?.desc) });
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
	rows.push(...classRows(classes, features), ...itemRows(equipment, magicItems));

	// Rows are saved by id, so a repeated id would silently replace an entry.
	const byId = new Map<string, Row>();
	for (const r of rows) {
		const other = byId.get(r.id);
		if (other) throw new Error(`Two SRD entries share the id "${r.id}": ${other.type} ${other.name} and ${r.type} ${r.name}.`);
		byId.set(r.id, r);
	}
	return rows;
}

function classRows(classes: any[], features: any[]): Row[] {
	const rows: Row[] = [];
	for (const c of classes) {
		const rules = CLASSES[c.index];
		const gear = [...(c.starting_equipment ?? []).map((x: any) => `${x.quantity > 1 ? `${x.quantity} × ` : ''}${x.equipment.name}`), ...(c.starting_equipment_options ?? []).map((o: any) => o.desc)];
		const proficiencies = (c.proficiencies ?? []).filter((p: Ref) => !p.index.startsWith('saving-throw-'));
		rows.push({
			id: c.index, // builds refer to classes by this id
			type: 'class',
			name: c.name,
			data: {},
			description: text([
				`Hit die: d${c.hit_die}`,
				`Saving throws: ${names(c.saving_throws)}`,
				`Proficiencies: ${proficiencies.map((p: Ref) => p.name).join('; ') || 'none'}`,
				...(c.proficiency_choices ?? []).map((p: any) => p.desc),
				`Subclass at level ${rules.subclassLevel}`,
				`Starting equipment: ${gear.join('; ')}`
			])
		});
	}
	// The data repeats a feature at each level that improves it, and has placeholders such as 'Path feature'.
	// Keep the first of each and drop the placeholders and ability score increases.
	const seen = new Set<string>();
	for (const f of [...features].sort((a, b) => a.level - b.level)) {
		const key = [f.class.index, f.subclass?.index, f.name].join('|');
		if (seen.has(key) || f.name === 'Ability Score Improvement' || f.name.endsWith(' feature')) continue;
		seen.add(key);
		rows.push({
			id: `feature-${f.index}`,
			type: f.subclass ? 'subclass-feature' : 'class-feature',
			name: f.name,
			data: { level: f.level, classes: [f.class.index], ...(f.subclass ? { parent: f.subclass.index } : {}) },
			description: text(f.desc)
		});
	}
	return rows;
}

/** Items get their own id prefixes: the shield would otherwise replace the Shield spell. */
function itemRows(equipment: any[], magicItems: any[]): Row[] {
	const rows: Row[] = [];
	const damage = (d: any) => `${d.damage_dice} ${d.damage_type?.name.toLowerCase() ?? ''}`.trim();
	for (const x of equipment) {
		const ac = x.armor_class;
		const shield = x.armor_category === 'Shield';
		const facts = [
			ac && `Armor class: ${shield ? '+' : ''}${ac.base}${ac.dex_bonus ? ` + Dexterity modifier${ac.max_bonus ? ` (at most ${ac.max_bonus})` : ''}` : ''}`,
			x.str_minimum && `Needs Strength ${x.str_minimum}`,
			x.stealth_disadvantage && 'Disadvantage on Dexterity (Stealth) checks',
			x.damage && `Damage: ${damage(x.damage)}${x.two_handed_damage ? `, or ${damage(x.two_handed_damage)} with two hands` : ''}`,
			(x.throw_range ?? (x.weapon_range === 'Ranged' ? x.range : undefined)) && `Range: ${(x.throw_range ?? x.range).normal}/${(x.throw_range ?? x.range).long} ft.`,
			x.properties?.length && `Properties: ${names(x.properties)}`,
			x.speed && `Speed: ${x.speed.quantity} ${x.speed.unit}`,
			x.capacity && `Carrying capacity: ${x.capacity}`,
			x.contents?.length && `Contains: ${x.contents.map((c: any) => `${c.quantity > 1 ? `${c.quantity} × ` : ''}${c.item.name}`).join(', ')}`
		].filter(Boolean) as string[];
		rows.push({
			id: `item-${x.index}`,
			type: 'equipment',
			name: x.name,
			data: {
				category: x.category_range ? `${x.category_range} weapon` : x.armor_category ? (shield ? 'Shield' : `${x.armor_category} armor`) : (x.gear_category?.name ?? x.tool_category ?? x.vehicle_category ?? x.equipment_category.name),
				cost: x.cost ? `${x.cost.quantity} ${x.cost.unit}` : undefined,
				weight: x.weight ? `${x.weight} lb.` : undefined
			},
			description: text([...facts, ...(x.desc ?? []), ...(x.special ?? [])]) || null
		});
	}
	for (const m of magicItems)
		rows.push({
			id: `magic-item-${m.index}`,
			type: 'magic-item',
			name: m.name,
			data: { category: m.equipment_category.name, rarity: m.rarity.name, attunement: /requires attunement/i.test(m.desc?.[0] ?? '') },
			description: text(m.desc)
		});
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
	console.log(`SRD: ${count('race')} races, ${count('subrace')} subraces, ${count('background')} backgrounds, ${count('feat')} feats, ${count('subclass')} subclasses, ${count('spell')} spells, ${count('class')} classes, ${count('class-feature') + count('subclass-feature')} class features, ${count('equipment')} equipment, ${count('magic-item')} magic items.`);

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
