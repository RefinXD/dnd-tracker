// Library rules: reading the entry form, who may see or change an entry, and what counts as "in use".
// Kept free of SvelteKit and the database so they run under plain `node --test`. Queries are in ./store.ts.
import { randomBytes } from 'node:crypto';
import { ABILITIES, CLASSES, SKILLS } from '../../rules/data.ts';
import type { Ability, Build, Effects, Entry, Scores } from '../../rules/types.ts';
import { FIELDS, RARITIES, SCHOOLS, type EntryType, type FormValues } from '../../library/fields.ts';
import type { EntryData } from '../db/schema.ts';

export type Status = 'approved' | 'suggested' | 'declined';

export interface Viewer {
	id: string;
	role: 'dm' | 'player';
}

interface Owned {
	status: Status;
	suggestedBy: string | null;
}

/** Approved entries are for everyone; a suggestion is only for the DM and the player who made it. */
export const canSee = (v: Viewer, e: Owned) => e.status === 'approved' || v.role === 'dm' || e.suggestedBy === v.id;
/** The DM edits anything; a player only their own suggestion, until it's approved. */
export const canEdit = (v: Viewer, e: Owned) => v.role === 'dm' || (e.status !== 'approved' && e.suggestedBy === v.id);

/** Ids for entries made in the app. The random part keeps them clear of SRD ids, which a reseed overwrites. */
export function newEntryId(name: string): string {
	const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
	return `hb-${slug ? `${slug}-` : ''}${randomBytes(4).toString('hex')}`;
}

/** Library entries a build refers to. */
export function entryIdsIn(b: Build): Set<string> {
	const ids = [b.raceId, b.subraceId, b.backgroundId, ...b.classes.map((c) => c.subclassId), ...b.choices.map((c) => c.featId), ...b.spells.map((s) => s.spellId)];
	return new Set(ids.filter((id): id is string => !!id));
}

/** A LIKE pattern that finds the text anywhere; use with ESCAPE '\'. */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// ---- The form ----

export interface ParsedEntry {
	name: string;
	source: string;
	summary: string | null;
	wikidotUrl: string | null;
	data: EntryData;
}

export type ParseResult = { ok: true; value: ParsedEntry } | { ok: false; problems: string[] };

/** Looks up an approved entry, for the parent and subclass fields. */
export type FindEntry = (id: string) => Pick<Entry, 'type' | 'classes'> | undefined;

/** Form values as plain lists of strings; files are dropped. */
export function formValues(form: FormData): FormValues {
	const out: FormValues = {};
	for (const [k, v] of form) if (typeof v === 'string') (out[k] ??= []).push(v);
	return out;
}

class Reader {
	readonly problems: string[] = [];
	private readonly form: FormValues;
	constructor(form: FormValues) {
		this.form = form;
	}

	list(name: string): string[] {
		return (this.form[name] ?? []).map((v) => v.trim()).filter(Boolean);
	}
	has(name: string): boolean {
		return this.list(name).length > 0;
	}
	text(name: string, label: string, max = 200): string | undefined {
		const v = (this.form[name]?.[0] ?? '').replace(/\s+/g, ' ').trim();
		if (v.length > max) this.problems.push(`${label}: use at most ${max} characters.`);
		return v || undefined;
	}
	/** A whole number, or undefined when left blank. */
	int(name: string, label: string, min: number, max: number): number | undefined {
		const v = this.text(name, label);
		if (v === undefined) return undefined;
		const n = Number(v);
		if (!/^[+-]?\d+$/.test(v) || n < min || n > max) {
			this.problems.push(`${label}: enter a whole number from ${min} to ${max}.`);
			return undefined;
		}
		return n;
	}
	oneOf(name: string, label: string, allowed: string[]): string | undefined {
		const v = this.text(name, label);
		if (v !== undefined && !allowed.includes(v)) {
			this.problems.push(`${label}: pick one from the list.`);
			return undefined;
		}
		return v;
	}
	/** Numbers for several keys at once (`save.str`, `save.dex`...). Blank and 0 are left out. */
	group(prefix: string, label: string, keys: string[], min: number, max: number): Record<string, number> | undefined {
		const out: Record<string, number> = {};
		for (const k of keys) {
			const n = this.int(`${prefix}.${k}`, `${label} (${k})`, min, max);
			if (n) out[k] = n;
		}
		return Object.keys(out).length ? out : undefined;
	}
	subset(name: string, label: string, allowed: string[]): string[] | undefined {
		const picked = [...new Set(this.list(name))];
		if (picked.some((p) => !allowed.includes(p))) this.problems.push(`${label}: pick from the list.`);
		return picked.length ? picked : undefined;
	}
}

