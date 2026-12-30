// The equipment list in the database. Every change reads the character again inside one transaction, and checks who is
// asking. What an item is and what is worn: src/lib/rules/gear.ts.
import { and, eq, inArray, sql } from 'drizzle-orm';
import { computeSheet, gearOf, isProficient, wear } from '../../rules/index.ts';
import type { Bonuses, Build, Entry, Item, Lookup } from '../../rules/types.ts';
import { signed, type FormValues } from '../../library/fields.ts';
import { loadContent } from '../content.ts';
import { db, schema } from '../db/index.ts';
import { likePattern } from '../library/core.ts';
import { readItems } from './read-items.ts';
import { canManage, canSee, changeBuild, getCharacter, listParty, OPEN_REQUEST, type Me } from './store.ts';

const { characters, entries } = schema;

export const MAX_ITEMS = 100;
export const MAX_COUNT = 999;
export const MAX_NAME = 100;

export type ItemChange =
	| { kind: 'add'; entryId?: string; name: string; count: number }
	| { kind: 'count'; id: string; count: number }
	| { kind: 'bonus'; id: string; bonus: 0 | 1 | 2 | 3 }
	| { kind: 'actsAs'; id: string; entryId: string | null }
	| { kind: 'use'; id: string; on: boolean }
	| { kind: 'remove'; id: string };

export type ItemResult = { ok: true; message?: string } | { ok: false; message: string };

const no = (message: string) => ({ ok: false as const, message });
const between = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
export const acOf = (b: Build, items: Item[] | null, lookup: Lookup) => computeSheet(wear(b, items, lookup), lookup).ac;

/** What a form with an item change says. The values are checked by `changeItem`. */
export function itemChangeFrom(form: FormValues): ItemChange | undefined {
	const v = (name: string) => form[name]?.[0]?.trim() ?? '';
	const number = (name: string) => (v(name) ? Number(v(name)) : NaN);
	const id = v('id');
	const kind = v('kind') as ItemChange['kind'];
	if (kind === 'add') return { kind, entryId: v('entryId') || undefined, name: v('name'), count: v('count') ? number('count') : 1 };
	if (kind === 'count') return { kind, id, count: number('count') };
	if (kind === 'bonus') return { kind, id, bonus: number('bonus') as 0 };
	if (kind === 'actsAs') return { kind, id, entryId: v('entryId') || null };
	if (kind === 'use') return { kind, id, on: v('on') === 'yes' };
	if (kind === 'remove') return { kind, id };
}

/** The accepted character with its list, if this person may change it. */
function changeable(me: Me, characterId: string) {
	const c = getCharacter(me.campaignId, characterId);
	if (!c || !canSee(me, c)) return no("That character isn't there any more.");
	const { build, items } = c.character;
	if (c.draft || !build) return no('The equipment can be changed once the DM has accepted the character.');
	if (!canManage(me, c)) return no("Only this character's player and the DM can change this.");
	if (!items) return no("This equipment hasn't been made into a list yet. The DM does that with npm run read-equipment.");
	return { ok: true as const, build, items };
}

type Applied = { ok: true; items: Item[]; did: string; message?: string } | { ok: false; message: string };

