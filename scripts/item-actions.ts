// What the free rules' items do on a turn, for whoever carries them. The open data has it only as text, so it's written down
// here, with a line in our own words. The seed checks it against that text. The DM can change it per item in the library.
import type { ActionKind, ActionTag } from '../src/lib/rules/types.ts';

const as = (kind: ActionKind) => (name: string, text?: string): ActionTag => ({ kind, name, ...(text && { text }) });
const [action, bonus, reaction] = (['action', 'bonus', 'reaction'] as const).map(as);
const drink = (text?: string) => [bonus('Drink it', text)];
const horn = [action('Blow the horn', "Warrior spirits fight for you, or attack you if you don't meet the horn's requirement. Once every 7 days")];
const summon = (what: string) => [action(`Summon ${what}`, 'It obeys you, and leaves after 1 hour. Once a day, until the next dawn'), bonus('Dismiss the elemental')];

const GEAR: Record<string, ActionTag[]> = {
	acid: [action('Throw it (replaces one attack)', 'Within 20 feet: Dexterity save or 2d6 acid damage')],
	'alchemists-fire': [action('Throw it (replaces one attack)', 'Within 20 feet: Dexterity save or 1d4 fire damage and burning')],
	antitoxin: [bonus('Drink it', 'Advantage on saves against being Poisoned for 1 hour')],
	'ball-bearings': [action('Spill them', 'A 10-foot square within 10 feet: DC 10 Dexterity save or Prone')],
	caltrops: [action('Spread them', 'A 5-foot square within 5 feet: DC 15 Dexterity save or 1 damage and Speed 0')],
	chain: [action('Bind someone', 'Within 5 feet and Grappled, Incapacitated or Restrained: DC 13 Strength (Athletics)')],
	'climbers-kit': [action('Anchor yourself', "You can't fall more than 25 feet from the anchor"), bonus('Undo the anchor')],
	'grappling-hook': [action('Throw it', 'At a catch within 50 feet: DC 13 Dexterity (Acrobatics)')],
	'healers-kit': [action('Stabilize someone', 'At 0 hit points, without a check. Takes one of its ten uses')],
	'holy-water': [action('Throw it (replaces one attack)', 'Within 20 feet: Dexterity save, or 2d8 radiant damage to a Fiend or Undead')],
	'hunting-trap': [action('Set it', 'Whoever steps on it: DC 13 Dexterity save or 1d4 damage and Speed 0')],
	'lantern-hooded': [bonus('Lower or raise the hood', 'Lowered, it gives Dim Light in a 5-foot radius')],
	manacles: [action('Bind someone', 'Within 5 feet and Grappled, Incapacitated or Restrained: DC 13 Dexterity (Sleight of Hand)')],
	net: [action('Throw it (replaces one attack)', 'Within 15 feet: Dexterity save or Restrained')],
	oil: [action('Throw it (replaces one attack)', 'Within 20 feet: Dexterity save or covered in oil, for 5 extra fire damage'), action('Pour it on the ground', 'A 5-foot square within 5 feet, which burns when lit')],
	'poison-basic': [bonus('Coat a weapon or three pieces of ammunition', '1d4 extra poison damage, for 1 minute')],
	'potion-of-healing': [bonus('Drink it, or give it to someone within 5 feet', 'Regain 2d4 + 2 hit points')],
	tinderbox: [bonus('Light a candle, lamp, lantern or torch')],
	torch: [action('Hit with it (replaces one attack)', '1 fire damage, if it is lit')]
};

