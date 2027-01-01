// Swaps: the changes a character makes after a long rest, which the DM doesn't have to approve. They are the prepared spells
// of some classes, and weapon masteries. Kept free of the server and the database. Tested in ./builder.test.ts.
import { CLASSES, checkBuild, optionKey, problems, toSettle } from '../rules/index.ts';
import type { Build, Issue, Lookup } from '../rules/types.ts';
import { buildChanges } from './changes.ts';

/** Other casters change their spells only when they gain a level. */
const PREPARES = ['cleric', 'druid', 'paladin', 'ranger', 'wizard'];
const MASTERY = 'weapon-mastery';

/** The names of what was taken out of one list, and of what came in. */
export interface Swap {
	out: string[];
	in: string[];
}

/** The fields of `choicesFor` that this character can swap in. */
export const swapFields = (b: Build): string[] => [
	...new Set(b.classes.flatMap(({ classId }) => [...(PREPARES.includes(classId) ? [`prepared.${classId}`] : []), ...(CLASSES[classId]?.picks?.[MASTERY] ? [`options.${classId}.${MASTERY}`] : [])]))
];

/** "Swap spells or masteries", or only the one this character has. For a button and the page it opens. */
export function swapTitle(fields: string[]): string {
	const has = (kind: string, name: string) => (fields.some((f) => f.startsWith(`${kind}.`)) ? [name] : []);
	return `Swap ${[...has('prepared', 'spells'), ...has('options', 'masteries')].join(' or ')}`;
}

interface Pick {
	key: string;
	name: string; // a spell's id, or a weapon as the build stores it
}

/** What is picked in one of those fields. */
function picked(b: Build, field: string, lookup: Lookup): Pick[] {
	const [kind, classId] = field.split('.');
	if (kind === 'options') return b.options.filter((o) => o.classId === classId && o.group === MASTERY).map(({ name }) => ({ key: optionKey(MASTERY, name), name }));
	return b.spells.filter((p) => p.classId === classId && lookup(p.spellId)?.level && (classId !== 'wizard' || p.prepared)).map(({ spellId }) => ({ key: spellId, name: spellId }));
}

/** What is left of a list after taking out another. Something picked twice counts twice. */
function without(list: Pick[], taken: Pick[]): Pick[] {
	const left = taken.map((p) => p.key);
	return list.filter(({ key }) => {
		const at = left.indexOf(key);
		if (at >= 0) left.splice(at, 1);
		return at < 0;
	});
}

interface Move {
	field: string;
	out: Pick[];
	in: Pick[];
}
function movesBetween(before: Build, after: Build, lookup: Lookup): Move[] {
	return swapFields(before).flatMap((field) => {
		const [was, is] = [before, after].map((b) => picked(b, field, lookup));
		const move = { field, out: without(was, is), in: without(is, was) };
		return move.out.length || move.in.length ? [move] : [];
	});
}

/** What was swapped between two builds, for each list that changed. Says nothing about whether that is allowed. */
export function swapped(before: Build, after: Build, lookup: Lookup): Swap[] {
	const names = (list: Pick[]) => list.map((p) => lookup(p.key)?.name ?? p.name);
	return movesBetween(before, after, lookup).map((m) => ({ out: names(m.out), in: names(m.in) }));
}

/**
 * The swap between two builds. Null when there is none, when anything else is different too, or when it breaks a rule or
 * leaves a place empty. What was wrong before doesn't matter.
 */
export function swapBetween(before: Build, after: Build, lookup: Lookup): Swap[] | null {
	const moves = movesBetween(before, after, lookup);
	// The checker only reminds of a weapon it doesn't know, for the DM to look at.
	if (!moves.length || moves.some((m) => m.in.some((p) => !lookup(p.key)))) return null;
	const made = carrySwap(before, after, before, lookup);
	const { choices, numbers } = buildChanges(made, after, lookup);
	return choices.length || numbers.length || worsens(before, made, lookup) ? null : swapped(before, after, lookup);
}

/** `request` with the swap between two other builds: what was taken out is taken out, and what was added is added if it isn't there yet. */
export function carrySwap(before: Build, after: Build, request: Build, lookup: Lookup): Build {
	return movesBetween(before, after, lookup).reduce((b, { field, ...move }) => {
		const [kind, classId] = field.split('.');
		if (!b.classes.some((c) => c.classId === classId)) return b;
		const has = picked(b, field, lookup);
		const out = move.out.map((p) => p.key);
		const fresh = move.in.filter((p) => !has.some((h) => h.key === p.key));
		const takes = (key: string) => {
			const at = out.indexOf(key);
			if (at >= 0) out.splice(at, 1);
			return at >= 0;
		};
		if (kind === 'options')
			return { ...b, options: [...b.options.filter((o) => !(o.classId === classId && o.group === MASTERY && takes(optionKey(MASTERY, o.name)))), ...fresh.map(({ name }) => ({ classId, group: MASTERY, name }))] };
		const mine = (p: Build['spells'][number]) => p.classId === classId && !!lookup(p.spellId)?.level;
		if (classId === 'wizard') {
			// Only what is in the request's own book can be prepared.
			const into = new Set(fresh.map((p) => p.key));
			return { ...b, spells: b.spells.map((p) => (!mine(p) ? p : p.prepared && takes(p.spellId) ? { ...p, prepared: false } : into.has(p.spellId) ? { ...p, prepared: true } : p)) };
		}
		return { ...b, spells: [...b.spells.filter((p) => !(mine(p) && takes(p.spellId))), ...fresh.map(({ key }) => ({ classId, spellId: key, prepared: true }))] };
	}, request);
}

/** Whether a swap leaves a build with a broken rule or an open choice it didn't have. Having fewer of them is fine. */
export function worsens(before: Build, after: Build, lookup: Lookup): boolean {
	const found = (b: Build) => {
		const issues = checkBuild(b, lookup);
		return [...problems(issues), ...toSettle(issues)];
	};
	const had = found(before);
	return found(after).some((i) => {
		const field = COUNTED[i.code]?.(i);
		const at = had.findIndex((h) => h.code === i.code && (field ? h.path === i.path && h.missing === i.missing : h.message === i.message));
		if (at < 0) return true;
		had.splice(at, 1);
		if (!field) return false;
		// How many there are is in the message, so that changes with each pick.
		const [was, is] = [before, after].map((b) => picked(b, field, lookup).length);
		return i.missing ? is < was : is > was;
	});
}
/** Problems with how many are picked, and the field they are about. Their path is 'spells.<class>' or 'options.<class>/<group>'. */
const COUNTED: Record<string, ((i: Issue) => string) | undefined> = {
	'spell-count': (i) => i.path!.replace('spells', 'prepared'),
	'option-missing': (i) => i.path!.replace('/', '.'),
	'option-count': (i) => i.path!.replace('/', '.')
};

const listOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(''));
/** "Moonbeam for Barkskin; Rapier for Javelin" */
export const swapText = (swaps: Swap[]) =>
	swaps.map(({ out, in: fresh }) => (!fresh.length ? `took out ${listOf(out)}` : out.length ? `${listOf(fresh)} for ${listOf(out)}` : `added ${listOf(fresh)}`)).join('; ');