/** The list after one change, and what was done in words: "put on Chain Mail". */
function applyChange(items: Item[], change: ItemChange, lookup: Lookup): Applied {
	if (change.kind === 'add') {
		const { entryId, count } = change;
		const e = entryId ? lookup(entryId) : undefined;
		if (entryId && e?.type !== 'equipment' && e?.type !== 'magic-item') return no('Pick something from the library, or add it by name.');
		const name = e?.name ?? change.name.replace(/\s+/g, ' ').trim();
		if (!name || name.length > MAX_NAME) return no(`Give it a name of at most ${MAX_NAME} characters.`);
		if (!between(count, 1, MAX_COUNT)) return no(`The number has to be from 1 to ${MAX_COUNT}.`);
		if (items.length >= MAX_ITEMS) return no(`A character can have at most ${MAX_ITEMS} different items. Remove something first.`);
		const item: Item = { id: crypto.randomUUID(), ...(entryId && { entryId }), name, count, ...(e?.weapon && { inUse: true }) };
		return { ok: true, items: [...items, item], did: `added ${name}`, message: `Added ${name}.` };
	}

	const item = items.find((i) => i.id === change.id);
	if (!item) return no('That item is no longer on the list. Reload the page.');
	const { name } = item;
	const gear = gearOf(item, lookup);
	const isGear = !!(gear.weapon || gear.armor || gear.shield);
	const replace = (i: Item) => items.map((x) => (x === item ? i : x));

	switch (change.kind) {
		case 'remove':
			return { ok: true, items: items.filter((i) => i !== item), did: `removed ${name}`, message: `Removed ${name}.` };
		case 'count':
			if (!between(change.count, 1, MAX_COUNT)) return no(`The number has to be from 1 to ${MAX_COUNT}.`);
			return { ok: true, items: replace({ ...item, count: change.count }), did: `changed the number of ${name}` };
		case 'bonus': {
			if (!between(change.bonus, 0, 3)) return no('A bonus is from +1 to +3, or none.');
			if (!isGear) return no('Only weapons, armor and shields have a bonus.');
			const { bonus: _, ...rest } = item;
			return { ok: true, items: replace(change.bonus ? { ...rest, bonus: change.bonus } : rest), did: change.bonus ? `set the bonus of ${name} to +${change.bonus}` : `took the bonus off ${name}` };
		}
		case 'actsAs': {
			if (lookup(item.entryId ?? '')?.type !== 'magic-item') return no('Only magic items can count as something else.');
			const as = change.entryId ? lookup(change.entryId) : undefined;
			if (change.entryId && (as?.type !== 'equipment' || !(as.weapon || as.armor || as.shield))) return no('Pick a weapon, armor or a shield from the list.');
			const { actsAs: _, inUse: __, bonus, ...rest } = item;
			const next: Item = { ...rest, ...(as && { actsAs: as.id }) };
			const now = gearOf(next, lookup);
			// Armor isn't put on by itself: that would take off what is worn.
			return {
				ok: true,
				items: replace({ ...next, ...(now.weapon && { inUse: true }), ...(bonus && Object.keys(now).length && { bonus }) }),
				did: as ? `made ${name} count as ${as.name}` : `made ${name} count as nothing else`
			};
		}
		case 'use': {
			if (!isGear) return no('Only weapons, armor and shields can be worn or in use.');
			const take = ({ inUse: _, ...i }: Item): Item => i;
			if (!change.on) return { ok: true, items: replace(take(item)), did: `took off ${name}` };
			// One suit of armor and one shield at a time.
			const clashes = (i: Item) => {
				const other = gearOf(i, lookup);
				return i !== item && !!i.inUse && ((!!gear.armor && !!other.armor) || (!!gear.shield && !!other.shield));
			};
			const off = items.filter(clashes);
			return {
				ok: true,
				items: items.map((i) => (i === item ? { ...i, inUse: true } : off.includes(i) ? take(i) : i)),
				did: `put on ${name}`,
				message: off.length ? `${off.map((i) => i.name).join(' and ')} came off.` : undefined
			};
		}
	}
}

/** What the sheet says about a change of armor class, or nothing when the number stays the same. */
export const acChange = (did: string, before: number, after: number) => (before === after ? {} : { acChange: { at: Date.now(), text: `${did}. Armor class ${before} → ${after}.` } });

/** One change to the list by the character's player or the DM. Armor class follows, and the sheet says so. */
export function changeItem(me: Me, characterId: string, change: ItemChange): ItemResult {
	return db.transaction((tx) => {
		const c = changeable(me, characterId);
		if (!c.ok) return c;
		const { lookup } = loadContent(me.campaignId);
		const done = applyChange(c.items, change, lookup);
		if (!done.ok) return done;
		const [before, after] = [c.items, done.items].map((items) => acOf(c.build, items, lookup));
		tx.update(characters).set({ items: done.items, updatedAt: new Date(), ...acChange(done.did, before, after) }).where(eq(characters.id, characterId)).run();
		return { ok: true, ...(done.message && { message: done.message }) };
	});
}

/** The build with some of the DM's bonuses changed. Those set to undefined are left out. */
function withBonuses({ bonuses, ...rest }: Build, change: Bonuses): Build {
	const next = Object.fromEntries(Object.entries({ ...bonuses, ...change }).filter(([, v]) => v !== undefined));
	return Object.keys(next).length ? { ...rest, bonuses: next } : rest;
}

