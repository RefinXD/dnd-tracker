// Reviewing an imported character: does the sheet match the one it came from, what is still open, and what breaks the
// rules. Pure functions, tested in ./party.test.ts; the database side is in ./store.ts.
import { checkBuild, computeSheet, markAllowed, problems, toSettle, wear, type Sheet } from '../../rules/index.ts';
import type { Allowed, Build, Issue, Item, Lookup } from '../../rules/types.ts';
import { numberPairs, type SheetNumbers } from '../../builder/changes.ts';
import type { Imported } from '../db/schema.ts';

/** One issue for each number that differs from the sheet a character was imported from. */
export const compareNumbers = (theirs: SheetNumbers, sheet: Sheet, from: string): Issue[] =>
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

/** `items` is the character's equipment list: the sheet and the comparison go by what is worn now. */
export function reviewBuild(b: Build, lookup: Lookup, imported?: Imported | null, items: Item[] | null = null): Review {
	const sheetOf = (build: Build) => computeSheet(wear(build, items, lookup), lookup);
	const sheet = sheetOf(b);
	const issues = checkBuild(b, lookup);
	// What the player answered since doesn't count as a difference: the build as it was imported is compared.
	const compared = imported ? compareNumbers(imported.numbers, imported.before ? sheetOf(imported.before) : sheet, imported.from) : [];
	markAllowed(compared, b.allowed);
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

type Named = Pick<Issue, 'code' | 'message' | 'allowed'>;
const same = (a: Named, b: Named) => a.code === b.code && a.message === b.message;

/** Takes back one allowance. Two problems that read the same each have their own, told apart by the reason in `issue.allowed`. */
export function disallow(b: Build, issue: Named): Build {
	const allowed = b.allowed ?? [];
	const at = allowed.findIndex((a) => same(a, issue) && (issue.allowed === undefined || a.reason === issue.allowed));
	return { ...b, allowed: allowed.filter((_, n) => n !== at) };
}
/** Allows one issue. For one that is allowed already, only the reason changes. */
export function allow(b: Build, issue: Named, reason: string): Build {
	const others = (issue.allowed === undefined ? b.allowed : disallow(b, issue).allowed) ?? [];
	return { ...b, allowed: [...others, { code: issue.code, message: issue.message, reason }] };
}

/** The build with only what the DM allowed and it still needs, so that an old allowance can't cover a later problem. */
export function dropUnusedAllowed(b: Build, lookup: Lookup): Build {
	const { allowed, ...rest } = b;
	if (!allowed) return b;
	const unused = markAllowed(checkBuild(rest, lookup), allowed);
	const used = allowed.filter((a) => !unused.includes(a));
	return used.length ? { ...b, allowed: used } : rest;
}

/** A reason from a form: trimmed, and undefined when it's empty or too long. */
export function readReason(value: unknown): string | undefined {
	const reason = typeof value === 'string' ? value.trim() : '';
	return reason && reason.length <= 300 ? reason : undefined;
}

/** A fresh copy of a draft, with what the DM allowed on the old one. */
export function mergeAllowed(fresh: Build, old: Build): Build {
	const both = [...(fresh.allowed ?? [])];
	const missing = (old.allowed ?? []).filter((a) => {
		const at = both.findIndex((f) => same(f, a));
		if (at >= 0) both.splice(at, 1);
		return at < 0;
	});
	const allowed: Allowed[] = [...(fresh.allowed ?? []), ...missing];
	return allowed.length ? { ...fresh, allowed } : fresh;
}

/** Replaces ids anywhere in a JSON value, where the whole string is an id. */
export function remapIds<T>(value: T, ids: Map<string, string>): T {
	if (typeof value === 'string') return (ids.get(value) ?? value) as T;
	if (Array.isArray(value)) return value.map((v) => remapIds(v, ids)) as T;
	if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remapIds(v, ids)])) as T;
	return value;
}
