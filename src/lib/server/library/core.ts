// Library rules: reading the entry form, who may see or change an entry, and what counts as "in use".
// Kept free of SvelteKit and the database so they run under plain `node --test`. Queries are in ./store.ts.
import { randomBytes } from 'node:crypto';
import { ABILITIES, CLASSES, MAGIC_INITIATE, MAGIC_INITIATE_LISTS, SKILLS } from '../../rules/data.ts';
import { armorKind } from '../../rules/gear.ts';
import type { Ability, ActionKind, ActionTag, Armor, ArmorKind, Build, Effects, Entry, GrantedSpell, Item, Scores, Weapon } from '../../rules/types.ts';
import { ACTION_KINDS, ARMOR_KINDS, FEAT_KINDS, FIELDS, MASTERIES, MAX_ACTIONS, OPTION_CLASS, RARITIES, SCHOOLS, SPELL_PICKS, WEAPON_KINDS, WEAPON_PROPERTIES, type EntryType, type FormValues } from '../../library/fields.ts';
import { DAMAGE_TYPES, TRAIT_IDS } from '../../library/spells.ts';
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
	const ids = [b.speciesId, b.lineageId, b.backgroundId, ...b.classes.map((c) => c.subclassId), ...b.feats.map((f) => f.featId), ...b.spells.map((s) => s.spellId)];
	return new Set(ids.filter((id): id is string => !!id));
}

/** Library entries an equipment list refers to. */
export const entryIdsInItems = (items: Item[] | null) => new Set((items ?? []).flatMap((i) => [i.entryId, i.actsAs]).filter((id): id is string => !!id));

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

