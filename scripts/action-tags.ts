// How class features, feats and species traits are used on a turn, and the numbers of damage cantrips. The open data has the
// first only as text, so it's written down here. The seed checks every tag against that text.
import type { ActionKind, ActionTag, DamageCantrip } from '../src/lib/rules/types.ts';
import { partOf } from '../src/lib/library/describe.ts';

const as = (kind: ActionKind) => (...names: string[]): ActionTag[] => (names.length ? names.map((name) => ({ kind, name })) : [{ kind }]);
const [action, bonus, reaction] = (['action', 'bonus', 'reaction'] as const).map(as);
const from = (level: number, tags: ActionTag[]) => tags.map((t) => ({ ...t, level }));

const breath = action('Breath Weapon (replaces one attack)');

/** By entry id. Words in brackets after a name are our own short note: `partOf` leaves them out when it looks for the name in the text. */
export const ACTION_TAGS: Record<string, ActionTag[]> = {
	'feature-barbarian-rage': bonus(),
	'feature-berserker-retaliation': reaction(),
	'feature-berserker-intimidating-presence': bonus(),

	'feature-bard-bardic-inspiration': bonus(),
	'feature-bard-countercharm': reaction(),
	'feature-lore-cutting-words': reaction(),

	'feature-cleric-channel-divinity': action('Divine Spark', 'Turn Undead'),
	'feature-cleric-divine-intervention': action(),
	'feature-life-preserve-life': action(),

	'feature-druid-wild-shape': bonus(),
	'feature-druid-wild-companion': action(),
	'feature-land-lands-aid': action(),
	'feature-land-natures-sanctuary': [...action(), ...bonus("Nature's Sanctuary (move it)")],

	'feature-fighter-second-wind': bonus(),
	'feature-fighter-action-surge': action('Action Surge (one more action)'),

	'feature-monk-martial-arts': bonus('Bonus Unarmed Strike'),
	'feature-monk-monks-focus': bonus('Flurry of Blows', 'Patient Defense', 'Step of the Wind'),
	'feature-monk-deflect-attacks': reaction(),
	'feature-monk-slow-fall': reaction(),
	'feature-open-hand-wholeness-of-body': bonus(),
	'feature-open-hand-quivering-palm': action('Quivering Palm (end the vibrations)'),

	'feature-paladin-lay-on-hands': bonus('Lay on Hands'),
	'feature-paladin-channel-divinity': bonus('Divine Sense'),
	'feature-paladin-abjure-foes': action(),
	'feature-devotion-sacred-weapon': action('Sacred Weapon (part of the Attack action)'),
	'feature-devotion-holy-nimbus': bonus(),

	'feature-ranger-tireless': action(),
	'feature-ranger-natures-veil': bonus(),
	'feature-hunter-superior-hunters-defense': reaction(),

	'feature-rogue-cunning-action': bonus('Cunning Action (Dash, Disengage or Hide)'),
	'feature-rogue-steady-aim': bonus(),
	'feature-rogue-uncanny-dodge': reaction(),
	'feature-thief-fast-hands': bonus(),

	'feature-sorcerer-innate-sorcery': bonus(),
	'feature-sorcerer-font-of-magic': bonus('Font of Magic (make a spell slot)'),
	'feature-draconic-sorcery-dragon-wings': bonus(),

	'boon-of-the-night-spirit': bonus('Merge with Shadows'),

	dragonborn: from(5, bonus('Draconic Flight')),
	...Object.fromEntries(['black', 'blue', 'brass', 'bronze', 'copper', 'gold', 'green', 'red', 'silver', 'white'].map((c) => [`draconic-ancestor-${c}`, breath])),
	dwarf: bonus('Stonecunning'),
	goliath: from(5, bonus('Large Form')),
	'giant-ancestry-clouds-jaunt': bonus("Cloud's Jaunt"),
	'giant-ancestry-stones-endurance': reaction("Stone's Endurance"),
	'giant-ancestry-storms-thunder': reaction("Storm's Thunder"),
	orc: bonus('Adrenaline Rush')
};

/** Entries whose text mentions a bonus action or reaction, but that give no use of one by themselves. */
export const NO_ACTION = [
	'feature-barbarian-instinctive-pounce', // part of the bonus action for Rage
	'feature-fighter-tactical-shift', // part of the one for Second Wind
	'feature-sorcerer-sorcery-incarnate', // another way to pay for Innate Sorcery
	'feature-open-hand-fleet-step', // comes with any other bonus action
	'feature-rogue-devious-strikes', // what the target can't do
	'gnome', // the rock gnome's device, which has to be built first
	'gnomish-lineage-rock-gnome'
];

/** How the text says that something takes this kind of action. */
const SAYS: Record<ActionKind, RegExp> = { action: /\b(magic|attack|an|additional) action\b/i, bonus: /\bbonus action\b/i, reaction: /\breaction\b/i };

/** Tags that the text of their entry doesn't bear out, and entries that seem to need one, in words. */
export function tagProblems(rows: { id: string; name: string; description: string | null }[], tags = ACTION_TAGS, noAction = NO_ACTION): string[] {
	const out: string[] = [];
	for (const { id, name, description } of rows) {
		for (const t of tags[id] ?? [])
			if (!SAYS[t.kind].test(partOf(description ?? '', t.name)))
				out.push(`${t.name && t.name !== name ? `${name}: ${t.name}` : name} is tagged as ${t.kind === 'action' ? 'an action' : `a ${t.kind === 'bonus' ? 'bonus action' : t.kind}`}, but its text doesn't say so.`);
		if (!tags[id] && !noAction.includes(id) && (SAYS.bonus.test(description ?? '') || SAYS.reaction.test(description ?? ''))) out.push(`${name} mentions a bonus action or reaction, but has no tag.`);
	}
	return out;
}

interface OpenSpell {
	index: string;
	name: string;
	level: number;
	description: string;
	attack_type?: string;
	damage?: { damage_type?: { name: string }; damage_at_slot_level?: Record<string, string> };
}

/** Its own range, 'Self', is about the flame in your hand. */
const THROWN_FROM: Record<string, string> = { 'produce-flame': '60 feet' };

/** Its damage type is the caster's choice, so the data gives it no damage at all. */
const CHOSEN_TYPE: Record<string, string> = { 'sorcerous-burst': '1d8' };

/** The numbers of a cantrip that deals damage. True Strike and Shillelagh have none: they work through a weapon. */
export function cantripOf(s: OpenSpell): DamageCantrip | undefined {
	const chosen = CHOSEN_TYPE[s.index];
	const dice = chosen ?? s.damage?.damage_at_slot_level?.['0'];
	const type = chosen ? 'of a type you choose' : s.damage?.damage_type?.name.toLowerCase();
	if (s.level || !dice || !type) return undefined;
	const beams = /two beams at level 5, three beams at level 11, and four beams at level 17/.test(s.description);
	if (!beams && !s.description.includes(`The damage increases by ${dice} when you reach levels 5`)) throw new Error(`${s.name}: its text doesn't say that it gets more dice at levels 5, 11 and 17.`);
	const save = /(\w{3})\w* saving throw/.exec(s.description)?.[1].toLowerCase() as DamageCantrip['roll'] | undefined;
	if (!s.attack_type && !save) throw new Error(`${s.name}: no attack roll in the data, and no saving throw in its text.`);
	const range = THROWN_FROM[s.index];
	return { dice, type, roll: s.attack_type ? 'attack' : save!, ...(beams ? { beams } : {}), ...(range ? { range } : {}) };
}
