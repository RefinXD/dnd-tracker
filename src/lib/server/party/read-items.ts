// Turning the equipment text of an imported character into a list. Pure functions, tested in ./equipment.test.ts.
import { gearOf } from '../../rules/gear.ts';
import type { Armor, Build, Entry, Item } from '../../rules/types.ts';
import type { Content } from '../../builder/options.ts';

/** "Half Plate" and "Half-Plate Armor" are the same. */
const key = (name: string) => name.toLowerCase().replaceAll('’', "'").replace(/-/g, ' ').replace(/\barmor\b/g, ' ').replace(/\s+/g, ' ').trim();

const bonusOf = (n: number): Pick<Item, 'bonus'> => (n ? { bonus: n as Item['bonus'] } : {});

function finder(catalog: Entry[]): (name: string) => Entry | undefined {
	const found = new Map<string, Entry>();
	// Equipment goes last, so it wins from a magic item with the same name.
	for (const type of ['magic-item', 'equipment']) for (const e of catalog) if (e.type === type) found.set(key(e.name), e);
	found.delete('');
	return (name) => found.get(key(name));
}

/** One line: "2 × Dagger", or "Light Hammer, +1". What isn't understood stays in the name. */
function readLine(line: string, find: ReturnType<typeof finder>): Item {
	const [, digits, rest] = /^(\d+)\s*[×x]\s+(.+)$/.exec(line) ?? [];
	const amount = Number(digits);
	const [count, name] = amount >= 1 && amount <= 999 ? [amount, rest] : [1, line];
	const id = crypto.randomUUID();
	const [, plain, plus] = /^(.+?),?\s*\+([1-3])$/.exec(name) ?? [];
	const base = plain && find(plain);
	if (base && (base.weapon || base.armor || base.shield)) return { id, entryId: base.id, name: base.name, count, ...bonusOf(Number(plus)) };
	const e = find(name);
	return e ? { id, entryId: e.id, name: e.name, count } : { id, name, count };
}

/** The armor of a build whose text doesn't mention it: what the library has with those numbers, with the lowest bonus that fits. */
function armorLike(worn: Armor, catalog: Entry[]): Item | undefined {
	for (const bonus of [0, 1, 2, 3]) {
		const same = catalog.filter((e) => e.type === 'equipment' && e.armor && e.armor.base + bonus === worn.base && e.armor.dexCap === worn.dexCap).sort((x, y) => x.name.localeCompare(y.name));
		if (same.length) return { id: crypto.randomUUID(), entryId: same[0].id, name: same.map((e) => e.name).join(' or '), count: 1, ...bonusOf(bonus) };
	}
}

/**
 * The items in the text, one on each line. What comes after an empty line, or from "Money:" on, is `rest`. The build says
 * which armor and shield are worn: having one on the list doesn't mean wearing it. Every weapon starts in use.
 */
export function readItems(text: string, b: Build, { lookup, catalog }: Content): { items: Item[]; rest: string } {
	const lines = text.trim().split(/\r?\n/).map((l) => l.trim());
	const end = lines.findIndex((l) => !l || /^money\b.*:/i.test(l));
	const own = (end < 0 ? lines : lines.slice(0, end)).filter(Boolean);
	const find = finder(catalog);
	const items = own.map((l) => readLine(l, find));

	const wornArmor = items.find((i) => {
		const { armor } = gearOf(i, lookup);
		return armor && armor.base + (i.bonus ?? 0) === b.armor?.base && armor.dexCap === b.armor.dexCap;
	});
	const suit = wornArmor ?? (b.armor && armorLike(b.armor, catalog));
	if (suit && !wornArmor) items.push(suit);
	const shields = b.shield ? items.filter((i) => gearOf(i, lookup).shield) : [];
	let shield: Item | undefined = shields.find((i) => !i.bonus) ?? shields[0];
	if (b.shield && !shield) {
		const plain = catalog.find((e) => e.type === 'equipment' && e.shield);
		if (plain) items.push((shield = { id: crypto.randomUUID(), entryId: plain.id, name: plain.name, count: 1 }));
	}

	return {
		items: items.map((i) => (i === suit || i === shield || gearOf(i, lookup).weapon ? { ...i, inUse: true } : i)),
		rest: end < 0 ? '' : lines.slice(end).join('\n').trim()
	};
}