const MAGIC: Record<string, ActionTag[]> = {
	'amulet-of-the-planes': [action('Travel to another plane', 'DC 15 Intelligence (Arcana), or it goes wrong')],
	'animated-shield': [bonus('Let the shield float', 'It protects you for 1 minute with your hands free'), bonus('End the effect')],
	'apparatus-of-the-crab': [action('Move up to two levers')],
	'armor-of-invulnerability': [action('Metal Shell', 'Immune to Bludgeoning, Piercing and Slashing damage for 10 minutes')],
	'arrow-catching-shield': [reaction('Take the arrow', 'A ranged attack on someone within 5 feet targets you instead')],
	'bag-of-holding': [action('Take something out')],
	'bag-of-tricks': [action('Pull out a creature', 'Throw it up to 20 feet'), bonus('Command the creature')],
	'bead-of-force': [action('Throw a bead', 'Up to 60 feet, and it explodes')],
	'boots-of-levitation': [action('Cast Levitate', 'On yourself')],
	'boots-of-speed': [bonus('Click the heels', 'Twice your Speed, until you click them again')],
	'bowl-of-commanding-water-elementals': summon('a Water Elemental'),
	'brazier-of-commanding-fire-elementals': summon('a Fire Elemental'),
	'broom-of-flying': [action('Make it hover', 'Then you can ride it'), action('Send it away, or call it back', 'Within 1 mile')],
	'candle-of-invocation': [action('Light it')],
	'cape-of-the-mountebank': [action('Cast Dimension Door', 'Once a day, until the next dawn')],
	'carpet-of-flying': [action('Make it fly')],
	'censer-of-controlling-air-elementals': summon('an Air Elemental'),
	'chime-of-opening': [action('Cast Knock', 'By striking the chime')],
	'circlet-of-blasting': [action('Cast Scorching Ray', '+5 to hit. Once a day, until the next dawn')],
	'cloak-of-arachnida': [action('Cast Web', 'Save DC 13')],
	'cloak-of-the-bat': [action('Cast Polymorph', 'Only on yourself, into a Bat, and only in Dim Light or Darkness')],
	'cubic-gate': [action('Cast Gate or Plane Shift', 'Takes 1 charge')],
	'crystal-ball-of-mind-reading': [action('Cast Detect Thoughts', "While you are scrying, within 30 feet of the spell's sensor. Save DC 17")],
	'crystal-ball-of-telepathy': [action('Cast Suggestion', 'While you are scrying. Save DC 17')],
	'dagger-of-venom': [bonus('Coat it with poison', 'For 1 minute or until it hits: DC 15 Constitution save or 2d10 poison damage')],
	'dancing-sword': [bonus('Toss it in the air', 'It flies up to 30 feet and attacks'), bonus('Move it and attack', 'Up to 30 feet, and it stays within 30 feet of you')],
	'decanter-of-endless-water': [action('Pour water', 'A stream, a fountain or a geyser')],
	'deck-of-illusions': [action('Draw a card', 'Throw it within 30 feet, and an illusion appears'), action('Move the illusion', 'Within 30 feet of its card')],
	'dimensional-shackles': [action('Shackle someone', 'Only a creature that is Incapacitated')],
	'dragon-orb': [action('Look into it', 'DC 15 Charisma save'), action('Cast one of its spells', 'If you control it. Takes charges. Save DC 18'), action('Call Dragons', 'If you control it')],
	'dragon-scale-mail': [action('Sense the closest dragon', "Of the armor's kind, within 30 miles")],
	'dust-of-disappearance': [action('Throw the dust', 'Everything within 10 feet is Invisible for 2d4 minutes')],
	'dust-of-dryness': [action('Sprinkle it on water', 'A Cube of up to 15 feet becomes a pellet'), action('Smash a pellet', 'The water comes out again'), action('Sprinkle it on a water Elemental', 'Within 5 feet')],
	'dust-of-sneezing-and-choking': [action('Throw the dust', 'Everyone within 30 feet, you too: DC 15 Constitution save')],
	'dwarven-plate': [reaction('Stand firm', 'You are moved up to 10 feet less')],
	'efreeti-bottle': [action('Open the bottle', 'An Efreeti comes out')],
	'elemental-gem': [action('Break the gem', 'It summons an elemental for 1 hour'), bonus('Dismiss the elemental')],
	'eversmoking-bottle': [action('Open or close it')],
	'eyes-of-charming': [action('Cast Charm Person', 'Takes 1 or more charges. Save DC 13')],
	'feather-token': [action('Use the token', 'What it does depends on the token')],
	'figurine-of-wondrous-power': [action('Throw the figurine', 'Within 60 feet, and it becomes a living creature'), action('Turn it back', 'By touching the creature')],
	'flame-tongue': [bonus('Light or put out the flames', '2d6 extra fire damage on a hit')],
	'folding-boat': [action('Say a command word', 'It becomes a boat or a ship, or folds up')],
	'gem-of-brightness': [action('Say a command word', 'It gives light or blinds, depending on the word'), bonus('End the light')],
	'gem-of-seeing': [action('Look through it', 'Truesight for 10 minutes. Takes 1 charge')],
	'glamoured-studded-leather': [bonus('Change how it looks')],
	'gloves-of-missile-snaring': [reaction('Catch a missile', '1d10 plus your Dexterity modifier less damage, with a free hand')],
	'handy-haversack': [action('Take something out'), bonus('Take something out')],
	'hat-of-disguise': [action('Cast Disguise Self')],
	'helm-of-brilliance': [action('Set a weapon on fire', '1d6 extra fire damage'), action('Cast Daylight, Fireball, Prismatic Spray or Wall of Fire', 'Destroys a gem. Save DC 18'), bonus('Put out the flames')],
	'helm-of-comprehending-languages': [action('Cast Comprehend Languages')],
	'helm-of-telepathy': [action('Cast Detect Thoughts or Suggestion', 'Each once a day, until the next dawn. Save DC 13')],
	'helm-of-teleportation': [action('Cast Teleport', 'Takes 1 charge')],
	'horn-of-blasting': [action('Blow the horn', 'A 30-foot Cone: DC 15 Constitution save or 5d8 thunder damage and Deafened')],
	'horn-of-valhalla': horn,
	'horn-of-valhalla-1': horn,
	'horn-of-valhalla-2': horn,
	'horn-of-valhalla-3': horn,
	'horn-of-valhalla-4': horn,
	'horseshoes-of-a-zephyr': [action('Put on or take off a horseshoe')],
	'horseshoes-of-speed': [action('Put on or take off a horseshoe')],
	'immovable-rod': [action('Press the button', 'It stays where it is, or comes loose')],
	'instant-fortress': [action('Let the tower grow'), bonus('Open the door')],
	'ioun-stone': [action('Toss a stone in the air', 'It orbits your head and starts to work'), action('Take the stones back'), reaction('Cancel a spell', 'Only with the stones of Absorption')],
	'iron-bands': [action('Throw the sphere', 'At a Huge or smaller creature within 60 feet, to restrain it'), bonus('Release the target')],
	'iron-flask': [action('Trap a creature', 'Within 60 feet'), action('Release the creature')],
	'lantern-of-revealing': [action('Lower the hood', 'Then it gives Dim Light in a 5-foot radius')],
	'luck-blade': [action('Cast Wish', 'Takes 1 charge')],
	'mace-of-terror': [action('Wave of terror', 'Within 30 feet: DC 15 Wisdom save or Frightened. Takes 1 charge')],
	'medallion-of-thoughts': [action('Cast Detect Thoughts', 'Takes 1 charge. Save DC 13')],
	'mirror-of-life-trapping': [action('Turn it on or off', 'Within 5 feet of it'), action('Talk to, or free, a trapped creature')],
	'necklace-of-fireballs': [action('Throw a bead', 'Up to 60 feet')],
	'necklace-of-prayer-beads': [bonus("Cast a bead's spell", 'Each bead once a day, until the next dawn')],
	'oil-of-slipperiness': [action('Pour it on the ground', 'A 10-foot square, like the Grease spell')],
	'pearl-of-power': [action('Regain a spell slot', 'Of level 3 or lower. Once a day, until the next dawn')],
	'periapt-of-health': [action('Regain 2d4 + 2 hit points', 'Once a day, until the next dawn')],
	'philter-of-love': drink('You are Charmed for 1 hour by the next creature you see within 10 minutes'),
	'pipes-of-haunting': [action('Play them', 'Within 30 feet: DC 15 Wisdom save or Frightened. Takes 1 charge')],
	'pipes-of-the-sewers': [action('Play them', 'Rats become Friendly while you play'), bonus('Call rats while you play', 'One swarm for each charge, 1 to 3')],
	'plate-armor-of-etherealness': [action('Become ethereal, or come back', 'Like the Etherealness spell')],
	'portable-hole': [action('Unfold it', 'A hole 10 feet deep'), action('Fold it up')],
	'potion-of-animal-friendship': drink('You can cast Animal Friendship. Save DC 13'),
	'potion-of-clairvoyance': drink('The Clairvoyance spell'),
	'potion-of-climbing': drink('A Climb Speed equal to your Speed for 1 hour'),
	'potion-of-diminution': drink('You shrink for 1d4 hours'),
	'potion-of-flying': drink('A Fly Speed equal to your Speed for 1 hour'),
	'potion-of-gaseous-form': drink(),
	'potion-of-giant-strength': drink('Your Strength changes for 1 hour, depending on the giant'),
	'potion-of-growth': drink('You grow for 10 minutes'),
	'potion-of-heroism': drink(),
	'potion-of-invisibility': drink('Invisible for 1 hour, or until you attack'),
	'potion-of-mind-reading': drink('Detect Thoughts for 10 minutes. Save DC 13'),
	'potion-of-poison': drink(),
	'potion-of-resistance': drink('Resistance to one type of damage for 1 hour'),
	'potion-of-speed': drink('The Haste spell for 1 minute, without the slump after it'),
	'potion-of-water-breathing': drink('You breathe underwater for 24 hours'),
	'potions-of-healing': drink('Regain hit points, more for a rarer potion'),
	'ring-of-animal-influence': [action('Cast Animal Friendship, Fear or Speak with Animals', 'Takes 1 charge. Fear only works on Beasts. Save DC 13')],
	'ring-of-djinni-summoning': [action('Summon a Djinni')],
	'ring-of-elemental-command': [action('Command an Elemental', 'Within 60 feet'), action('Cast one of its spells', 'Takes charges. Save DC 18')],
	'ring-of-evasion': [reaction('Succeed on a Dexterity save you failed', 'Takes 1 charge')],
	'ring-of-invisibility': [action('Turn Invisible'), bonus('Become visible')],
	'ring-of-jumping': [bonus('Cast Jump', 'Only on yourself')],
	'ring-of-mind-shielding': [action('Hide or show the ring')],
	'ring-of-shooting-stars': [action('Cast Dancing Lights, Light or Faerie Fire', 'Faerie Fire takes 1 charge'), action('Lightning Spheres', 'Up to four. Takes 2 charges'), action('Shooting Stars', 'Takes 1 to 3 charges'), bonus('Move the spheres', 'Up to 30 feet')],
	'ring-of-spell-storing': [action('Cast a stored spell', 'If that spell normally takes an action')],
	'ring-of-spell-turning': [reaction('Turn a spell back', "A spell of level 7 or lower that targets only you, after you succeed on the save")],
	'ring-of-telekinesis': [action('Cast Telekinesis')],
	'ring-of-the-ram': [action('Ram a creature', 'A ranged spell attack within 60 feet. Takes 1 to 3 charges'), action('Break an object', 'Within 60 feet. Takes 1 to 3 charges')],
	'ring-of-three-wishes': [action('Cast Wish', 'Takes 1 charge')],
	'ring-of-water-walking': [action('Cast Water Walk', 'Only on yourself')],
	'ring-of-x-ray-vision': [action('See through things', 'Within 30 feet for 1 minute')],
	'robe-of-scintillating-colors': [action('Dazzle', 'Until the end of your next turn. Takes 1 charge')],
	'robe-of-stars': [action('Cast Magic Missile', 'The level 5 version. Uses up a star'), action('Enter or leave the Astral Plane')],
	'robe-of-useful-items': [action('Detach a patch', 'It becomes what it shows')],
	'rod-of-absorption': [reaction('Absorb a spell', 'One that targets only you')],
	'rod-of-alertness': [action('Cast one of its spells', 'Detect Evil and Good, Detect Magic, Detect Poison and Disease, or See Invisibility'), action('Protective Aura', 'For 10 minutes. Plant the rod in the ground')],
	'rod-of-lordly-might': [bonus('Press a button', 'It changes shape'), action('Terrify', 'Everyone you choose within 30 feet: DC 17 Wisdom save')],
	'rod-of-rulership': [action('Command obedience', 'Within 120 feet: DC 15 Wisdom save or Charmed')],
	'rod-of-security': [action('Go to paradise, or come back')],
	'rope-of-climbing': [action('Command the rope', 'It moves where you want and can fasten itself')],
	'rope-of-entanglement': [action('Entangle someone', 'Within 20 feet: DC 15 Dexterity save or Restrained'), bonus('Release the target'), reaction('Call the rope back', 'When the target escapes')],
	'scarab-of-protection': [reaction('Succeed on a save you failed', 'Against Necromancy or an Undead. Takes 1 charge')],
	'scimitar-of-speed': [bonus('Make one attack with it')],
	'sovereign-glue': [action('Apply it', 'It sets in 1 minute')],
	'spell-scroll': [action("Cast the scroll's spell", 'If that spell normally takes an action')],
	'sphere-of-annihilation': [action('Take control of a sphere', 'Within 60 feet: DC 25 Intelligence (Arcana)'), bonus('Move the sphere')],
	'staff-of-charming': [action('Cast Charm Person, Command or Comprehend Languages', 'Takes 1 charge'), reaction('Reflect Enchantment', 'After you succeed on the save. Takes 1 charge')],
	'staff-of-fire': [action('Cast one of its spells', 'Takes charges')],
	'staff-of-frost': [action('Cast one of its spells', 'Takes charges')],
	'staff-of-healing': [action('Cast Cure Wounds or Mass Cure Wounds', 'Takes charges'), bonus('Cast Lesser Restoration', 'Takes 2 charges')],
	'staff-of-power': [action('Cast one of its spells', 'Takes charges'), action('Retributive Strike', 'Breaks the staff in an explosion')],
	'staff-of-swarming-insects': [action('Cast one of its spells', 'Takes charges'), action('Insect Cloud', 'Within 30 feet of you. Takes 1 charge')],
	'staff-of-the-magi': [action('Cast one of its spells', 'Takes charges'), action('Retributive Strike', 'Breaks the staff in an explosion'), reaction('Absorb a spell', 'One that targets only you')],
	'staff-of-the-python': [action('Throw the staff', 'Within 10 feet it becomes a Giant Constrictor Snake that obeys you'), bonus('Turn the snake back', "Then you can't use it again for 1 hour")],
	'staff-of-the-woodlands': [action('Cast one of its spells', 'Takes charges'), action('Tree Form', 'It becomes a tree, or a staff again. Takes 1 charge')],
	'staff-of-thunder-and-lightning': [action('Lightning Strike', 'A Line 120 feet long'), action('Thunderclap', 'Audible out to 600 feet'), bonus('Lightning and Thunder together', 'Right after a melee hit with it')],
	'stone-of-controlling-earth-elementals': summon('an Earth Elemental'),
	'sun-blade': [bonus('Light or put out the blade'), action('Change its light', 'By 5 feet, from 10 to 30 feet')],
	'talisman-of-pure-good': [action('Open a fissure under someone', 'Within 120 feet. Takes 1 charge')],
	'talisman-of-the-sphere': [action('Move a Sphere of Annihilation', '10 feet, and 10 more for each point of your Intelligence modifier')],
	'talisman-of-ultimate-evil': [action('Open a fissure under someone', 'Within 120 feet. Takes 1 charge')],
	'trident-of-fish-command': [action('Cast Dominate Beast', 'Only on a Beast with a Swim Speed. Takes 1 charge. Save DC 15')],
	'universal-solvent': [action('Pour it out', 'It dissolves adhesive within reach')],
	'wand-of-binding': [action('Cast one of its spells', 'Takes charges. Save DC 17')],
	'wand-of-enemy-detection': [action('Find enemies', 'For 1 minute. Takes 1 charge')],
	'wand-of-fear': [action('Cast one of its spells', 'Takes charges. Save DC 15')],
	'wand-of-fireballs': [action('Cast Fireball', 'Takes 1 to 3 charges. Save DC 15')],
	'wand-of-lightning-bolts': [action('Cast Lightning Bolt', 'Takes 1 to 3 charges. Save DC 15')],
	'wand-of-magic-detection': [action('Cast Detect Magic', 'Takes 1 charge')],
	'wand-of-magic-missiles': [action('Cast Magic Missile', 'Takes 1 to 3 charges')],
	'wand-of-paralysis': [action('Paralyze someone', 'Within 60 feet: DC 15 Constitution save. Takes 1 charge')],
	'wand-of-polymorph': [action('Cast Polymorph', 'Takes 1 charge. Save DC 15')],
	'wand-of-secrets': [action('Find a secret door or trap', 'The nearest within 60 feet. Takes 1 charge')],
	'wand-of-web': [action('Cast Web', 'Takes 1 charge. Save DC 13')],
	'wand-of-wonder': [action('Let something random happen', 'Within 120 feet. Takes 1 charge')],
	'well-of-many-worlds': [action('Unfold it, or fold it up', 'A portal to another world')],
	'wind-fan': [action('Cast Gust of Wind', 'Save DC 13')],
	'winged-boots': [action('Fly', 'A Fly Speed of 30 feet for 1 hour. Takes 1 charge')],
	'wings-of-flying': [action('Spread the wings, or fold them', 'A Fly Speed of 60 feet for 1 hour')]
};

