// One change to a build, and what goes with it. A pick that only breaks a rule stays, for the checker to report. One whose
// place is gone, such as the feat of a level the character no longer has, is taken out, with a line to tell the player.
// Which fields there are and what they offer comes from ./choices.ts. Kept free of the server and the database.
// Tested in ./builder.test.ts.
import { ABILITIES, CLASSES, PICK_GROUPS, SUBCLASS_LEVEL, bonusSplits, casterOf, checkBuild, expertisePicks, givers, optionCount, totalLevel } from '../rules/index.ts';
import type { Ability, Build, ClassLevel, FeatPick, Lookup, Scores, SpellPick } from '../rules/types.ts';
import { skillName } from '../library/fields.ts';
import { featChoice } from './changes.ts';
import { describe, type Field } from './choices.ts';
import { featName, initiate, minus, readSplit, type Content, type Option } from './options.ts';

/** Reads as "Removed: <what>, because <why>." */
export interface Removed {
	what: string;
	why: string;
}
export interface Edited {
	build: Build;
	removed: Removed[];
}

const className = (id = '') => CLASSES[id]?.name ?? id;

/**
 * Sets one field from `choicesFor` to `values`: the picks of a list, or one value, with none for "not decided yet". A name
 * or a value the build doesn't offer changes nothing. `base` is the build the player started from. With it, a split of
 * bonuses that were already in the scores can be corrected: the final scores stay the ones the player knows. With another
 * background the starting scores stay instead.
 */
export function setField(b: Build, name: string, values: string[], content: Content, base: Build = b): Edited {
	const { sections, places } = describe(b, content, base);
	const field = sections.flatMap((s) => s.fields).find((f) => f.name === name);
	if (!field || !answers(field, values)) return { build: b, removed: [] };
	const [kind, ...path] = name.split('.');
	const removed: Removed[] = [];
	const feats = (place: string) => b.feats.filter((_, n) => places.get(`feats.${n}`)?.field === place);
	const loose = b.spells.filter((_, n) => places.get(`spells.${n}`)?.field === 'granted');
	const next = SETTERS[kind]({ b, base, field, values, value: values[0] ?? '', content, removed, feats, loose }, ...path);
	return next === b ? { build: b, removed } : settle(b, next, content.lookup, removed);
}

/** One more level in a class, or its first. A character stops at level 20. */
export function addLevel(b: Build, classId: string): Build {
	if (!Object.hasOwn(CLASSES, classId) || totalLevel(b) >= 20) return b;
	const has = b.classes.some((c) => c.classId === classId);
	return has ? changeClass(b, classId, (c) => ({ ...c, level: c.level + 1 })) : { ...b, classes: [...b.classes, { classId, level: 1 }] };
}

export function removeClass(b: Build, classId: string, { lookup }: Content): Edited {
	const classes = b.classes.filter((c) => c.classId !== classId);
	if (classes.length === b.classes.length) return { build: b, removed: [] };
	// The class that is now first has a level that gives the whole die.
	if (classes.length && classes[0] !== b.classes[0] && classes[0].hpRolls?.[0]) classes[0] = { ...classes[0], hpRolls: [null, ...classes[0].hpRolls.slice(1)] };
	return settle(b, { ...b, classes }, lookup);
}

/** Whether these values differ from what the field has, and could be an answer. The setters check lists and the range of numbers. */
function answers(f: Field, values: string[]): boolean {
	if (f.kind === 'checks') return values.length !== f.picked.length || values.some((v, n) => v !== f.picked[n]);
	const value = values[0] ?? '';
	if (value === String(f.value ?? '')) return false;
	if (f.kind === 'select') return value ? f.options.some((o) => o.id === value) : f.none !== undefined;
	return f.kind === 'text' || /^\d{0,2}$/.test(value);
}

// ---- Setting a field, by the first part of its name

interface Change {
	b: Build;
	base: Build;
	field: Field;
	values: string[];
	value: string;
	content: Content;
	removed: Removed[];
	feats: (place: string) => FeatPick[]; // the feats in one place. More than one only in a broken build
	loose: SpellPick[]; // the spells under 'granted'
}

