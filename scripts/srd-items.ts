// Reads what the rules checker needs from the open equipment data: a weapon's kind, properties, mastery, damage and range,
// and an armor's numbers.
import type { Armor, Weapon } from '../src/lib/rules/types.ts';

type Ref = { index: string; name: string };
type Damage = { damage_dice: string; damage_type: Ref };
type Range = { normal: number; long?: number };
export interface OpenItem {
	name: string;
	equipment_categories: Ref[];
	properties?: Ref[];
	mastery?: Ref;
	damage?: Damage;
	two_handed_damage?: Damage;
	range?: Range;
	throw_range?: Range;
	armor_class?: { base?: number; dex_bonus?: boolean; max_bonus?: number };
	str_minimum?: number;
}

/** The item as the 2024 rules have it: the data gives the Trident its 2014 damage, and the Sling the wrong damage type. */
export function corrected(x: OpenItem): OpenItem {
	const damage = (dice: string, name: string): Damage => ({ damage_dice: dice, damage_type: { index: name.toLowerCase(), name } });
	if (x.name === 'Trident') return { ...x, damage: damage('1d8', 'Piercing'), two_handed_damage: damage('1d10', 'Piercing') };
	if (x.name === 'Sling') return { ...x, damage: damage('1d4', 'Bludgeoning') };
	return x;
}

export function weaponOf(x: OpenItem): Weapon | undefined {
	const kind = x.equipment_categories.map((c) => /^(simple|martial)-(melee|ranged)-weapons$/.exec(c.index)).find(Boolean);
	if (!kind) return undefined;
	if (!x.mastery) throw new Error(`${x.name} has no weapon mastery in the data.`);
	if (!x.damage) throw new Error(`${x.name} has no damage in the data.`);
	const ranged = kind[2] === 'ranged';
	const range = x.throw_range ?? (ranged ? x.range : undefined); // a melee weapon's own range is only its reach
	return {
		kind: kind[1] as Weapon['kind'],
		ranged,
		properties: (x.properties ?? []).map((p) => p.name.toLowerCase()),
		mastery: x.mastery.name,
		damage: { dice: x.damage.damage_dice, type: x.damage.damage_type.name.toLowerCase(), ...(x.two_handed_damage ? { twoHands: x.two_handed_damage.damage_dice } : {}) },
		...(range?.long ? { range: [range.normal, range.long] } : {})
	};
}

export const isShield = (x: OpenItem) => x.equipment_categories.some((c) => c.index === 'shields');

/** Shields are left out: they only add to armor class. */
export function armorOf(x: OpenItem): Armor | undefined {
	const ac = x.armor_class;
	if (!ac?.base || isShield(x)) return undefined;
	return { base: ac.base, dexCap: ac.dex_bonus ? (ac.max_bonus ?? null) : 0, ...(x.str_minimum ? { strength: x.str_minimum } : {}) };
}