/** Looks up an approved entry, for the parent, subclass, feat and class option fields. */
export type FindEntry = (id: string) => Pick<Entry, 'type' | 'classes' | 'featKind' | 'group'> | undefined;
/** The id of an approved spell, by name. */
export type FindSpell = (name: string) => string | undefined;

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
	/** Dice such as '2d6', or a number for a weapon that always deals the same, like a Blowgun. */
	dice(name: string, label: string): string | undefined {
		const v = this.text(name, label)?.toLowerCase();
		if (v !== undefined && !/^([1-9]|1\d|20)(d(4|6|8|10|12|20))?$/.test(v)) {
			this.problems.push(`${label}: write dice such as 1d8 or 2d6, without a bonus.`);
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
		r.problems.push('Rules link: use a full wikidot.com address, such as http://dnd2024.wikidot.com/feat:crusher.');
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

/** What an item does on a turn, from the rows of its form. Empty rows are left out. */
function itemActionsFrom(r: Reader): ActionTag[] {
	const out: ActionTag[] = [];
	for (let i = 0; i < MAX_ACTIONS; i++) {
		const at = `action.${i}`;
		const label = `Action ${i + 1}`;
		const name = r.text(`${at}.name`, `${label}, name`, 60);
		const text = r.text(`${at}.text`, `${label}, text`, 200);
		const kind = r.text(`${at}.kind`, label) as ActionKind | undefined;
		if (kind && Object.hasOwn(ACTION_KINDS, kind)) out.push({ kind, ...(name && { name }), ...(text && { text }) });
		else if (kind || name || text) r.problems.push(`${label}: pick an action, a bonus action or a reaction.`);
	}
	if (r.has(`action.${MAX_ACTIONS}.kind`)) r.problems.push(`An item can have at most ${MAX_ACTIONS} actions.`);
	return out;
}

/** The same rows on an item from the free rules, where little else can change. */
export function parseItemActions(form: FormValues): { ok: true; value: ActionTag[] } | { ok: false; problems: string[] } {
	const r = new Reader(form);
	const value = itemActionsFrom(r);
	return r.problems.length ? { ok: false, problems: r.problems } : { ok: true, value };
}

const DEX_CAPS = { light: null, medium: 2, heavy: 0 };

/** What an item is as a weapon, armor or shield. Nothing at all is fine, but half a weapon isn't. */
function gearFrom(r: Reader): Pick<EntryData, 'weapon' | 'armor' | 'shield'> {
	const kind = r.oneOf('weaponKind', 'Weapon', Object.keys(WEAPON_KINDS)) as Weapon['kind'] | undefined;
	const mastery = r.oneOf('mastery', 'Weapon mastery', MASTERIES);
	const properties = r.subset('weaponProperties', 'Weapon properties', WEAPON_PROPERTIES) ?? [];
	const ranged = r.has('weaponRanged');
	const dice = r.dice('weaponDamage', 'Damage');
	const type = r.oneOf('weaponDamageType', 'Damage type', DAMAGE_TYPES.map((t) => t.toLowerCase()));
	const twoHands = r.dice('weaponTwoHands', 'Damage with two hands');
	const near = r.int('weaponRange', 'Range', 5, 1000);
	const far = r.int('weaponLongRange', 'Long range', 5, 1000);
	const worn = r.oneOf('armorKind', 'Armor', Object.keys(ARMOR_KINDS)) as ArmorKind | undefined;
	const base = r.int('armorBase', 'Armor class it gives', 1, 30);
	const strength = r.int('armorStrength', 'Strength it needs', 1, 30);

	if (r.has('weaponKind') && r.has('armorKind')) r.problems.push('Pick either a weapon or armor, not both.');
	if (r.has('weaponKind') && !r.has('mastery')) r.problems.push('Weapon: pick its mastery.');
	if (!r.has('weaponKind') && (ranged || properties.length || ['mastery', 'weaponDamage', 'weaponDamageType', 'weaponTwoHands', 'weaponRange', 'weaponLongRange'].some((f) => r.has(f)))) r.problems.push('Weapon: say whether it is simple or martial, or clear everything else about it.');
	if (r.has('weaponDamage') && !r.has('weaponDamageType')) r.problems.push('Damage: pick its type.');
	if (!r.has('weaponDamage') && (r.has('weaponDamageType') || r.has('weaponTwoHands'))) r.problems.push('Damage: write its dice, or clear its type and the damage with two hands.');
	if (r.has('weaponRange') !== r.has('weaponLongRange')) r.problems.push('Range: enter both the normal and the long range, or neither.');
	if (near && far && far < near) r.problems.push('Range: the long range has to be at least the normal range.');
	if (!r.has('armorKind') && (r.has('armorBase') || r.has('armorStrength'))) r.problems.push('Armor: pick light, medium, heavy or shield, or clear its numbers.');
	if (worn === 'shield' && (r.has('armorBase') || r.has('armorStrength'))) r.problems.push('A shield always gives 2, so leave its numbers empty. A bonus is set on the character who carries it.');
	if (worn && worn !== 'shield' && !r.has('armorBase')) r.problems.push('Armor: enter its armor class.');

	if (kind && mastery)
		return {
			weapon: {
				kind,
				ranged,
				properties: WEAPON_PROPERTIES.filter((p) => properties.includes(p)),
				mastery,
				...(dice && type ? { damage: { dice, type, ...(twoHands ? { twoHands } : {}) } } : {}),
				...(near && far ? { range: [near, far] } : {})
			}
		};
	if (worn === 'shield') return { shield: true };
	if (worn && base) return { armor: { base, dexCap: DEX_CAPS[worn], ...(strength ? { strength } : {}) } satisfies Armor };
	return {};
}

export function parseEntry(type: EntryType, form: FormValues, find: FindEntry, findSpell: FindSpell): ParseResult {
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
			const traits = r.subset('traits', "What it's good for", TRAIT_IDS);
			const types = r.subset('damageTypes', 'Damage types', DAMAGE_TYPES);
			if (types && !traits?.includes('damage')) r.problems.push('Damage types: tick Damage too, or untick the types.');
			if (traits) data.traits = TRAIT_IDS.filter((t) => traits.includes(t));
			if (types) data.damageTypes = DAMAGE_TYPES.filter((t) => types.includes(t));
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
		if (g === 'parentSpecies' || g === 'parentSubclass') {
			const want = g === 'parentSpecies' ? 'species' : 'subclass';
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
		if (g === 'background') {
			data.abilityOptions = r.subset('abilityOptions', 'Ability scores', ABILITIES) as Ability[] | undefined;
			if (data.abilityOptions && data.abilityOptions.length !== 3) r.problems.push('Ability scores: tick exactly three, or none if the bonuses can go anywhere.');
			const [id, spellList] = (r.text('originFeat', 'Origin feat') ?? '').split(':');
			const listOk = id === MAGIC_INITIATE ? MAGIC_INITIATE_LISTS.includes(spellList) : spellList === undefined;
			if (id && (find(id)?.featKind !== 'origin' || !listOk)) r.problems.push('Origin feat: pick one from the list.');
			if (id) data.originFeat = { id, ...(spellList ? { spellList } : {}) };
		}
		if (g === 'originFeats') data.originFeats = r.int('originFeats', 'Origin feats', 0, 3) || undefined;
		if (g === 'featKind') {
			data.featKind = r.oneOf('featKind', 'Kind of feat', Object.keys(FEAT_KINDS)) as Entry['featKind'];
			if (r.has('repeatable')) data.repeatable = true;
		}
		if (g === 'feat-choices') {
			const raises = r.subset('raises', 'Scores the player can raise', ABILITIES) as Ability[] | undefined;
			if (raises) data.raises = raises;
			if (r.has('saveFromRaise')) data.saveFromRaise = true;
			const expertise = r.int('expertisePicks', 'Skills to get expertise in', 0, 6);
			if (expertise) data.expertiseChoice = { count: expertise };
			const skills = r.subset('skillOrExpertise', 'Proficiency or expertise', Object.keys(SKILLS));
			if (skills) data.skillOrExpertise = skills;
			const picks = r.oneOf('spellPicks', 'Spells the player picks', SPELL_PICKS);
			const level = r.int('spellPickLevel', 'Level of the spells', 1, 9);
			const schools = r.subset('spellPickSchools', 'Schools of the spells', SCHOOLS);
			const ritual = r.has('spellPickRitual');
			if (picks && !r.has('spellPickLevel')) r.problems.push('Spells the player picks: pick their level.');
			if (!r.has('spellPicks') && (level || schools || ritual)) r.problems.push('Spells the player picks: say how many, or clear their level, schools and ritual.');
			if (picks && level) data.spellChoice = { count: picks === 'proficiency' ? picks : Number(picks), level, ...(schools ? { schools } : {}), ...(ritual ? { ritual } : {}) };
			if (r.has('weaponMastery')) data.weaponMastery = true;
			const asks = r.text('asks', 'Something else the player fills in', 60);
			if (asks) data.asks = asks;
		}
		if (g === 'option') {
			const group = r.oneOf('group', 'Kind of option', Object.keys(OPTION_CLASS)) as Entry['group'];
			if (group) {
				data.group = group;
				data.classes = [OPTION_CLASS[group]];
			} else if (!r.has('group')) r.problems.push('Pick the kind of option.');
			const level = r.int('level', 'Class level needed', 1, 20);
			if (level) data.level = level;
			if (r.has('repeatable')) data.repeatable = true;
			const needs = r.text('needs', 'Another option needed');
			if (needs) {
				// The rules checker looks for it among the options of the same kind.
				if (!group || find(needs)?.group !== group) r.problems.push('Another option needed: pick one of the same kind.');
				data.needs = needs;
			}
			const reminder = r.text('reminder', 'Something the DM checks', 200);
			if (reminder) data.reminder = reminder;
		}
		if (g === 'skillChoice') {
			const count = r.int('skillPicks', 'Skills the player picks', 0, 6);
			const from = r.subset('skillFrom', 'Skills to pick from', Object.keys(SKILLS));
			if (count) data.skillChoice = { count, ...(from ? { from } : {}), ...(r.has('skillOrTool') ? { orTool: true } : {}) };
		}
		if (g === 'spells') {
			const spells: GrantedSpell[] = [];
			for (const line of (form.grantedSpells?.[0] ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 40)) {
				const m = /^(\d+)\s*:?\s+(.+)$/.exec(line.replace(':', ': '));
				const level = Number(m?.[1]);
				if (!m || level < 1 || level > 20) {
					r.problems.push('Always prepared spells: start each line with a level from 1 to 20, such as "3: Guidance, Guiding Bolt".');
					continue;
				}
				for (const name of m[2].split(',').map((x) => x.trim()).filter(Boolean)) {
					const spellId = findSpell(name);
					if (spellId) spells.push({ level, spellId });
					else r.problems.push(`Always prepared spells: "${name.slice(0, 60)}" is not a spell in the library. Add it first.`);
				}
			}
			if (spells.length) data.spells = spells;
		}
		if (g === 'abilities') effects.abilities = r.group('ability', 'Ability increase', ABILITIES, 0, 4);
		if (g === 'caster' && r.has('caster')) {
			effects.caster = 'third';
			effects.castAbility = r.oneOf('castAbility', 'Spellcasting ability', ABILITIES) as Ability | undefined;
			if (!r.has('castAbility')) r.problems.push('Pick the spellcasting ability.');
		}
		if (g === 'caster') {
			if (r.has('savant')) effects.savant = true;
			effects.unarmoredAbility = r.oneOf('unarmoredAbility', 'Armor class without armor', ABILITIES) as Ability | undefined;
		}
		if (g === 'effects') {
			effects.ac = r.int('ac', 'Armor class', -10, 10) || undefined;
			effects.acInArmor = r.int('acInArmor', 'Armor class while wearing armor', -10, 10) || undefined;
			effects.mediumDexCap = r.int('mediumDexCap', 'Dexterity in medium armor', 3, 10);
			effects.training = r.subset('training', 'Armor training', Object.keys(ARMOR_KINDS)) as ArmorKind[] | undefined;
			if (r.has('martial')) effects.martial = true;
			effects.initiative = r.int('initiative', 'Initiative', -10, 10) || undefined;
			if (r.has('initiativeProficiency')) effects.initiativeProficiency = true;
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
		if (g === 'gear') Object.assign(data, gearFrom(r));
		if (g === 'action') {
			const kind = r.oneOf('actionKind', 'On a turn', Object.keys(ACTION_KINDS)) as ActionKind | undefined;
			if (kind) data.actions = [{ kind }];
		}
		if (g === 'itemActions') {
			const actions = itemActionsFrom(r);
			if (actions.length) data.actions = actions;
		}
		if (g === 'magic') {
			data.rarity = r.oneOf('rarity', 'Rarity', RARITIES);
			data.attunement = r.has('attunement');
		}
	}
	for (const k of Object.keys(effects) as (keyof Effects)[]) if (effects[k] === undefined) delete effects[k];
	for (const k of ['abilityOptions', 'originFeats', 'featKind'] as const) if (data[k] === undefined) delete data[k];
	if (Object.keys(effects).length) data.effects = effects;
	if (data.raises && effects.abilities) r.problems.push('Pick either a fixed increase or the scores to choose from.');

	if (r.problems.length) return { ok: false, problems: [...new Set(r.problems)] };
	return { ok: true, value: { name: name!, source: source!, summary, wikidotUrl: link, data } };
}

/** The reverse of parseEntry: fills the form from a stored entry. */
export function toValues(row: { name: string; source: string; summary: string | null; wikidotUrl: string | null; data: EntryData }, nameOf: (id: string) => string): FormValues {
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
	for (const k of ['level', 'parent', 'school', 'castingTime', 'range', 'components', 'duration', 'concentration', 'ritual', 'traits', 'damageTypes', 'speed', 'abilityOptions', 'originFeats', 'featKind', 'repeatable', 'raises', 'saveFromRaise', 'skillOrExpertise', 'weaponMastery', 'asks', 'group', 'needs', 'reminder', 'category', 'cost', 'weight', 'rarity', 'attunement'] as const) put(k, d[k]);
	put('weaponKind', d.weapon?.kind);
	put('weaponRanged', d.weapon?.ranged);
	put('weaponProperties', d.weapon?.properties);
	put('mastery', d.weapon?.mastery);
	put('weaponDamage', d.weapon?.damage?.dice);
	put('weaponDamageType', d.weapon?.damage?.type);
	put('weaponTwoHands', d.weapon?.damage?.twoHands);
	put('weaponRange', d.weapon?.range?.[0]);
	put('weaponLongRange', d.weapon?.range?.[1]);
	put('actionKind', d.actions?.[0]?.kind);
	for (const [i, a] of (d.ownActions ?? d.actions ?? []).entries()) for (const k of ['kind', 'name', 'text'] as const) put(`action.${i}.${k}`, a[k]);
	put('armorKind', d.shield ? 'shield' : d.armor && armorKind(d.armor));
	put('armorBase', d.armor?.base);
	put('armorStrength', d.armor?.strength);
	put('classes', classes.filter((c) => !c.includes(':')));
	put('subclassLists', classes.filter((c) => c.includes(':')));
	put('class', classes[0]);
	put('prereqMode', d.prereq?.anyAbility ? 'any' : 'all');
	each('prereq', d.prereq?.anyAbility ?? d.prereq?.abilities);
	for (const k of ['minLevel', 'spellcasting', 'proficiency'] as const) put(k, d.prereq?.[k]);
	put('originFeat', d.originFeat && [d.originFeat.id, d.originFeat.spellList].filter(Boolean).join(':'));
	put('expertisePicks', d.expertiseChoice?.count);
	put('spellPicks', d.spellChoice?.count);
	put('spellPickLevel', d.spellChoice?.level);
	put('spellPickSchools', d.spellChoice?.schools);
	put('spellPickRitual', d.spellChoice?.ritual);
	put('skillPicks', d.skillChoice?.count);
	put('skillFrom', d.skillChoice?.from);
	put('skillOrTool', d.skillChoice?.orTool);
	const byLevel = new Map<number, string[]>();
	for (const s of d.spells ?? []) byLevel.set(s.level, [...(byLevel.get(s.level) ?? []), nameOf(s.spellId)]);
	put('grantedSpells', byLevel.size ? [...byLevel].map(([level, names]) => `${level}: ${names.join(', ')}`).join('\n') : undefined);
	each('ability', e.abilities);
	put('caster', e.caster === 'third');
	for (const k of ['castAbility', 'savant', 'unarmoredAbility', 'ac', 'acInArmor', 'mediumDexCap', 'training', 'martial', 'initiative', 'initiativeProficiency', 'hpPerLevel'] as const) put(k, e[k]);
	put('speedBonus', e.speed);
	each('save', e.saves);
	each('skill', e.skills);
	each('passive', e.passive);
	put('saveProf', e.saveProficiencies);
	put('skillProf', e.skillProficiencies);
	return out;
}