/** Only links to the wikidot rules site: anything else (such as a javascript: link) is refused. */
function wikidotUrl(r: Reader): string | null {
	const raw = r.text('wikidotUrl', 'Rules link', 300);
	if (!raw) return null;
	const url = URL.canParse(raw) ? new URL(raw) : undefined;
	if (!url || !/^https?:$/.test(url.protocol) || !/(^|\.)wikidot\.com$/.test(url.hostname) || url.username) {
		r.problems.push('Rules link: use a full wikidot.com address, such as https://dnd5e.wikidot.com/feat:crusher.');
		return null;
	}
	return url.href;
}

/** The two fields that stay editable on SRD entries. */
export function parseNotes(form: FormValues): { ok: true; value: Pick<ParsedEntry, 'summary' | 'wikidotUrl'> } | { ok: false; problems: string[] } {
	const r = new Reader(form);
	const value = { summary: r.text('summary', 'Summary', 300) ?? null, wikidotUrl: wikidotUrl(r) };
	return r.problems.length ? { ok: false, problems: r.problems } : { ok: true, value };
}

export function parseEntry(type: EntryType, form: FormValues, find: FindEntry): ParseResult {
	const groups = FIELDS[type];
	if (!groups) return { ok: false, problems: ["Classes can't be added here."] };
	const r = new Reader(form);
	const name = r.text('name', 'Name', 100);
	if (!name) r.problems.push('Enter a name.');
	const source = r.text('source', 'Source', 100);
	if (!source) r.problems.push('Enter a source, such as the book title or "Homebrew".');
	const summary = r.text('summary', 'Summary', 300) ?? null;
	const link = wikidotUrl(r);
	if (!summary && !link && !(form.wikidotUrl?.[0] ?? '').trim()) r.problems.push('Add a summary, a rules link, or both.');

	const data: EntryData = {};
	const effects: Effects = {};
	const classIds = Object.keys(CLASSES);

	for (const g of groups) {
		if (g === 'spell') {
			data.level = r.int('level', 'Spell level', 0, 9);
			if (!r.has('level')) r.problems.push('Pick the spell level.');
			const classes = r.subset('classes', 'Classes', classIds) ?? [];
			for (const pair of new Set(r.list('subclassLists'))) {
				const [cls, sub] = [pair.slice(0, pair.indexOf(':')), pair.slice(pair.indexOf(':') + 1)];
				const s = find(sub);
				if (s?.type === 'subclass' && s.classes?.includes(cls)) classes.push(pair);
				else r.problems.push('Subclass spell lists: pick from the list.');
			}
			if (!classes.length) r.problems.push('Pick at least one class that can take this spell.');
			data.classes = classes;
			data.school = r.oneOf('school', 'School', SCHOOLS);
			data.castingTime = r.text('castingTime', 'Casting time');
			data.range = r.text('range', 'Range');
			data.components = r.text('components', 'Components', 300);
			data.duration = r.text('duration', 'Duration');
			data.concentration = r.has('concentration');
			data.ritual = r.has('ritual');
		}
		if (g === 'class') {
			const cls = r.oneOf('class', 'Class', classIds);
			if (cls) data.classes = [cls];
			else if (!r.has('class')) r.problems.push('Pick the class.');
		}
		if (g === 'featureLevel') {
			data.level = r.int('level', 'Level gained', 1, 20);
			if (!r.has('level')) r.problems.push('Enter the level it is gained at.');
		}
		if (g === 'parentRace' || g === 'parentSubclass') {
			const want = g === 'parentRace' ? 'race' : 'subclass';
			const id = r.text('parent', 'Parent');
			const parent = id ? find(id) : undefined;
			if (parent?.type !== want) r.problems.push(`Pick the ${want} it belongs to.`);
			data.parent = id;
			if (want === 'subclass') data.classes = parent?.classes; // so the class filter finds it
		}
		if (g === 'prereq') {
			const scores = r.group('prereq', 'Needs ability score', ABILITIES, 1, 20) as Partial<Scores> | undefined;
			const minLevel = r.int('minLevel', 'Needs character level', 1, 20);
			const proficiency = r.text('proficiency', 'Needs proficiency', 100);
			const prereq: NonNullable<Entry['prereq']> = {};
			if (scores) prereq[r.text('prereqMode', 'Ability scores') === 'any' ? 'anyAbility' : 'abilities'] = scores;
			if (minLevel) prereq.minLevel = minLevel;
			if (r.has('spellcasting')) prereq.spellcasting = true;
			if (proficiency) prereq.proficiency = proficiency;
			if (Object.keys(prereq).length) data.prereq = prereq;
		}
		if (g === 'speed') {
			data.speed = r.int('speed', 'Speed', 0, 120);
			if (!r.has('speed')) r.problems.push('Enter the walking speed.');
		}
		if (g === 'racial') effects.abilityBonuses = r.group('racial', 'Racial bonus', ABILITIES, -4, 4);
		if (g === 'abilities') effects.abilities = r.group('ability', 'Ability increase', ABILITIES, 0, 4);
		if (g === 'caster' && r.has('caster')) {
			effects.caster = 'third';
			effects.castAbility = r.oneOf('castAbility', 'Spellcasting ability', ABILITIES) as Ability | undefined;
			if (!r.has('castAbility')) r.problems.push('Pick the spellcasting ability.');
		}
		if (g === 'effects') {
			effects.ac = r.int('ac', 'Armor class', -10, 10) || undefined;
			effects.initiative = r.int('initiative', 'Initiative', -10, 10) || undefined;
			effects.hpPerLevel = r.int('hpPerLevel', 'Hit points per level', -5, 5) || undefined;
			effects.speed = r.int('speedBonus', 'Speed bonus', -60, 60) || undefined;
			effects.saves = r.group('save', 'Saving throw', ABILITIES, -10, 10) as Partial<Scores> | undefined;
			effects.skills = r.group('skill', 'Skill', Object.keys(SKILLS), -10, 10);
			effects.passive = r.group('passive', 'Passive', ['perception', 'insight', 'investigation'], -10, 10);
			effects.saveProficiencies = r.subset('saveProf', 'Saving throw proficiencies', ABILITIES) as Ability[] | undefined;
			effects.skillProficiencies = r.subset('skillProf', 'Skill proficiencies', Object.keys(SKILLS));
		}
		if (g === 'item') {
			data.category = r.text('category', 'Category', 60);
			data.cost = r.text('cost', 'Cost', 40);
			data.weight = r.text('weight', 'Weight', 40);
		}
		if (g === 'magic') {
			data.rarity = r.oneOf('rarity', 'Rarity', RARITIES);
			data.attunement = r.has('attunement');
		}
	}
	for (const k of Object.keys(effects) as (keyof Effects)[]) if (effects[k] === undefined) delete effects[k];
	if (Object.keys(effects).length) data.effects = effects;

	if (r.problems.length) return { ok: false, problems: [...new Set(r.problems)] };
	return { ok: true, value: { name: name!, source: source!, summary, wikidotUrl: link, data } };
}