const prefixed = (prefix: string, tags: Record<string, ActionTag[]>) => Object.entries(tags).map(([id, list]): [string, ActionTag[]] => [prefix + id, list]);
/** By entry id. */
export const ITEM_ACTIONS: Record<string, ActionTag[]> = Object.fromEntries([...prefixed('item-', GEAR), ...prefixed('magic-item-', MAGIC)]);

/** Items whose text names a kind of action, but not one worth a line on the sheet. */
export const NO_ITEM_ACTION = [
	...['bell', 'rope', 'signal-whistle', 'spikes-iron', 'string'].map((id) => `item-${id}`), // hardly ever a matter of turns
	'magic-item-bag-of-devouring', // what those inside it, or their friends, can do
	'magic-item-berserker-axe' // what it makes its wielder do
];

/**
 * Items whose text doesn't name the kind of action. Drinking a potion takes a bonus action, and a spell from an item takes
 * the time it always takes.
 */
export const UNSAID = [
	'boots-of-levitation', 'circlet-of-blasting', 'cloak-of-arachnida', 'cloak-of-the-bat', 'crystal-ball-of-mind-reading', 'crystal-ball-of-telepathy', 'eyes-of-charming', 'hat-of-disguise',
	'helm-of-comprehending-languages', 'helm-of-telepathy', 'helm-of-teleportation', 'luck-blade', 'medallion-of-thoughts', 'philter-of-love', 'potion-of-animal-friendship', 'potion-of-clairvoyance',
	'potion-of-climbing', 'potion-of-diminution', 'potion-of-flying', 'potion-of-gaseous-form', 'potion-of-giant-strength', 'potion-of-growth', 'potion-of-invisibility', 'potion-of-mind-reading',
	'potion-of-poison', 'potion-of-resistance', 'potion-of-speed', 'potion-of-water-breathing', 'potions-of-healing', 'ring-of-animal-influence', 'ring-of-jumping', 'ring-of-spell-storing',
	'ring-of-telekinesis', 'ring-of-three-wishes', 'ring-of-water-walking', 'spell-scroll', 'staff-of-fire', 'staff-of-frost', 'staff-of-healing', 'trident-of-fish-command', 'wand-of-binding',
	'wand-of-fear', 'wand-of-fireballs', 'wand-of-lightning-bolts', 'wand-of-magic-detection', 'wand-of-magic-missiles', 'wand-of-polymorph', 'wand-of-web', 'wind-fan'
].map((id) => `magic-item-${id}`);

