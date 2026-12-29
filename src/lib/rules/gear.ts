// What a character wears and is trained with. `wear` is the one place that decides what is worn. Tested in ./gear.test.ts.
import { acParts, entryEffects, finalScores, modsOf } from './calc.ts';
import { CLASSES, ORDER_TRAINING } from './data.ts';
import type { Armor, ArmorKind, Build, Entry, Issue, Item, Lookup, Weapon, Worn } from './types.ts';

export const armorKind = (a: Armor): ArmorKind => (a.dexCap === null ? 'light' : a.dexCap === 0 ? 'heavy' : 'medium');

/** The weapon, armor or shield an item is, if any. Its own bonus isn't counted in. */
export function gearOf(item: Item, lookup: Lookup): Pick<Entry, 'weapon' | 'armor' | 'shield'> {
	const e = lookup(item.actsAs ?? item.entryId ?? '');
	return { ...(e?.weapon && { weapon: e.weapon }), ...(e?.armor && { armor: e.armor }), ...(e?.shield && { shield: true }) };
}

/**
 * The build with the armor and shield from the equipment list, instead of what the import said. Everything that calculates
 * goes through this first. While the list is `null`, the equipment hasn't been read yet and the build stays as it is.
 */
export function wear(b: Build, items: Item[] | null, lookup: Lookup): Worn {
	if (!items) return b;
	const { armor: _, shield: __, armorName, armorBonus, shieldBonus, ...rest } = b as Worn;
	const worn = items.filter((i) => i.inUse).map((item) => ({ item, ...gearOf(item, lookup) }));
	const suit = worn.find((w) => w.armor);
	const shield = worn.find((w) => w.shield);
	return {
		...rest,
		...(suit && { armor: suit.armor, armorName: suit.item.name, armorBonus: suit.item.bonus }),
		...(shield && { shield: true, shieldBonus: shield.item.bonus })
	};
}

/** Where armor class comes from: "Chain Mail 16, shield 2". */
export function acLine(b: Build, items: Item[] | null, lookup: Lookup): string {
	const worn = wear(b, items, lookup);
	const line = acParts(worn, modsOf(finalScores(worn, lookup)), lookup).map((p) => `${p.what} ${p.n < 0 ? `−${-p.n}` : p.n}${p.plus ? ` + ${p.plus}` : ''}`).join(', ');
	return line.charAt(0).toUpperCase() + line.slice(1);
}

export function trainedArmor(b: Build, lookup: Lookup): Set<ArmorKind> {
	return new Set([
		...b.classes.flatMap((c, i) => CLASSES[c.classId]?.[i ? 'multiclassArmor' : 'armor'] ?? []),
		...b.options.flatMap((o) => ORDER_TRAINING[o.name] ?? []),
		...entryEffects(b, lookup).flatMap((e) => e.training ?? [])
	]);
}

export function isProficient(b: Build, w: Weapon, lookup: Lookup): boolean {
	if (w.kind === 'simple' || b.options.some((o) => ORDER_TRAINING[o.name]) || entryEffects(b, lookup).some((e) => e.martial)) return true;
	return b.classes.some((c, i) => {
		const rules = CLASSES[c.classId];
		if (i) return !!rules?.multiclassMartial;
		return rules?.martial === 'all' || w.properties.some((p) => (p === 'light' && !!rules?.martial) || (p === 'finesse' && rules?.martial === 'finesse or light'));
	});
}

/** What wearing this costs a character who isn't up to it. Only ever a reminder: the app may not know all their training. */
export function gearReminders(b: Build, items: Item[] | null, lookup: Lookup): Issue[] {
	const { armor, armorName = 'Armor', shield } = wear(b, items, lookup);
	const trained = trainedArmor(b, lookup);
	const out: Issue[] = [];
	const add = (code: string, message: string) => out.push({ code, message, severity: 'warning' });
	if (armor && !trained.has(armorKind(armor)))
		add('gear-training', `${armorName}: this character isn't trained with ${armorKind(armor)} armor, so they have disadvantage on Strength and Dexterity rolls and can't cast spells.`);
	if (shield && !trained.has('shield')) add('gear-training', "Shield: this character isn't trained with shields, so by the rules it gives them no armor class. The number still counts it.");
	if (armor?.strength && finalScores(b, lookup).str < armor.strength) add('gear-strength', `${armorName} needs Strength ${armor.strength}, so this character's speed is 10 feet lower.`);
	return out;
}
