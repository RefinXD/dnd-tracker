// A build out of what a page sent, which can be anything: every property is read by a rule of its own, and what has none
// is dropped. Whether the choices are legal is up to the checker. What it wouldn't notice is refused here.
// Kept free of the server and the database. Tested in ./builder.test.ts.
import { ABILITIES, CLASSES, MAGIC_INITIATE, PICK_GROUPS, SKILLS, bonusSplits, givers } from '../rules/index.ts';
import type { Build, ClassLevel, Entry, FeatPick, OptionPick, Scores, SpellPick } from '../rules/types.ts';
import { featId, splitId, type Content } from './options.ts';

const PROBLEM = "This character couldn't be read. Reload the page.";
const MOST_TEXT = 100;
const MOST = 60; // of anything but classes and spells

/** These always come from the stored build, never from the page. `acOverride` is an armor class the DM once confirmed by hand. */
const KEPT = ['name', 'allowed', 'bonuses', 'armor', 'shield', 'acOverride'] as const;
type Sent = Omit<Build, (typeof KEPT)[number]>;

class Unreadable extends Error {}
function refuse(): never {
	throw new Unreadable(PROBLEM);
}

type Read<T> = (x: unknown) => T;
/** A rule for every property there is: a new one doesn't compile until it has a rule too. */
type Rules<T> = { [K in keyof Required<T>]: Read<NonNullable<T[K]>> };

/**
 * Reads what the page sent. `keep` is the stored build: the kept properties come from it. What it already has is fine even
 * when the library lost it, and so is what the player's stored `draft` has.
 */
export function readBuild(input: unknown, keep: Build, content: Content, draft: Build = keep): { ok: true; build: Build } | { ok: false; problem: string } {
	try {
		return { ok: true, build: read(input, keep, content, draft) };
	} catch (e) {
		if (e instanceof Unreadable) return { ok: false, problem: e.message };
		throw e;
	}
}

