// What a spell is good for, and how lists of spells are filtered by it. Free of the server, so pages can use it.
// Tested in ./spells.test.ts. The tags themselves are in scripts/spell-tags.ts.

export const TRAITS = {
	damage: 'Damage',
	healing: 'Healing',
	support: 'Support', // helps or protects you or your allies
	control: 'Control', // hinders enemies, or shapes the battlefield
	utility: 'Utility', // travel, information, light, objects, disguise, talking
	summoning: 'Summoning' // a creature that fights for you or serves you
};
export type Trait = keyof typeof TRAITS;
export const TRAIT_IDS = Object.keys(TRAITS) as Trait[];
export const isTrait = (t: string): t is Trait => Object.hasOwn(TRAITS, t);

export const DAMAGE_TYPES = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'];

export interface SpellTags {
	traits?: Trait[];
	damageTypes?: string[]; // every type the caster can choose; only with the trait 'damage'
}

export interface SpellFilter {
	q: string; // part of the name
	traits: Trait[]; // any of these; none means every spell
	damage: string; // a damage type, or '' for any
}

export function matchesSpell(s: SpellTags & { name: string }, f: SpellFilter): boolean {
	if (!s.name.toLowerCase().includes(f.q.trim().toLowerCase())) return false;
	if (!f.traits.length) return true;
	return f.traits.some((t) => s.traits?.includes(t) && (t !== 'damage' || !f.damage || !!s.damageTypes?.includes(f.damage)));
}

/** "Damage (Fire), Control" */
export const traitLine = ({ traits = [], damageTypes }: SpellTags): string =>
	traits.map((t) => (t === 'damage' && damageTypes?.length ? `${TRAITS[t]} (${damageTypes.join(', ')})` : TRAITS[t])).join(', ');