const SETTERS: Record<string, (change: Change, ...path: string[]) => Build> = {
	level({ b, field, value }, classId) {
		const level = within(field, value);
		return level ? changeClass(b, classId, (c) => ({ ...c, level, ...(c.hpRolls && { hpRolls: c.hpRolls.slice(0, level) }) })) : b;
	},
	subclass: ({ b, value }, classId) => changeClass(b, classId, (c) => put(c, 'subclassId', value)),
	hpMethod: ({ b, value }) => ({ ...b, hpMethod: value as Build['hpMethod'] }),
	hp({ b, field, value }, classId, at) {
		const roll = within(field, value);
		if (value && !roll) return b;
		return changeClass(b, classId, (c) => {
			const rolls: (number | null)[] = Array.from({ length: Math.max(c.hpRolls?.length ?? 0, Number(at)) }, (_, i) => c.hpRolls?.[i] ?? null);
			rolls[Number(at) - 1] = roll ?? null;
			while (rolls.length && rolls.at(-1) === null) rolls.pop();
			return put(c, 'hpRolls', rolls.length ? rolls : undefined);
		});
	},
	feat(change, ...path) {
		const inner = Object.hasOwn(INSIDE, path.at(-1)!) ? path.pop() : undefined;
		const place = ['feat', ...path].join('.');
		return inner ? INSIDE[inner](change, change.feats(place)[0]) : setFeat(change, change.feats(place), path);
	},
	mi(change, list, part) {
		const source = { grantedBy: initiate(list) };
		if (part === 'cantrips') return setSpells(change, source);
		const { b, value, content, removed } = change;
		const [shown, ...extra] = b.spells.filter((p) => p.grantedBy === source.grantedBy && content.lookup(p.spellId)?.level);
		const pick = value ? [{ spellId: value, ...source, prepared: true }] : [];
		for (const p of extra) removed.push({ what: spellName(p, content.lookup), why: 'there is room for one level 1 spell' });
		return { ...b, spells: replace(b.spells, shown, pick, extra) };
	},
	cantrips: (change, classId) => setSpells(change, { classId }),
	prepared(change, classId) {
		const { b, values, field } = change;
		if (classId !== 'wizard') return setSpells(change, { classId });
		const inBook = new Set('options' in field ? field.options.map((o) => o.id) : []);
		return { ...b, spells: b.spells.map((p) => (p.classId === classId && inBook.has(p.spellId) && !!p.prepared !== values.includes(p.spellId) ? { ...p, prepared: !p.prepared } : p)) };
	},
	book(change, classId) {
		const next = setSpells(change, { classId }, false);
		for (const p of change.b.spells) if (p.classId === classId && p.prepared && !next.spells.includes(p)) change.removed.push({ what: `${spellName(p, change.content.lookup)} as a prepared spell`, why: 'it is no longer in the spellbook' });
		return next;
	},
	granted: ({ b, values, loose }) => ({ ...b, spells: b.spells.filter((p) => !loose.includes(p) || values.includes(p.spellId)) }),
	skills: (change) => ({ ...change.b, skills: chosen(change, change.b.skills, (s) => s, (s) => s) }),
	expertise: (change) => ({ ...change.b, expertise: chosen(change, change.b.expertise, (s) => s, (s) => s) }),
	options(change, classId, group) {
		const { b } = change;
		const own = b.options.filter((o) => o.classId === classId && o.group === group);
		return { ...b, options: merge(b.options, own, chosen(change, own, (o) => o.name, (name) => ({ classId, group, name }))) };
	},
	species: ({ b, value }) => ({ ...b, speciesId: value }),
	lineage: ({ b, value }) => put(b, 'lineageId', value),
	background: ({ b, value }) => (b.bonusesIncluded ? b : { ...b, backgroundId: value }), // the split comes first
	method: ({ b, value }) => ({ ...b, abilityMethod: value as Build['abilityMethod'] }),
	split({ b, base, value, content: { lookup }, removed }) {
		const split = readSplit(value);
		// The scores the player knows, unless they have typed new starting scores since they said where the bonuses went.
		const same = !!base.bonusesIncluded && b.backgroundId === base.backgroundId;
		const known = same && bonusSplits(lookup(base.backgroundId)?.abilityOptions).some((s) => sameScores(b.baseScores, minus(base.baseScores, s)));
		const final = b.bonusesIncluded ? b.baseScores : base.baseScores;
		if (!value && (b.bonusesIncluded || same)) {
			if (!b.bonusesIncluded && !known) removed.push({ what: 'The starting scores you entered', why: `the scores include the bonuses from ${lookup(b.backgroundId)?.name ?? 'the background'} again` });
			return { ...b, baseScores: final, backgroundBonuses: {}, bonusesIncluded: true };
		}
		if (!b.bonusesIncluded && !known) return { ...b, backgroundBonuses: split };
		return { ...put(b, 'bonusesIncluded', undefined), baseScores: minus(final, split), backgroundBonuses: split };
	},
	base({ b, value }, ability) {
		// Any score a character can have, not only what the method allows: the checker says what is wrong with it.
		const score = Number(value);
		return score >= 1 && score <= 30 ? { ...b, baseScores: { ...b.baseScores, [ability as Ability]: score } } : b;
	}
};