/** The DM's bonus for what the app can't know, such as a Ring of Protection. It's part of the build. */
export function setAcBonus(me: Me, characterId: string, bonus: number): ItemResult {
	return db.transaction((tx) => {
		const c = changeable(me, characterId);
		if (!c.ok) return c;
		if (me.role !== 'dm') return no('Only the DM can change this.');
		if (!between(bonus, -10, 10)) return no('The bonus has to be a whole number from −10 to 10.');
		const build = withBonuses(c.build, { ac: bonus || undefined });
		if (!changeBuild(me.campaignId, characterId, () => build)) return no(OPEN_REQUEST);
		const { lookup } = loadContent(me.campaignId);
		const [before, after] = [c.build, build].map((b) => acOf(b, c.items, lookup));
		tx.update(characters).set(acChange(bonus ? `set the other bonus to ${signed(bonus)}` : 'took the other bonus off', before, after)).where(eq(characters.id, characterId)).run();
		return { ok: true, message: 'Saved.' };
	});
}

/** Says that a character is trained with a weapon their class doesn't give, or takes that back. Part of the build too. */
export function setTraining(me: Me, characterId: string, weaponId: string, on: boolean): ItemResult {
	return db.transaction((tx) => {
		const c = changeable(me, characterId);
		if (!c.ok) return c;
		if (me.role !== 'dm') return no('Only the DM can change this.');
		const { lookup } = loadContent(me.campaignId);
		const now = c.build.bonuses?.weapons ?? [];
		const weapon = lookup(weaponId);
		if (on && (weapon?.type !== 'equipment' || !weapon.weapon)) return no('Pick a weapon from the list.');
		if (on ? isProficient(c.build, weaponId, lookup) : !now.includes(weaponId)) return no('That was already so. Reload the page.');
		const next = on ? [...now, weaponId] : now.filter((id) => id !== weaponId);
		const build = withBonuses(c.build, { weapons: next.length ? next : undefined });
		if (!changeBuild(me.campaignId, characterId, () => build)) return no(OPEN_REQUEST);
		tx.update(characters).set({ updatedAt: new Date() }).where(eq(characters.id, characterId)).run();
		return { ok: true, message: `${on ? 'Now trained' : 'No longer trained'} with ${weapon?.name ?? weaponId}.` };
	});
}

/** Equipment and magic items with this in their name, for adding one. */
export function itemChoices(campaignId: string, q: string): { id: string; name: string; type: Entry['type'] }[] {
	if (!q.trim()) return [];
	const like = likePattern(q.trim());
	return db
		.select({ id: entries.id, name: entries.name, type: entries.type })
		.from(entries)
		.where(and(eq(entries.campaignId, campaignId), eq(entries.status, 'approved'), inArray(entries.type, ['equipment', 'magic-item']), sql`${entries.name} like ${like} escape '\\'`))
		// Names that start with it come first, and equipment before a magic item with the same name.
		.orderBy(sql`${entries.name} not like ${like.slice(1)} escape '\\'`, sql`${entries.name} collate nocase`, entries.type, entries.id)
		.limit(20)
		.all();
}

/**
 * Reads the equipment text of every character that has no list yet. Changes nothing if anyone's armor class would come out
 * different from what their sheet said, including a number the DM once confirmed by hand.
 */
export function readAllEquipment(campaignId: string): { ok: true; read: number } | { ok: false; names: string[] } {
	return db.transaction((tx) => {
		const { lookup, catalog } = loadContent(campaignId);
		const content = { lookup, catalog: catalog() };
		const names: string[] = [];
		const read = listParty(campaignId).flatMap(({ character: c, draft }) => {
			const b = c.build ?? draft;
			if (c.items || !b) return [];
			const { items, rest } = readItems(c.equipment, b, content);
			const confirmed = (b as { acOverride?: number }).acOverride; // builds saved by older versions can have one
			if (acOf(b, items, lookup) !== (confirmed ?? computeSheet(b, lookup).ac)) names.push(c.name);
			return [{ id: c.id, items, equipment: rest }];
		});
		if (names.length) return { ok: false, names };
		for (const { id, ...set } of read) tx.update(characters).set(set).where(eq(characters.id, id)).run();
		return { ok: true, read: read.length };
	});
}