function read(input: unknown, keep: Build, { lookup }: Content, draft: Build): Build {
	const stored = [keep, draft];
	const from = <T>(list: (b: Build) => T[]) => stored.flatMap(list);
	const id = (type: Entry['type'], ...had: (string | undefined)[]): Read<string> => (x) => (typeof x === 'string' && (had.includes(x) || lookup(x)?.type === type) ? x : refuse());
	const known = (table: object, ...had: (string | undefined)[]): Read<string> => (x) => (typeof x === 'string' && (Object.hasOwn(table, x) || had.includes(x)) ? x : refuse());
	const classId = known(CLASSES, ...from((b) => [...b.classes, ...b.feats, ...b.options, ...b.spells].map((x) => x.classId)));
	const skill = known(SKILLS, ...from((b) => [...b.skills, ...b.expertise, ...b.feats.map((f) => f.skill)]));

	const classLevel: Rules<ClassLevel> = {
		classId,
		level: whole(1, 20),
		subclassId: id('subclass', ...from((b) => b.classes.map((c) => c.subclassId))),
		hpRolls: list(20, (roll) => (roll === null ? null : whole(1, 20)(roll)))
	};
	const feat: Rules<FeatPick> = {
		featId: id('feat', ...from((b) => b.feats.map((f) => f.featId))),
		from: oneOf('background', 'species', 'level', 'fighting-style'),
		classId,
		classLevel: whole(1, 20),
		asi: object(scores(0, 2)),
		spellList: known(CLASSES, ...from((b) => b.feats.map((f) => f.spellList))),
		skill,
		mastery: text,
		detail: text
	};
	const option: Rules<OptionPick> = { classId, group: known(PICK_GROUPS, ...from((b) => b.options.map((o) => o.group))), name: text };
	const spell: Rules<SpellPick> = { spellId: id('spell', ...from((b) => b.spells.map((p) => p.spellId))), classId, grantedBy: text, prepared: tick };
	const rules: Rules<Sent> = {
		version: (x) => (x === 2 ? x : refuse()),
		speciesId: id('species', ...from((b) => [b.speciesId])),
		lineageId: id('lineage', ...from((b) => [b.lineageId])),
		backgroundId: id('background', ...from((b) => [b.backgroundId])),
		abilityMethod: oneOf('point-buy', 'standard-array', 'rolled', ...(keep.abilityMethod === 'manual' ? (['manual'] as const) : [])),
		baseScores: object(scores(1, 30), ABILITIES),
		backgroundBonuses: object(scores(0, 2)),
		bonusesIncluded: (x) => (tick(x) && !keep.bonusesIncluded ? refuse() : tick(x)),
		classes: list(12, object(classLevel, ['classId', 'level'])),
		hpMethod: oneOf('average', 'rolled'),
		feats: list(MOST, object(feat, ['featId', 'from'])),
		skills: list(MOST, skill),
		expertise: list(MOST, skill),
		options: list(MOST, object(option, ['classId', 'group', 'name'])),
		spells: list(400, object(spell, ['spellId']))
	};

	// The kept properties go over what was sent, so the parts keep the order the page has them in.
	const kept = Object.fromEntries(Object.entries(keep).filter(([key]) => (KEPT as readonly string[]).includes(key)));
	const all = { ...rules, ...Object.fromEntries(Object.entries(kept).map(([key, value]) => [key, () => value])) } as Rules<Build>;
	const b = object(all, ['version', 'speciesId', 'backgroundId', 'abilityMethod', 'baseScores', 'backgroundBonuses', 'classes', 'hpMethod', 'feats', 'skills', 'expertise', 'options', 'spells'])({ ...record(input), ...kept });

	if (new Set(b.classes.map((c) => c.classId)).size < b.classes.length) refuse();
	if (b.classes.some((c) => c.hpRolls?.some((roll) => (roll ?? 0) > (CLASSES[c.classId]?.hitDie ?? 20)))) refuse();
	// Bonuses that are in the scores already must not count twice: they stay there, with their background, or the split says where they went.
	if (b.bonusesIncluded && (b.backgroundId !== keep.backgroundId || ABILITIES.some((a) => b.backgroundBonuses[a]))) refuse();
	if (keep.bonusesIncluded && !b.bonusesIncluded && !bonusSplits().some((s) => splitId(s) === splitId(b.backgroundBonuses))) refuse();
	// The checker doesn't know what other features give, so a spell from one can't be new.
	const chosen = (p: SpellPick) => b.feats.some((f) => (f.featId === MAGIC_INITIATE ? !!f.spellList && featId(f) === p.grantedBy : f.featId === p.grantedBy && lookup(f.featId)?.spellChoice));
	const has = (x: Build, p: SpellPick) => x.spells.some((k) => k.spellId === p.spellId && k.classId === p.classId && k.grantedBy === p.grantedBy);
	if (b.spells.some((p) => !stored.some((x) => has(x, p)) && (p.classId === undefined ? !chosen(p) : p.grantedBy !== undefined))) refuse();
	// And one it had goes with what gave it, unless that was missing before.
	const [gives, gave] = [givers(b, lookup), givers(keep, lookup)];
	if (b.spells.some((p) => p.grantedBy !== undefined && !gives.has(p.grantedBy) && (gave.has(p.grantedBy) || !has(keep, p)))) refuse();
	// Only a wizard prepares a part of their class spells. For another class it would be a change that nobody sees.
	return { ...b, spells: b.spells.map((p) => (p.classId !== undefined && p.classId !== 'wizard' && !p.prepared ? { ...p, prepared: true } : p)) };
}

const record = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : refuse());
const tick: Read<boolean> = (x) => (typeof x === 'boolean' ? x : refuse());
const text: Read<string> = (x) => (typeof x === 'string' && x.length <= MOST_TEXT ? x : refuse());
const whole = (min: number, max: number): Read<number> => (x) => (Number.isInteger(x) && (x as number) >= min && (x as number) <= max ? (x as number) : refuse());
const oneOf = <T extends string>(...words: T[]): Read<T> => (x) => words.find((w) => w === x) ?? refuse();
const list = <T>(most: number, item: Read<T>): Read<T[]> => (x) => (Array.isArray(x) && x.length <= most ? x.map(item) : refuse());
const scores = (min: number, max: number) => Object.fromEntries(ABILITIES.map((a) => [a, whole(min, max)])) as Rules<Scores>;

/** Reads the properties that have a rule, in the order they came in. */
function object<T extends object>(rules: Rules<T>, needed: (keyof T)[] = []): Read<T> {
	return (x) => {
		const out: Partial<T> = {};
		for (const [key, value] of Object.entries(record(x))) if (Object.hasOwn(rules, key) && value !== undefined) out[key as keyof T] = rules[key as keyof T](value) as T[keyof T];
		return needed.every((key) => out[key] !== undefined) ? (out as T) : refuse();
	};
}