const SAYS: Record<ActionKind, RegExp> = { action: /\b(magic|utilize|attack) action/i, bonus: /\bbonus action/i, reaction: /\breaction\b/i };
const KINDS = Object.keys(SAYS) as ActionKind[];
const called = (kind: ActionKind) => (kind === 'action' ? 'an action' : kind === 'bonus' ? 'a bonus action' : 'a reaction');

interface Described {
	id: string;
	name: string;
	description: string | null;
}
/** Tags that an item's text or its spell doesn't bear out, and items that seem to need one, in words. `castingTimes`: by the spell's name. */
export function itemTagProblems(rows: Described[], castingTimes: Map<string, string>, tags = ITEM_ACTIONS, noAction = NO_ITEM_ACTION, unsaid = UNSAID): string[] {
	const out: string[] = [];
	const spells = [...castingTimes.keys()];
	for (const { id, name, description } of rows) {
		const text = description ?? '';
		const own = tags[id] ?? [];
		for (const t of own) {
			const label = `${name}: ${t.name ?? 'its action'}`;
			// The spells are named in full, so "Mass Cure Wounds" doesn't count as "Cure Wounds" as well.
			const cast = t.name?.startsWith('Cast ') ? spells.filter((s) => t.name!.slice(5).split(/, | or /).includes(s)) : [];
			for (const s of cast) {
				const time = /^(?:1 )?(bonus action|reaction|action)\b/i.exec(castingTimes.get(s)!)?.[1].toLowerCase().replace('bonus action', 'bonus');
				if (time !== t.kind && !SAYS[t.kind].test(text)) out.push(`${label} is tagged as ${called(t.kind)}, but ${s} takes ${castingTimes.get(s)}.`);
			}
			if (!cast.length && !unsaid.includes(id) && !SAYS[t.kind].test(text) && !/^Cast (one of its spells|a )/.test(t.name ?? '')) out.push(`${label} is tagged as ${called(t.kind)}, but its text doesn't say so.`);
			// Numbers are what a line in our own words gets wrong most easily.
			const missing = (`${t.name ?? ''} ${t.text ?? ''}`.match(/\d+d\d+|DC \d+|\b\d+(?= (?:feet|mile|minute|hour))|\b\d+(?=-foot)/g) ?? []).filter((n) => !text.replace(/\s+/g, '').includes(n.replace(/\s+/g, '')));
			if (missing.length) out.push(`${label} says ${missing.join(' and ')}, but its text doesn't.`);
		}
		if (!own.length && !noAction.includes(id) && KINDS.some((k) => SAYS[k].test(text))) out.push(`${name} mentions a kind of action, but has no tag.`);
	}
	return out;
}
