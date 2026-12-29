// Reads what the rules checker needs from the open equipment data: a weapon's kind, properties and mastery, and an armor's
// numbers.
import type { Armor, Weapon } from '../src/lib/rules/types.ts';

type Ref = { index: string; name: string };
export interface OpenItem {
	name: string;
	equipment_categories: Ref[];
	properties?: Ref[];
	mastery?: Ref;
	armor_class?: { base?: number; dex_bonus?: boolean; max_bonus?: number };
}

export function weaponOf(x: OpenItem): Weapon | undefined {
	const kind = x.equipment_categories.map((c) => /^(simple|martial)-(melee|ranged)-weapons$/.exec(c.index)).find(Boolean);
	if (!kind) return undefined;
	if (!x.mastery) throw new Error(`${x.name} has no weapon mastery in the data.`);
	return { kind: kind[1] as Weapon['kind'], ranged: kind[2] === 'ranged', properties: (x.properties ?? []).map((p) => p.name.toLowerCase()), mastery: x.mastery.name };
}

/** Shields are left out: a build has them as a tick beside its armor. */
export function armorOf(x: OpenItem): Armor | undefined {
	const ac = x.armor_class;
	if (!ac?.base || x.equipment_categories.some((c) => c.index === 'shields')) return undefined;
	return { base: ac.base, dexCap: ac.dex_bonus ? (ac.max_bonus ?? null) : 0 };
}