/** The choices inside a feat, by the last part of the field's name. */
const INSIDE: Record<string, (change: Change, f: FeatPick) => Build> = {
	raise: ({ b, value }, f) => ({ ...b, feats: replace(b.feats, f, [put(f, 'asi', value ? readSplit(value) : undefined)]) }),
	skill: ({ b, value }, f) => ({ ...b, feats: replace(b.feats, f, [put(f, 'skill', value)]) }),
	mastery: ({ b, value }, f) => ({ ...b, feats: replace(b.feats, f, [put(f, 'mastery', value)]) }),
	detail: ({ b, field, value }, f) => ({ ...b, feats: replace(b.feats, f, [put(f, 'detail', field.kind === 'text' ? value.slice(0, field.max) : value)]) }),
	spells: (change, f) => setSpells(change, { grantedBy: f.featId })
};

/** Another feat in a place, or none. The player replaced the old one, so what was in it goes without a message. */
function setFeat({ b, value, content: { lookup }, removed }: Change, [shown, ...extra]: FeatPick[], [where, at]: string[]): Build {
	const [id, spellList] = value.split(':');
	const from: Omit<FeatPick, 'featId'> =
		where === 'background' || where === 'species' ? { from: where } : at.startsWith('style') ? { from: 'fighting-style', classId: where } : { from: 'level', classId: where, classLevel: Number(at) };
	for (const f of extra) removed.push({ what: featChoice(f, lookup), why: 'there is room for one feat' });
	const next = { ...b, feats: replace(b.feats, shown, value ? [{ featId: id, ...from, ...(spellList && { spellList }) }] : [], extra) };
	const [had, has] = [givers(b, lookup), givers(next, lookup)];
	return { ...next, spells: b.spells.filter((p) => !p.grantedBy || has.has(p.grantedBy) || !had.has(p.grantedBy)) };
}

/** The spells of one list: a class's, or those from a feat. */
function setSpells(change: Change, source: Pick<SpellPick, 'classId' | 'grantedBy'>, prepared = true): Build {
	const { b, field } = change;
	const picked = 'picked' in field ? field.picked : [];
	const own = b.spells.filter((p) => p.classId === source.classId && p.grantedBy === source.grantedBy && picked.includes(p.spellId));
	return { ...b, spells: merge(b.spells, own, chosen(change, own, (p) => p.spellId, (spellId) => ({ ...source, spellId, prepared }))) };
}

