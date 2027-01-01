// What a character has spent, their conditions and their concentration, and one step of play. Pure functions, so the page can
// show a step before the server has saved it. Tested in ./play.test.ts.
import type { Content } from '../builder/options.ts';
import { readySpells } from './actions.ts';
import type { Sheet } from './calc.ts';
import { CONDITIONS } from './conditions.ts';
import { resourcesOf } from './resources.ts';
import type { Build } from './types.ts';

/** Something the player counts themselves, such as the charges of a magic item. */
export interface Counter {
	id: string;
	name: string;
	max: number;
	back: 'short' | 'long' | 'never';
}

export interface Play {
	spent: Record<string, number>; // 'slot:1' to 'slot:9', 'pact', the id of a Resource, or 'own:<id>'; nothing spent isn't in it
	conditions: string[]; // keys of CONDITIONS, without exhaustion
	exhaustion: number;
	concentration: string | null; // a spell id
	own: Counter[];
	undo?: Omit<Play, 'undo'>; // how it was before the rest that was the last step
}

export type Step =
	| { kind: 'spend'; what: string; from: number; to: number }
	| { kind: 'condition'; name: string; on: boolean }
	| { kind: 'exhaustion'; from: number; to: number }
	| { kind: 'concentrate'; spellId: string | null }
	| { kind: 'rest'; long: boolean }
	| { kind: 'undo' }
	| { kind: 'track'; name: string; max: number; back: Counter['back'] }
	| { kind: 'untrack'; id: string };

/** What the character has now. It comes from the build, and is never stored. */
export interface Limits {
	max: Record<string, number>;
	short: Record<string, 'all' | 'one'>; // what a short rest gives back
	concentration: { id: string; name: string }[]; // the spells they can concentrate on
	tireless: boolean; // a short rest takes off exhaustion too
}

export type Stepped = { ok: true; play: Play; message?: string } | { ok: false; reason: 'stale' | 'invalid'; message: string };

export const NEW_PLAY: Play = { spent: {}, conditions: [], exhaustion: 0, concentration: null, own: [] };
export const MAX_OWN = 20;
export const MAX_OWN_NAME = 60;
export const MAX_OWN_COUNT = 99;
export const MAX_EXHAUSTION = 6;

export const ownKey = (id: string) => `own:${id}`;

export function limitsOf(b: Build, sheet: Sheet, { lookup }: Pick<Content, 'lookup'>): Limits {
	const { slots, pact } = sheet.slots;
	const resources = resourcesOf(b, lookup);
	const ready = readySpells(b, lookup);
	// A wizard casts rituals from the spellbook without preparing them.
	const rituals = b.classes.some((c) => c.classId === 'wizard') ? b.spells.filter((p) => p.classId === 'wizard' && lookup(p.spellId)?.ritual).map((p) => p.spellId) : [];
	const spells = [...new Set([...ready.keys(), ...rituals])].flatMap((id) => lookup(id) ?? []).filter((s) => s.concentration);
	return {
		max: Object.fromEntries([...slots.map((n, i): [string, number] => [`slot:${i + 1}`, n]), ...(pact ? [['pact', pact.count] as [string, number]] : []), ...resources.map((r): [string, number] => [r.id, r.max])]),
		short: { ...(pact && { pact: 'all' as const }), ...Object.fromEntries(resources.flatMap((r) => (r.short ? [[r.id, r.short]] : []))) },
		concentration: spells.map(({ id, name }) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name)),
		tireless: b.classes.some((c) => c.classId === 'ranger' && c.level >= 10)
	};
}

const has = <T extends object>(o: T, key: unknown): key is keyof T => typeof key === 'string' && Object.hasOwn(o, key);
const maxOf = (p: Play, l: Limits, what: unknown): number | undefined => (has(l.max, what) ? l.max[what] : p.own.find((c) => ownKey(c.id) === what)?.max);

/** What was stored, fitted to the character as they are now: no more spent than they have, and nothing they lost. */
export function settled(stored: Play | null, l: Limits): Play {
	if (!stored) return NEW_PLAY;
	const spent = Object.fromEntries(Object.entries(stored.spent).flatMap(([what, n]) => {
		const most = Math.min(n, maxOf(stored, l, what) ?? 0);
		return most > 0 ? [[what, most]] : [];
	}));
	return { ...stored, spent, concentration: l.concentration.some((s) => s.id === stored.concentration) ? stored.concentration : null };
}

