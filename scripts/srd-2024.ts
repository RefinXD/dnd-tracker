// What the open 2024 data doesn't say in a form the rules checker can use, taken from the text of the SRD 5.2.1:
// the spells each subclass always has prepared, the numbers and choices behind a few traits and feats, and the Eldritch
// Invocations and Metamagic.
import { OPTION_CLASS } from '../src/lib/library/fields.ts';
import type { EntryData } from '../src/lib/server/db/schema.ts';
import type { Entry, GrantedSpell } from '../src/lib/rules/types.ts';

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
	defense: { effects: { acInArmor: 1 } },
	'boon-of-irresistible-offense': { raises: ['str', 'dex'] },
	'boon-of-spell-recall': { raises: ['int', 'wis', 'cha'] },
	grappler: { raises: ['str', 'dex'] },
	skilled: { skillChoice: { count: 3, orTool: true } }
};

export interface ClassOption {
	id: string;
	name: string;
	data: EntryData;
	description: string; // in our own words
}

const optionId = (name: string) => `option-${name.toLowerCase().replace(/'/g, '').replace(/[^a-z]+/g, '-')}`;
const optionOf = (group: NonNullable<Entry['group']>, more: EntryData) => (name: string, description: string, own: EntryData = {}): ClassOption =>
	({ id: optionId(name), name, data: { group, classes: [OPTION_CLASS[group]], ...more, ...own }, description });

const metamagic = optionOf('metamagic', { level: 2 });
const invocation = optionOf('invocation', {});
const [blade, chain, tome] = ['Blade', 'Chain', 'Tome'].map((pact) => ({ needs: optionId(`Pact of the ${pact}`) }));

/** The open data has none of these. */
export const CLASS_OPTIONS: ClassOption[] = [
	metamagic('Careful Spell', '1 Sorcery Point: creatures you choose are spared the worst of a spell that calls for a saving throw.'),
	metamagic('Distant Spell', '1 Sorcery Point: a spell reaches twice as far, or a touch spell works at 30 feet.'),
	metamagic('Empowered Spell', "1 Sorcery Point: reroll some of a spell's damage dice. It combines with another Metamagic option."),
	metamagic('Extended Spell', '1 Sorcery Point: a spell lasts twice as long, up to 24 hours, with advantage on saves to keep concentrating on it.'),
	metamagic('Heightened Spell', '2 Sorcery Points: one target has disadvantage on its saves against the spell.'),
	metamagic('Quickened Spell', '2 Sorcery Points: cast a spell as a bonus action when it would normally take an action.'),
	metamagic('Seeking Spell', '1 Sorcery Point: reroll a spell attack that missed. It combines with another Metamagic option.'),
	metamagic('Subtle Spell', '1 Sorcery Point: cast without speaking or gesturing, so few can tell that it was you.'),
	metamagic('Transmuted Spell', '1 Sorcery Point: swap the damage between acid, cold, fire, lightning, poison and thunder.'),
	metamagic('Twinned Spell', '1 Sorcery Point: a spell that can reach an extra target from a higher slot counts as one level higher.'),

	invocation('Armor of Shadows', 'Cast Mage Armor on yourself whenever you like, without a spell slot.'),
	invocation('Eldritch Mind', 'Advantage on the Constitution saves that keep your concentration.'),
	invocation('Pact of the Blade', 'Call up a magic weapon, or bond with one, and fight with it using Charisma.'),
	invocation('Pact of the Chain', 'Cast Find Familiar without a slot, with stranger creatures to choose from.'),
	invocation('Pact of the Tome', 'A magic book gives you three more cantrips and two level 1 rituals.'),

	invocation('Agonizing Blast', 'Add your Charisma modifier to the damage of one of your cantrips.', { level: 2, repeatable: true, reminder: 'needs a warlock cantrip that deals damage, a different one each time' }),
	invocation("Devil's Sight", 'See normally in any darkness within 120 feet, even when it is magical.', { level: 2 }),
	invocation('Eldritch Spear', 'One of your cantrips reaches much farther, and more so with each warlock level.', { level: 2, repeatable: true, reminder: 'needs a warlock cantrip that deals damage and has a range of at least 10 feet, a different one each time' }),
	invocation('Fiendish Vigor', 'Cast False Life on yourself without a slot, always with the best roll.', { level: 2 }),
	invocation('Lessons of the First Ones', 'An ancient being teaches you one origin feat.', { level: 2, repeatable: true, reminder: 'gives an origin feat, which the app has no place for. Keep track of it in the notes' }),
	invocation('Mask of Many Faces', 'Cast Disguise Self whenever you like, without a spell slot.', { level: 2 }),
	invocation('Misty Visions', 'Cast Silent Image whenever you like, without a spell slot.', { level: 2 }),
	invocation('Otherworldly Leap', 'Cast Jump on yourself whenever you like, without a spell slot.', { level: 2 }),
	invocation('Repelling Blast', 'One of your cantrips also pushes whoever it hits away from you.', { level: 2, repeatable: true, reminder: 'needs a warlock cantrip that deals damage with an attack roll, a different one each time' }),

	invocation('Ascendant Step', 'Cast Levitate on yourself whenever you like, without a spell slot.', { level: 5 }),
	invocation('Eldritch Smite', 'Spend a pact slot when your pact weapon hits to deal extra force damage and knock the target down.', { level: 5, ...blade }),
	invocation('Gaze of Two Minds', 'Look through the eyes of a willing creature, and cast spells as if you stood there.', { level: 5 }),
	invocation('Gift of the Depths', 'Breathe underwater, swim as fast as you walk, and cast Water Breathing once a day for free.', { level: 5 }),
	invocation('Investment of the Chain Master', 'Your familiar gets tougher, faster and more dangerous, and attacks on your command.', { level: 5, ...chain }),
	invocation('Master of Myriad Forms', 'Cast Alter Self whenever you like, without a spell slot.', { level: 5 }),
	invocation('One with Shadows', 'In dim light or darkness, cast Invisibility on yourself without a spell slot.', { level: 5 }),
	invocation('Thirsting Blade', 'Attack twice instead of once with your pact weapon.', { level: 5, ...blade }),

	invocation('Whispers of the Grave', 'Cast Speak with Dead whenever you like, without a spell slot.', { level: 7 }),
	invocation('Gift of the Protectors', 'People who sign your book can drop to 1 hit point instead of 0, once between long rests.', { level: 9, ...tome }),
	invocation('Lifedrinker', 'Once per turn your pact weapon deals 1d6 extra damage, and you can spend a hit die to heal.', { level: 9, ...blade }),
	invocation('Visions of Distant Realms', 'Cast Arcane Eye whenever you like, without a spell slot.', { level: 9 }),
	invocation('Devouring Blade', 'Thirsting Blade gives two extra attacks instead of one.', { level: 12, needs: optionId('Thirsting Blade') }),
	invocation('Witch Sight', 'You have truesight out to 30 feet.', { level: 15 })
];