/** The picks of a list that stay, in their old order, and then the new ones. Only one that can repeat counts how often it was given. */
function chosen<T>({ field, values }: Change, own: T[], idOf: (pick: T) => string, make: (id: string) => T): T[] {
	const options = new Map<string, Option>('options' in field ? field.options.map((o) => [o.id, o]) : []);
	const left = [...values];
	const kept = own.filter((pick) => {
		const id = idOf(pick);
		if (!options.get(id)?.repeatable) return values.includes(id);
		const at = left.indexOf(id);
		if (at >= 0) left.splice(at, 1);
		return at >= 0;
	});
	const has = new Set(kept.map(idOf));
	const fresh = left.filter((id, n) => options.has(id) && (options.get(id)!.repeatable || (!has.has(id) && left.indexOf(id) === n)));
	return [...kept, ...fresh.map(make)];
}

const sameScores = (x: Scores, y: Scores) => ABILITIES.every((a) => x[a] === y[a]);
/** Puts the new picks of one list back among all of them. */
const merge = <T>(all: T[], own: T[], next: T[]) => [...all.filter((x) => !own.includes(x) || next.includes(x)), ...next.filter((x) => !own.includes(x))];
/** Swaps one item for others, at the same spot or else at the end, and takes out the extra ones. */
const replace = <T>(all: T[], old: T | undefined, by: T[], extra: T[] = []) => (old === undefined ? [...all, ...by] : all.flatMap((x) => (x === old ? by : extra.includes(x) ? [] : [x])));
/** The first class with this id, changed. */
function changeClass(b: Build, classId: string, change: (c: ClassLevel) => ClassLevel): Build {
	const at = b.classes.findIndex((c) => c.classId === classId);
	return { ...b, classes: b.classes.map((c, n) => (n === at ? change(c) : c)) };
}
/** With one property set, or without it when there is no value. */
function put<T extends object, K extends keyof T>(x: T, key: K, value: T[K] | '' | undefined): T {
	const { [key]: _, ...rest } = x;
	return value ? { ...x, [key]: value } : (rest as T);
}
function within(f: Field, value: string): number | undefined {
	const n = Number(value);
	return value && f.kind === 'number' && n >= f.min && n <= f.max ? n : undefined;
}
const spellName = (p: SpellPick, lookup: Lookup) => lookup(p.spellId)?.name ?? p.spellId;

// ---- What loses its place

/** Takes out the picks whose place is gone since `before`. That can take the place of others, such as the spells from a feat. */
function settle(before: Build, after: Build, lookup: Lookup, removed: Removed[] = []): Edited {
	removed.push(...lostWithLevels(before, after, lookup));
	// What had no place to begin with stays: this change didn't cause it.
	const had = new Set(picksOf(before, lookup).filter((p) => p.why).map((p) => p.place));
	let build = after;
	for (;;) {
		const lost = picksOf(build, lookup).flatMap(({ why, ...p }) => (why && !had.has(p.place) ? [{ ...p, why }] : []));
		if (!lost.length) return { build, removed };
		removed.push(...lost.map(({ what, why }) => ({ what, why })));
		build = without(build, new Set(lost.map((p) => p.pick)));
	}
}

/** What goes with a class or its levels: the subclass when the class goes, and the roll of each level lost. */
function lostWithLevels(before: Build, after: Build, lookup: Lookup): Removed[] {
	return before.classes.flatMap((c, n) => {
		const name = className(c.classId);
		const now = after.classes.find((x) => x.classId === c.classId);
		const why = now ? `${name} is now level ${now.level}` : `the character is no longer a ${name}`;
		const rolls = (c.hpRolls ?? []).slice(0, c.level).flatMap((roll, i) => {
			const first = !i && now === after.classes[0];
			if (!roll || (!n && !i) || (i < (now?.level ?? 0) && !first)) return []; // the character's first level has no roll
			return [{ what: `Hit point roll ${roll} for ${name} ${i + 1}`, why: now && first ? "it is now the character's first level, which gives the whole hit die" : why }];
		});
		return [...(!now && c.subclassId ? [{ what: lookup(c.subclassId)?.name ?? c.subclassId, why }] : []), ...rolls];
	});
}