const no = (reason: 'stale' | 'invalid', message: string): Stepped => ({ ok: false, reason, message });
const ODD = no('invalid', "That didn't work. Reload the page and try again.");
const between = (n: unknown, min: number, max: number): n is number => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;

/** One step. `p` is what `settled` gives. The step can come from anyone, so nothing about it is taken for granted. */
export function step(p: Play, s: Step, l: Limits): Stepped {
	const { undo, ...now } = p;
	const named = (id: string | null) => l.concentration.find((x) => x.id === id)?.name ?? id;
	const ended = p.concentration ? `Concentration on ${named(p.concentration)} ended.` : undefined;
	const done = (change: Partial<Play>, message?: string): Stepped => ({ ok: true, play: { ...now, ...change }, ...(message && { message }) });
	const stopped = p.conditions.find((c) => CONDITIONS[c]?.stops);

	switch (s?.kind) {
		case 'spend': {
			const max = maxOf(p, l, s.what);
			if (max === undefined || !Number.isInteger(s.from) || !between(s.to, 0, max)) return ODD;
			const spent = p.spent[s.what] ?? 0;
			if (spent !== s.from) return no('stale', `Someone changed this first. It now says ${spent} spent.`);
			const { [s.what]: _, ...rest } = p.spent;
			return done({ spent: s.to ? { ...rest, [s.what]: s.to } : rest });
		}
		case 'condition': {
			if (!has(CONDITIONS, s.name) || s.name === 'exhaustion' || typeof s.on !== 'boolean') return ODD;
			const others = p.conditions.filter((c) => c !== s.name);
			if (!s.on) return done({ conditions: others });
			const stops = CONDITIONS[s.name].stops;
			return done({ conditions: [...others, s.name], ...(stops && { concentration: null }) }, stops ? ended : undefined);
		}
		case 'exhaustion':
			if (!between(s.from, 0, MAX_EXHAUSTION) || !between(s.to, 0, MAX_EXHAUSTION)) return ODD;
			if (p.exhaustion !== s.from) return no('stale', `Someone changed this first. It now says ${p.exhaustion}.`);
			return done({ exhaustion: s.to });
		case 'concentrate':
			if (s.spellId === null) return done({ concentration: null });
			if (!l.concentration.some((x) => x.id === s.spellId)) return ODD;
			if (stopped) return no('invalid', `You can't concentrate while ${CONDITIONS[stopped].name.toLowerCase()}.`);
			return done({ concentration: s.spellId }, p.concentration !== s.spellId ? ended : undefined);
		case 'rest': {
			if (typeof s.long !== 'boolean') return ODD;
			const back = (what: string): 'all' | 'one' | undefined => {
				const own = p.own.find((c) => ownKey(c.id) === what);
				if (own) return own.back === 'short' || (own.back === 'long' && s.long) ? 'all' : undefined;
				return s.long ? 'all' : l.short[what];
			};
			const spent = Object.fromEntries(Object.entries(p.spent).flatMap(([what, n]) => {
				const given = back(what);
				const left = given === 'all' ? 0 : given === 'one' ? n - 1 : n;
				return left > 0 ? [[what, left]] : [];
			}));
			const exhaustion = s.long || l.tireless ? Math.max(0, p.exhaustion - 1) : p.exhaustion;
			return done({ spent, exhaustion, ...(s.long && { concentration: null }), undo: now });
		}
		case 'undo':
			return undo ? { ok: true, play: undo } : no('invalid', "There's no rest to undo any more.");
		case 'track': {
			const name = typeof s.name === 'string' ? s.name.replace(/\s+/g, ' ').trim() : '';
			if (!name || name.length > MAX_OWN_NAME) return no('invalid', `Give it a name of at most ${MAX_OWN_NAME} characters.`);
			if (!between(s.max, 1, MAX_OWN_COUNT)) return no('invalid', `The number has to be from 1 to ${MAX_OWN_COUNT}.`);
			if (!['short', 'long', 'never'].includes(s.back)) return ODD;
			if (p.own.length >= MAX_OWN) return no('invalid', `You can track at most ${MAX_OWN} things of your own. Remove one first.`);
			return done({ own: [...p.own, { id: crypto.randomUUID(), name, max: s.max, back: s.back }] });
		}
		case 'untrack': {
			if (!p.own.some((c) => c.id === s.id)) return no('stale', "That isn't there any more.");
			const { [ownKey(s.id)]: _, ...spent } = p.spent;
			return done({ own: p.own.filter((c) => c.id !== s.id), spent });
		}
		default:
			return ODD;
	}
}
