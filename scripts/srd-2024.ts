// What the open 2024 data doesn't say in a form the rules checker can use, taken from the text of the SRD 5.2.1:
// the spells each subclass always has prepared, and the numbers behind a few traits.
import type { EntryData } from '../src/lib/server/db/schema.ts';
import type { GrantedSpell } from '../src/lib/rules/types.ts';

const at = (level: number, ...ids: string[]): GrantedSpell[] => ids.map((spellId) => ({ level, spellId }));

/** Circle of the Land is left out: its spells depend on a land the player picks after each long rest. */
export const SUBCLASS_DATA: Record<string, EntryData> = {
	'life-domain': {
		spells: [...at(3, 'aid', 'bless', 'cure-wounds', 'lesser-restoration'), ...at(5, 'mass-healing-word', 'revivify'), ...at(7, 'aura-of-life', 'death-ward'), ...at(9, 'greater-restoration', 'mass-cure-wounds')]
	},
	'oath-of-devotion': {
		spells: [...at(3, 'protection-from-evil-and-good', 'shield-of-faith'), ...at(5, 'aid', 'zone-of-truth'), ...at(9, 'beacon-of-hope', 'dispel-magic'), ...at(13, 'freedom-of-movement', 'guardian-of-faith'), ...at(17, 'commune', 'flame-strike')]
	},
	'draconic-sorcery': {
		spells: [...at(3, 'alter-self', 'chromatic-orb', 'command', 'dragons-breath'), ...at(5, 'fear', 'fly'), ...at(7, 'arcane-eye', 'charm-monster'), ...at(9, 'legend-lore', 'summon-dragon')],
		effects: { hpPerLevel: 1, unarmoredAbility: 'cha' }
	},
	'fiend-patron': {
		spells: [...at(3, 'burning-hands', 'command', 'scorching-ray', 'suggestion'), ...at(5, 'fireball', 'stinking-cloud'), ...at(7, 'fire-shield', 'wall-of-fire'), ...at(9, 'geas', 'insect-plague')]
	},
	evoker: { effects: { savant: true } },
	'college-of-lore': { skillChoice: { count: 3 } }
};

export const SPECIES_DATA: Record<string, EntryData> = {
	dwarf: { effects: { hpPerLevel: 1 } }, // Dwarven Toughness
	elf: { skillChoice: { count: 1, from: ['insight', 'perception', 'survival'] } }, // Keen Senses
	human: { skillChoice: { count: 1 }, originFeats: 1 }, // Skillful, Versatile
	tiefling: { spells: at(1, 'thaumaturgy') } // Otherworldly Presence
};

/** On top of the lineage spells, which the data does list. */
export const LINEAGE_DATA: Record<string, EntryData> = {
	'elven-lineage-high-elf': { spells: [{ level: 1, spellId: 'prestidigitation', swap: true }] },
	'elven-lineage-wood-elf': { effects: { speed: 5 } },
	'gnomish-lineage-forest-gnome': { spells: at(1, 'speak-with-animals') },
	'gnomish-lineage-rock-gnome': { spells: at(1, 'prestidigitation') }
};

export const FEAT_DATA: Record<string, EntryData> = {
	alert: { effects: { initiativeProficiency: true } },
	skilled: { skillChoice: { count: 3, orTool: true } }
};