/** The reverse of parseEntry: fills the form from a stored entry. */
export function toValues(row: { name: string; source: string; summary: string | null; wikidotUrl: string | null; data: EntryData }): FormValues {
	const out: FormValues = {};
	const put = (k: string, v: unknown) => {
		if (v === undefined || v === null || v === false) return;
		out[k] = (Array.isArray(v) ? v : [v === true ? 'on' : v]).map(String);
	};
	const each = (prefix: string, m?: Record<string, number | undefined>) => {
		for (const [k, v] of Object.entries(m ?? {})) put(`${prefix}.${k}`, v);
	};
	const { data: d } = row;
	const e = d.effects ?? {};
	const classes = d.classes ?? [];
	for (const k of ['name', 'source', 'summary', 'wikidotUrl'] as const) put(k, row[k]);
	for (const k of ['level', 'parent', 'school', 'castingTime', 'range', 'components', 'duration', 'concentration', 'ritual', 'speed', 'category', 'cost', 'weight', 'rarity', 'attunement'] as const) put(k, d[k]);
	put('classes', classes.filter((c) => !c.includes(':')));
	put('subclassLists', classes.filter((c) => c.includes(':')));
	put('class', classes[0]);
	put('prereqMode', d.prereq?.anyAbility ? 'any' : 'all');
	each('prereq', d.prereq?.anyAbility ?? d.prereq?.abilities);
	for (const k of ['minLevel', 'spellcasting', 'proficiency'] as const) put(k, d.prereq?.[k]);
	each('racial', e.abilityBonuses);
	each('ability', e.abilities);
	put('caster', e.caster === 'third');
	for (const k of ['castAbility', 'ac', 'initiative', 'hpPerLevel'] as const) put(k, e[k]);
	put('speedBonus', e.speed);
	each('save', e.saves);
	each('skill', e.skills);
	each('passive', e.passive);
	put('saveProf', e.saveProficiencies);
	put('skillProf', e.skillProficiencies);
	return out;
}
