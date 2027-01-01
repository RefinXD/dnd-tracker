// Seeds the campaign and the SRD 5.2.1 content library (2024 rules) from the open 5e-database project
// (https://github.com/5e-bits/5e-database, MIT; the SRD itself is under CC-BY-4.0).
// Safe to re-run: SRD rows are upserted, and DM-made entries and real characters are never touched. SRD entries that
// are no longer in the data, such as those of the 2014 rules, are removed unless something still uses them.
//
//   npm run seed              campaign + SRD + one sample character
//   npm run seed:no-sample    campaign + SRD only
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../src/lib/server/db/index.ts';
import { CAMPAIGN_ID } from '../src/lib/server/content.ts';
import { saveSrd, usesOf } from '../src/lib/server/library/store.ts';
import type { EntryData } from '../src/lib/server/db/schema.ts';
import { CLASSES, SKILLS, SUBCLASS_LEVEL } from '../src/lib/rules/data.ts';
import type { Ability, Build, Entry, GrantedSpell, Scores } from '../src/lib/rules/types.ts';
import { ACTION_TAGS, NO_ACTION, cantripOf, tagProblems } from './action-tags.ts';
import { ITEM_ACTIONS, NO_ITEM_ACTION, UNSAID, itemTagProblems } from './item-actions.ts';
import { SRD_SPELL_TAGS } from './spell-tags.ts';
import { CLASS_OPTIONS, FEAT_DATA, LINEAGE_DATA, SPECIES_DATA, SUBCLASS_DATA } from './srd-2024.ts';
import { armorOf, corrected, isShield, weaponOf } from './srd-items.ts';

