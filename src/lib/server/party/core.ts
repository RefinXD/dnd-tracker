// Reviewing an imported character: does the sheet match the one it came from, what is still open, and what breaks the
// rules. Pure functions, tested in ./party.test.ts; the database side is in ./store.ts.
import { ABILITIES, ABILITY_NAMES, CLASSES, checkBuild, computeSheet, problems, toSettle, type Sheet } from '../../rules/index.ts';
import type { Allowed, Build, Issue, Lookup } from '../../rules/types.ts';
import type { Imported, TheirNumbers } from '../db/schema.ts';

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const sentence = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export interface NumberPair {
	label: string;
	theirs: string;
	ours: string;
	path: string;
}

/** The numbers that aren't the same on both sheets. Numbers the other sheet doesn't show are skipped. */
export function numberPairs(theirs: TheirNumbers, sheet: Sheet): NumberPair[] {
	const out: NumberPair[] = [];
	const ours = numbersOf(sheet);
	const say = (label: string, a: string | undefined, b: string | undefined, path: string) => {
		if (a !== undefined && a !== b) out.push({ label, theirs: a, ours: b ?? 'none', path });
	};
	const plain = (n?: number) => n?.toString();
	const sign = (n?: number) => (n === undefined ? undefined : signed(n));

	for (const a of ABILITIES) say(ABILITY_NAMES[a], plain(theirs.scores?.[a]), plain(ours.scores![a]), `scores.${a}`);
	say('Hit points', plain(theirs.hp), plain(ours.hp), 'hp');
	say('Armor class', plain(theirs.ac), plain(ours.ac), 'ac');
	say('Initiative', sign(theirs.initiative), sign(ours.initiative), 'initiative');
	say('Speed', plain(theirs.speed), plain(ours.speed), 'speed');
	say('Proficiency bonus', sign(theirs.proficiency), sign(ours.proficiency), 'proficiency');
	for (const a of ABILITIES) say(`${ABILITY_NAMES[a]} saving throw`, sign(theirs.saves?.[a]), sign(ours.saves![a]), `saves.${a}`);
	for (const [s, n] of Object.entries(theirs.skills ?? {})) say(sentence(s), sign(n), sign(ours.skills![s]), `skills.${s}`);
	for (const p of ['perception', 'insight', 'investigation'] as const) say(`Passive ${sentence(p)}`, plain(theirs.passive?.[p]), plain(ours.passive![p]), `passive.${p}`);
	for (const [id, n] of Object.entries(theirs.saveDc ?? {})) say(`${CLASSES[id]?.name ?? id} spell save DC`, plain(n), plain(ours.saveDc![id]), `saveDc.${id}`);
	for (const [id, n] of Object.entries(theirs.spellAttack ?? {})) say(`${CLASSES[id]?.name ?? id} spell attack`, sign(n), sign(ours.spellAttack![id]), `spellAttack.${id}`);
	const pact = (p?: { count: number; level: number } | null) => (p ? `${p.count} of level ${p.level}` : undefined);
	say('Spell slots', theirs.slots?.join(' / ') || undefined, ours.slots?.join(' / ') || undefined, 'slots');
	say('Pact slots', pact(theirs.pact), pact(ours.pact), 'pact');
	return out;
}

/** A sheet's numbers, in the shape another sheet is compared in. */
export const numbersOf = (s: Sheet): TheirNumbers => ({
	scores: s.scores,
	hp: s.hp,
	ac: s.ac,
	initiative: s.initiative,
	speed: s.speed,
	proficiency: s.proficiency,
	saves: Object.fromEntries(ABILITIES.map((a) => [a, s.saves[a].bonus])),
	skills: Object.fromEntries(Object.entries(s.skills).map(([k, v]) => [k, v.bonus])),
	passive: s.passive,
	saveDc: Object.fromEntries(s.casting.map((c) => [c.classId, c.saveDc])),
	spellAttack: Object.fromEntries(s.casting.map((c) => [c.classId, c.attack])),
	slots: s.slots.slots,
	pact: s.slots.pact ?? undefined
});

/** One issue for each number that differs from the sheet a character was imported from. */
export const compareNumbers = (theirs: TheirNumbers, sheet: Sheet, from: string): Issue[] =>
	numberPairs(theirs, sheet).map((p) => ({ code: 'differs', message: `${p.label}: ${p.theirs} on ${from}, ${p.ours} here.`, path: p.path }));

export interface Review {
	sheet: Sheet;
	differences: Issue[]; // from the sheet it was imported from
	problems: Issue[]; // broken rules
	warnings: Issue[]; // things only a person can check
	allowed: Issue[]; // differences and problems the DM accepted
	toSettle: string[]; // choices still to make
	canAccept: boolean;
}

export function reviewBuild(b: Build, lookup: Lookup, imported?: Imported | null): Review {
	const sheet = computeSheet(b, lookup);
	const issues = checkBuild(b, lookup);
	// What the player answered since doesn't count as a difference: the build as it was imported is compared.
	const compared = imported ? compareNumbers(imported.numbers, imported.before ? computeSheet(imported.before, lookup) : sheet, imported.from) : [];
	for (const i of compared) i.allowed = b.allowed?.find((x) => same(x, i))?.reason;
	const differences = compared.filter((i) => !i.allowed);
	const broken = problems(issues);
	return {
		sheet,
		differences,
		problems: broken,
		warnings: issues.filter((i) => i.severity === 'warning' && !i.allowed),
		allowed: [...compared, ...issues].filter((i) => i.allowed),
		toSettle: [...toSettle(issues).map((i) => i.message), ...(imported?.toSettle ?? [])],
		canAccept: !differences.length && !broken.length
	};
}

type Named = Pick<Issue, 'code' | 'message'>;
const same = (a: Named, b: Named) => a.code === b.code && a.message === b.message;

export const disallow = (b: Build, issue: Named): Build => ({ ...b, allowed: (b.allowed ?? []).filter((a) => !same(a, issue)) });
export const allow = (b: Build, issue: Named, reason: string): Build => ({ ...b, allowed: [...disallow(b, issue).allowed!, { code: issue.code, message: issue.message, reason }] });

/** A reason from a form: trimmed, and undefined when it's empty or too long. */
export function readReason(value: unknown): string | undefined {
	const reason = typeof value === 'string' ? value.trim() : '';
	return reason && reason.length <= 300 ? reason : undefined;
}

/** A fresh copy of a draft, with what the DM allowed on the old one. */
export function mergeAllowed(fresh: Build, old: Build): Build {
	const allowed: Allowed[] = [...(fresh.allowed ?? []), ...(old.allowed ?? []).filter((a) => !fresh.allowed?.some((f) => same(f, a)))];
	return allowed.length ? { ...fresh, allowed } : fresh;
}

/** Replaces ids anywhere in a JSON value, where the whole string is an id. */
export function remapIds<T>(value: T, ids: Map<string, string>): T {
	if (typeof value === 'string') return (ids.get(value) ?? value) as T;
	if (Array.isArray(value)) return value.map((v) => remapIds(v, ids)) as T;
	if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remapIds(v, ids)])) as T;
	return value;
}