interface Placed {
	pick: unknown; // the pick itself, or a word for the ones that aren't objects
	place: string;
	what: string;
	why?: string | false; // why there is no such place, if there isn't
}

/** Every pick that something else in the build makes room for. */
function picksOf(b: Build, lookup: Lookup): Placed[] {
	const species = lookup(b.speciesId);
	const from = givers(b, lookup);
	const noRoom = new Set(checkBuild(b, lookup).flatMap((i) => (i.pick && (i.code === 'choice-level' || i.code === 'fighting-style') ? [i.pick] : [])));
	const noExpertise = b.expertise.length > 0 && !expertisePicks(b, lookup).slots.length;
	const classOf = (id?: string) => b.classes.find((c) => c.classId === id);
	const lacks = (id: string | undefined, what: string) => (classOf(id) ? `${className(id)} ${classOf(id)!.level} ${what}` : `the character is no longer a ${className(id)}`);
	const casts = (id: string) => casterOf(id, classOf(id)?.subclassId, lookup).kind !== 'none';
	const seats = new Map<string, number>();

	return [
		...b.classes.flatMap((c) => (c.subclassId ? [{ pick: `subclass.${c.classId}`, place: `subclass.${c.classId}`, what: lookup(c.subclassId)?.name ?? c.subclassId, why: c.level < SUBCLASS_LEVEL && `${className(c.classId)} gets a subclass at level ${SUBCLASS_LEVEL}` }] : [])),
		...(b.lineageId ? [{ pick: 'lineage', place: 'lineage', what: lookup(b.lineageId)?.name ?? b.lineageId, why: lookup(b.lineageId)?.parent !== b.speciesId && `${species?.name ?? b.speciesId} has no such lineage` }] : []),
		...b.feats.map((f, n) => {
			const seat = [f.from, f.classId, f.classLevel].join('.');
			const nth = seats.get(seat) ?? 0;
			seats.set(seat, nth + 1);
			const most = species?.originFeats ?? 0;
			const why = f.from === 'species' ? nth >= most && `${species?.name ?? b.speciesId} gives ${most ? `only ${most}` : 'no'} origin feat` : noRoom.has(`feats.${n}`) && lacks(f.classId, f.from === 'level' ? `has no level ${f.classLevel} feat` : nth ? 'has only one Fighting Style' : 'has no Fighting Style');
			return { pick: f, place: `${seat}#${nth}`, what: featChoice(f, lookup), why };
		}),
		...b.options.map((o) => {
			const [one, many] = PICK_GROUPS[o.group] ?? [o.group, o.group];
			return { pick: o, place: `${o.classId}.${o.group}`, what: `${o.name} (${one})`, why: !optionCount(b, o.classId, o.group) && lacks(o.classId, `has no ${many}`) };
		}),
		...b.expertise.map((s) => ({ pick: `expertise.${s}`, place: 'expertise', what: `Expertise in ${skillName(s)}`, why: noExpertise && 'nothing gives it any more' })),
		...b.spells.map((p) => ({
			pick: p,
			place: `spells.${p.classId ?? p.grantedBy}`,
			what: spellName(p, lookup),
			why: p.classId ? !(classOf(p.classId) && casts(p.classId)) && lacks(p.classId, "can't cast spells") : !from.has(p.grantedBy ?? '') && `it came with ${featName(p.grantedBy ?? '', lookup)}`
		}))
	];
}

function without(b: Build, lost: Set<unknown>): Build {
	const left = <T>(list: T[]) => list.filter((x) => !lost.has(x));
	return {
		...(lost.has('lineage') ? put(b, 'lineageId', undefined) : b),
		classes: b.classes.map((c) => (lost.has(`subclass.${c.classId}`) ? put(c, 'subclassId', undefined) : c)),
		feats: left(b.feats),
		options: left(b.options),
		expertise: b.expertise.filter((s) => !lost.has(`expertise.${s}`)),
		spells: left(b.spells)
	};
}