const CANDIDATE_BASES = [
	process.env.SRD_BASE_URL,
	'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2024/en/',
	'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2024/'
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
/** Joins paragraphs, and clears up what the data keeps from the printed page: bold marks and words split over two lines. */
const text = (...parts: (string | string[] | null | undefined | false)[]) =>
	parts
		.flat()
		.filter((p): p is string => !!p)
		.join('\n\n')
		.replace(/\*\*/g, '')
		.replace(/(\d|time)- (?=[a-z])/g, '$1-')
		.replace(/([A-Za-z])- (?!(?:and|or|to)\b)(?=[a-z])/g, '$1')
		.replace(/^[ \t]+|[ \t]+$/gm, '') || null;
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
	const [species, lineages, backgrounds, feats, subclasses, spells, traits, classes, features, equipment, magicItems] = await Promise.all([
		load<any>(base, '5e-SRD-Species.json'),
		load<any>(base, '5e-SRD-Subspecies.json'),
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
	const rows: Row[] = [];
	const traitText = new Map<string, string>(traits.map((t: any) => [t.index, `${t.name}. ${t.description}`]));

	for (const r of species)
		rows.push({
			id: r.index,
			type: 'species',
			name: r.name,
			data: { speed: r.speed, ...(r.subspecies?.length ? { needsLineage: true } : {}), ...SPECIES_DATA[r.index] },
			description: text(`Size: ${r.size || 'Medium or Small, chosen with the species'}`, r.traits.map((t: Ref) => traitText.get(t.index)))
		});
	for (const r of lineages) {
		// A trait such as 'lineage-spell-misty-step', gained at character level 5, is an always prepared spell.
		const granted: GrantedSpell[] = r.traits.filter((t: any) => t.index.startsWith('lineage-spell-')).map((t: any) => ({ level: t.level, spellId: t.index.slice(14) }));
		const extra = LINEAGE_DATA[r.index];
		const spells = [...(extra?.spells ?? []), ...granted];
		rows.push({
			id: r.index,
			type: 'lineage',
			name: lineageName(r.name, r.species.name),
			data: { parent: r.species.index, ...extra, ...(spells.length ? { spells } : {}) },
			description: text(r.traits.map((t: Ref) => traitText.get(t.index)))
		});
	}
	for (const r of backgrounds)
		rows.push({
			id: r.index,
			type: 'background',
			name: r.name,
			data: {
				abilityOptions: r.ability_scores.map((a: Ref) => a.index as Ability),
				originFeat: { id: r.feat.index, ...(r.feat.note ? { spellList: r.feat.note.toLowerCase() } : {}) },
				effects: { skillProficiencies: skillsIn(r.proficiencies) }
			},
			description: text(`Proficiencies: ${names(r.proficiencies).replace(/(Skill|Tool): /g, '')}`, r.equipment_options?.map((o: any) => `Equipment: ${o.desc}`))
		});
	for (const f of feats) {
		const anyAbility: Partial<Scores> = Object.fromEntries((f.prerequisite_options?.from.options ?? []).map((o: any) => [o.ability_score.index, o.minimum_score]));
		const minLevel = f.prerequisites?.minimum_level;
		const prereq = { ...(minLevel ? { minLevel } : {}), ...(Object.keys(anyAbility).length ? { anyAbility } : {}) };
		rows.push({
			id: f.index,
			type: 'feat',
			name: f.name,
			data: { featKind: f.type, ...(f.repeatable ? { repeatable: true } : {}), ...(Object.keys(prereq).length ? { prereq } : {}), ...FEAT_DATA[f.index] },
			description: text(f.description, typeof f.repeatable === 'string' && f.repeatable)
		});
	}
	for (const s of subclasses) rows.push({ id: s.index, type: 'subclass', name: s.name, data: { classes: [s.class.index], ...SUBCLASS_DATA[s.index] }, description: text(s.description) });
	for (const s of spells) {
		const cantrip = cantripOf(s);
		const [range, strayComponents] = (s.range ?? '').split(/ Components?: /); // some spells have both in one field
		rows.push({
			id: s.index,
			type: 'spell',
			name: s.name,
			data: {
				level: s.level,
				classes: (s.classes ?? []).map((c: Ref) => c.index),
				school: s.school?.name,
				castingTime: s.casting_time,
				range,
				components: (s.components?.length ? s.components.join(', ') : (strayComponents ?? '')) + (s.material ? ` (${s.material})` : ''),
				duration: s.duration?.replace(/^Concentration,? up/, 'Up'),
				concentration: !!s.concentration || /^Concentration\b/.test(s.duration ?? ''), // one spell only says so here
				ritual: !!s.ritual,
				...(cantrip ? { cantrip } : {}),
				...SRD_SPELL_TAGS.get(s.index)
			},
			description: text(s.description, s.higher_level && `At higher levels: ${s.higher_level}`)
		});
	}
	rows.push(...classRows(classes, features), ...itemRows(equipment.map(corrected), magicItems), ...CLASS_OPTIONS.map((o): Row => ({ ...o, type: 'class-option' })));

	// Rows are saved by id, so a repeated id would silently replace an entry.
	const byId = new Map<string, Row>();
	for (const r of rows) {
		const other = byId.get(r.id);
		if (other) throw new Error(`Two SRD entries share the id "${r.id}": ${other.type} ${other.name} and ${r.type} ${r.name}.`);
		byId.set(r.id, r);
	}
	// The rules checker trusts these ids, so a typing mistake must not get through.
	const granted = [...rows.flatMap((r) => r.data.spells ?? []), ...Object.values(CLASSES).flatMap((c) => c.spells ?? [])].map((g) => g.spellId);
	const wrong = granted.filter((id) => byId.get(id)?.type !== 'spell');
	if (wrong.length) throw new Error(`Always prepared spells that don't exist: ${wrong.join(', ')}.`);
	const lost = [...Object.keys(SPECIES_DATA), ...Object.keys(LINEAGE_DATA), ...Object.keys(SUBCLASS_DATA), ...Object.keys(FEAT_DATA)].filter((id) => !byId.has(id));
	if (lost.length) throw new Error(`scripts/srd-2024.ts names entries that don't exist: ${lost.join(', ')}.`);
	const usable = rows.filter((r) => ['class-feature', 'subclass-feature', 'feat', 'species', 'lineage'].includes(r.type));
	const lostActions = [...Object.keys(ACTION_TAGS), ...NO_ACTION].filter((id) => !usable.some((r) => r.id === id));
	if (lostActions.length) throw new Error(`scripts/action-tags.ts names entries that don't exist: ${lostActions.join(', ')}.`);
	for (const r of usable) if (ACTION_TAGS[r.id]) r.data.actions = ACTION_TAGS[r.id];
	const doubts = tagProblems(usable);
	if (doubts.length) console.warn(`Look at scripts/action-tags.ts again:\n${doubts.join('\n')}`);
	const items = rows.filter((r) => r.type === 'equipment' || r.type === 'magic-item');
	const lostItems = [...Object.keys(ITEM_ACTIONS), ...NO_ITEM_ACTION, ...UNSAID].filter((id) => !items.some((r) => r.id === id));
	if (lostItems.length) throw new Error(`scripts/item-actions.ts names items that don't exist: ${lostItems.join(', ')}.`);
	for (const r of items) if (ITEM_ACTIONS[r.id]) r.data.actions = ITEM_ACTIONS[r.id];
	const itemDoubts = itemTagProblems(items, new Map(rows.filter((r) => r.type === 'spell').map((r) => [r.name, r.data.castingTime ?? ''])));
	if (itemDoubts.length) console.warn(`Look at scripts/item-actions.ts again:\n${itemDoubts.join('\n')}`);
	const lostTags = [...SRD_SPELL_TAGS.keys()].filter((id) => byId.get(id)?.type !== 'spell');
	if (lostTags.length) throw new Error(`scripts/spell-tags.ts names spells that don't exist: ${lostTags.join(', ')}.`);
	const untagged = rows.filter((r) => r.type === 'spell' && !r.data.traits);
	if (untagged.length) console.warn(`No traits in scripts/spell-tags.ts, so the filters won't find them: ${untagged.map((r) => r.name).join(', ')}.`);
	return rows;
}

/** 'Elven Lineage: High Elf' -> 'High Elf', 'Fiendish Legacy: Infernal' -> 'Infernal Tiefling', "Giant Ancestry: Hill's Tumble" -> "Goliath (Hill's Tumble)". */
function lineageName(name: string, species: string): string {
	const own = name.split(': ').at(-1)!;
	if (species === 'Elf' || own.includes(species)) return own;
	return species === 'Goliath' ? `${species} (${own})` : `${own} ${species}`;
}

function classRows(classes: any[], features: any[]): Row[] {
	const rows: Row[] = [];
	for (const c of classes) {
		const rules = CLASSES[c.index];
		const skillName = (id: string) => id.replace(/-/g, ' ').replace(/^\w/, (x) => x.toUpperCase());
		const proficiencies = (c.proficiencies ?? []).filter((p: Ref) => !p.index.startsWith('saving-throw-'));
		rows.push({
			id: c.index, // builds refer to classes by this id
			type: 'class',
			name: c.name,
			data: {},
			description: text(
				`Hit die: d${c.hit_die}`,
				`Saving throws: ${names(c.saving_throws)}`,
				`Proficiencies: ${names(proficiencies) || 'none'}`,
				`Skills: choose ${rules.skills.count} from ${rules.skills.from ? rules.skills.from.map(skillName).join(', ') : 'any'}`,
				(c.proficiency_choices ?? []).filter((p: any) => !Object.keys(SKILLS).some((k) => p.desc.includes(skillName(k)) || /skill/i.test(p.desc))).map((p: any) => p.desc),
				`Subclass at level ${SUBCLASS_LEVEL}`,
				(c.starting_equipment_options ?? []).map((o: any) => `Starting equipment: ${o.desc}`)
			)
		});
	}
	// The data repeats a feature at each level that improves it, and has placeholders such as 'Bard Subclass'.
	// Keep the first of each and drop the placeholders and ability score increases.
	const seen = new Set<string>();
	const levelOf = (f: any) => Number(f.level.index.split('-').at(-1)); // 'barbarian-1'
	for (const f of [...features].sort((a, b) => levelOf(a) - levelOf(b))) {
		const key = [f.class.index, f.subclass?.index, f.name].join('|');
		if (seen.has(key) || f.name === 'Ability Score Improvement' || f.name.endsWith(' Subclass')) continue;
		seen.add(key);
		rows.push({
			id: `feature-${f.index}`,
			type: f.subclass ? 'subclass-feature' : 'class-feature',
			name: f.name,
			data: { level: levelOf(f), classes: [f.class.index], ...(f.subclass ? { parent: f.subclass.index } : {}) },
			description: text(f.description)
		});
	}
	return rows;
}

/** Items get their own id prefixes: the shield would otherwise replace the Shield spell. */
function itemRows(equipment: any[], magicItems: any[]): Row[] {
	/** The most telling of an item's categories: 'Martial melee weapon', 'Heavy armor', "Artisan's Tools". */
	const category = (list: Ref[]) => {
		const weapon = list.map((c) => /^(simple|martial)-(melee|ranged)-weapons$/.exec(c.index)).find(Boolean);
		if (weapon) return `${weapon[1] === 'simple' ? 'Simple' : 'Martial'} ${weapon[2]} weapon`;
		const best = list.find((c) => /^(light|medium|heavy)-armor$|^shields$/.test(c.index)) ?? list.find((c) => !['adventuring-gear', 'tools'].includes(c.index)) ?? list[0];
		return best.index === 'shields' ? 'Shield' : best.index.endsWith('-armor') ? best.name!.replace('Armor', 'armor') : best.name;
	};
	const rows: Row[] = [];
	const damage = (d: any) => `${d.damage_dice} ${d.damage_type?.name.toLowerCase() ?? ''}`.trim();
	for (const x of equipment) {
		const ac = x.armor_class;
		const kind = category(x.equipment_categories);
		const shield = kind === 'Shield';
		const range = x.throw_range ?? (kind?.includes('ranged') ? x.range : undefined);
		const facts = [
			ac && `Armor class: ${shield ? '+' : ''}${ac.base}${ac.dex_bonus ? ` + Dexterity modifier${ac.max_bonus ? ` (at most ${ac.max_bonus})` : ''}` : ''}`,
			x.str_minimum && `Needs Strength ${x.str_minimum}`,
			x.stealth_disadvantage && 'Disadvantage on Dexterity (Stealth) checks',
			x.damage && `Damage: ${damage(x.damage)}${x.two_handed_damage ? `, or ${damage(x.two_handed_damage)} with two hands` : ''}`,
			range && `Range: ${range.normal}/${range.long} ft.`,
			x.properties?.length && `Properties: ${names(x.properties)}`,
			x.mastery && `Mastery: ${x.mastery.name}`,
			x.ammunition && `Ammunition: ${x.ammunition.name}`,
			x.ability && `Ability: ${x.ability.name}`,
			x.contents?.length && `Contains: ${x.contents.map((c: any) => `${c.quantity > 1 ? `${c.quantity} × ` : ''}${c.item.name}`).join(', ')}`
		].filter(Boolean) as string[];
		rows.push({
			id: `item-${x.index}`,
			type: 'equipment',
			name: x.name,
			data: {
				category: kind,
				cost: x.cost ? `${x.cost.quantity} ${x.cost.unit}` : undefined,
				weight: x.weight ? `${x.weight} lb.` : undefined,
				weapon: weaponOf(x),
				armor: armorOf(x),
				shield: isShield(x) || undefined
			},
			description: text(facts, x.description)
		});
	}
	for (const m of magicItems)
		rows.push({
			id: `magic-item-${m.index}`,
			type: 'magic-item',
			name: m.name,
			data: { category: m.equipment_category.name, rarity: m.rarity.name, attunement: !!m.attunement },
			description: text(m.desc)
		});
	return rows;
}

const wizard = (...ids: string[]) => ids.map((spellId) => ({ classId: 'wizard', spellId, prepared: true }));
const sampleBuild: Build = {
	version: 2,
	name: 'Sample Wizard',
	speciesId: 'human',
	backgroundId: 'sage',
	abilityMethod: 'point-buy',
	baseScores: { str: 8, dex: 14, con: 14, int: 15, wis: 12, cha: 8 },
	backgroundBonuses: { int: 2, con: 1 },
	classes: [{ classId: 'wizard', level: 5, subclassId: 'evoker' }],
	hpMethod: 'average',
	feats: [
		{ featId: 'magic-initiate', from: 'background', spellList: 'wizard' },
		{ featId: 'alert', from: 'species' },
		{ featId: 'ability-score-improvement', from: 'level', classId: 'wizard', classLevel: 4, asi: { int: 2 } }
	],
	skills: ['investigation', 'insight', 'perception'],
	expertise: ['arcana'],
	options: [],
	spells: [
		...wizard('fire-bolt', 'mage-hand', 'light', 'minor-illusion'),
		...wizard('magic-missile', 'shield', 'detect-magic', 'mage-armor', 'misty-step', 'scorching-ray', 'web', 'fireball', 'counterspell'),
		...wizard('feather-fall', 'sleep', 'thunderwave', 'identify', 'invisibility', 'shatter', 'fly', 'haste').map((p) => ({ ...p, prepared: false })),
		...['ray-of-frost', 'prestidigitation', 'find-familiar'].map((spellId) => ({ spellId, grantedBy: 'magic-initiate:wizard', prepared: true }))
	]
};

/** Removes SRD entries that aren't in this seed. Throws, so nothing is saved, if something still uses one. */
function removeOld(keep: Set<string>): number {
	const { entries } = schema;
	const old = db.select({ id: entries.id, name: entries.name }).from(entries).where(and(eq(entries.campaignId, CAMPAIGN_ID), eq(entries.srd, true))).all().filter((e) => !keep.has(e.id));
	const going = new Set(old.map((e) => e.name));
	const used = old.flatMap((e) => {
		const by = usesOf(CAMPAIGN_ID, e.id).filter((name) => !going.has(name)); // old entries that only refer to each other can go
		return by.length ? [`${e.name} (used by ${by.join(', ')})`] : [];
	});
	if (used.length) throw new Error(`These SRD entries are not in the 2024 rules but are still used:\n${used.join('\n')}\nNothing was changed.`);
	for (let i = 0; i < old.length; i += 500) db.delete(entries).where(inArray(entries.id, old.slice(i, i + 500).map((e) => e.id))).run();
	return old.length;
}

async function main() {
	const withSample = !process.argv.includes('--no-sample');

	db.insert(schema.campaigns)
		.values({ id: CAMPAIGN_ID, name: 'Main campaign', ruleset: '2024', options: { multiclassing: true } })
		.onConflictDoNothing()
		.run();

	const rows = await srdRows();
	const removed = db.transaction(() => {
		saveSrd(CAMPAIGN_ID, rows);
		return removeOld(new Set(rows.map((r) => r.id)));
	});
	if (removed) console.log(`Removed ${removed} SRD entries that are no longer in the data.`);
	const count = (t: string) => rows.filter((r) => r.type === t).length;
	console.log(`SRD: ${count('species')} species, ${count('lineage')} lineages, ${count('background')} backgrounds, ${count('feat')} feats, ${count('subclass')} subclasses, ${count('spell')} spells, ${count('class')} classes, ${count('class-feature') + count('subclass-feature')} class features, ${count('class-option')} class options, ${count('equipment')} equipment, ${count('magic-item')} magic items.`);

	if (withSample) {
		const existing = db.select().from(schema.characters).where(eq(schema.characters.isSample, true)).get();
		if (!existing) {
			db.insert(schema.characters)
				.values({ id: crypto.randomUUID(), campaignId: CAMPAIGN_ID, name: sampleBuild.name, build: sampleBuild, isSample: true, items: [], notes: 'Sample character to show the sheet. Delete it once real characters exist.' })
				.run();
			console.log('Added one sample character.');
		}
	}
}

main().catch((e) => {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
});
