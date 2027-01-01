// What a character can do on a turn: their attacks with the numbers, and everything else by the kind of action it takes.
// Pure functions of a Build plus the content library. Tested in ./actions.test.ts.
import type { Content } from '../builder/options.ts';
import { entriesOf, grantedSpells, type Sheet } from './calc.ts';
import { ABILITY_NAMES, CLASSES } from './data.ts';
import { gearOf, isProficient } from './gear.ts';
import { detailOf, optionKey } from './lookup.ts';
import type { Ability, ActionKind, Build, Entry, Item, Lookup, Weapon, Worn } from './types.ts';

export interface Attack {
	name: string;
	hit?: number; // an attack roll, or
	save?: { ability: Ability; dc: number }; // a saving throw of the target
	damage: string; // '1d8+4 slashing'; empty when the library doesn't know it
	twoHands?: string; // the same with two hands, without the type
	range?: string;
	mastery?: string; // only for a weapon the character has mastered
	notes: string[]; // what depends on the moment, and so isn't in the numbers
	spellId?: string;
}

/** Something listed by the kind of action it takes, without numbers. */
export interface Act {
	name: string;
	from: string; // what gives it, by name
	entryId?: string; // the entry whose text explains it
	spellId?: string;
	text?: string; // what it does, in one line
}

export interface Actions extends Record<ActionKind, Act[]> {
	times: number; // attacks with one Attack action
	attacks: Attack[];
}

/** The 2024 rules' own actions, in our own words. */
export const EVERYONE: { name: string; text: string }[] = [
	{ name: 'Attack', text: 'Strike with a weapon or your bare hands. You can draw or put away a weapon as part of each attack.' },
	{ name: 'Dash', text: 'Move up to your speed once more this turn.' },
	{ name: 'Disengage', text: "Your movement doesn't provoke opportunity attacks for the rest of this turn." },
	{ name: 'Dodge', text: 'Until your next turn, attacks against you have disadvantage if you see the attacker, and you have advantage on Dexterity saves.' },
	{ name: 'Help', text: "Give someone advantage on their next ability check or attack, or steady a creature that's at 0 hit points." },
	{ name: 'Hide', text: 'Make a Stealth check, DC 15, while out of sight or well covered. Until you are found, you count as invisible.' },
	{ name: 'Influence', text: 'Talk, threaten or coax a creature into doing something, often with a Charisma check.' },
	{ name: 'Magic', text: 'Cast a spell that takes an action, or use a magic item or feature that needs the Magic action.' },
	{ name: 'Ready', text: 'Choose a trigger and what you will do. When it happens, you do it with your reaction.' },
	{ name: 'Search', text: 'Look, listen or feel for something with a Wisdom check, such as Perception, Insight or Medicine.' },
	{ name: 'Study', text: 'Work something out or recall it with an Intelligence check, such as Arcana, History or Investigation.' },
	{ name: 'Utilize', text: 'Use an object that takes your full attention.' }
];

export const OPPORTUNITY_ATTACK = { name: 'Opportunity attack', text: 'When a creature you can see walks out of your reach, make one melee attack against it with a weapon or an unarmed strike.' };

/** Attacks with one Attack action, by class: from which level, and how many. Levels of two classes don't add up. */
const TWICE: [number, number][] = [[5, 2]];
const EXTRA_ATTACKS: Record<string, [number, number][]> = { barbarian: TWICE, fighter: [...TWICE, [11, 3], [20, 4]], monk: TWICE, paladin: TWICE, ranger: TWICE };

/** The last value whose level has been reached. */
const reached = <T>(level: number, steps: [number, T][]): T | undefined => steps.filter(([from]) => from <= level).at(-1)?.[1];

const average = (dice: string) => {
	const [count, sides] = dice.split('d').map(Number);
	return sides ? (count * (sides + 1)) / 2 : count;
};
const best = (...dice: (string | undefined | false)[]) => dice.filter((d): d is string => !!d).reduce((a, b) => (average(b) > average(a) ? b : a));

const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;

/** '1d8' and 4 -> '1d8+4'. Damage without dice is added up, and is never below 0. */
function plus(dice: string, bonus: number): string {
	if (!dice.includes('d')) return `${Math.max(0, Number(dice) + bonus)}`;
	return bonus ? `${dice}${signed(bonus)}` : dice;
}

/** '120 feet' -> '120 ft.', 'Touch' -> 'touch'. Nothing for a spell that starts at the caster. */
const shortRange = (range?: string) => (!range || range === 'Self' ? undefined : range.replace(/ feet\b/, ' ft.').toLowerCase());

/** The kind of action a casting time takes, if it fits in a turn at all. */
function kindOf(castingTime = ''): ActionKind | undefined {
	const kind = /^(?:1 )?(bonus action|reaction|action)\b/i.exec(castingTime)?.[1].toLowerCase();
	return kind === 'bonus action' ? 'bonus' : (kind as ActionKind | undefined);
}

export interface ReadySpell {
	spell: Entry;
	from: string; // what gives it, by name
	classId?: string;
}

/** The spells this character can cast now: cantrips, prepared and granted ones, each once. */
export function readySpells(b: Build, lookup: Lookup): Map<string, ReadySpell> {
	const ready = new Map<string, ReadySpell>();
	const add = (spellId: string, from: string, classId?: string) => {
		const spell = lookup(spellId);
		if (spell && !ready.has(spellId)) ready.set(spellId, { spell, from, classId });
	};
	for (const p of b.spells) if (p.classId && (p.prepared || !lookup(p.spellId)?.level)) add(p.spellId, CLASSES[p.classId]?.name ?? p.classId, p.classId);
	for (const g of grantedSpells(b, lookup)) add(g.spellId, g.by, g.classId);
	for (const { spellId, grantedBy } of b.spells) {
		if (!grantedBy) continue;
		const [id] = grantedBy.split(':'); // 'magic-initiate:cleric', or an option's name such as 'Pact of the Tome'
		add(spellId, lookup(id)?.name ?? grantedBy, b.options.find((o) => o.name === grantedBy)?.classId);
	}
	return ready;
}

/** `b` is the build as `wear` gives it, and `sheet` its numbers. While `items` is `null`, the equipment hasn't been read yet. */
export function actionsFor(b: Worn, items: Item[] | null, sheet: Sheet, { lookup, catalog }: Content): Actions {
	const { mods, proficiency } = sheet;
	const levelIn = (classId: string) => b.classes.find((c) => c.classId === classId)?.level ?? 0;
	const feats = new Set(b.feats.map((f) => lookup(f.featId)?.name));
	const features = catalog.filter((e) =>
		b.classes.some((c) => (e.level ?? 1) <= c.level && (e.type === 'class-feature' ? !!e.classes?.includes(c.classId) : e.type === 'subclass-feature' && e.parent === c.subclassId))
	);
	const out: Actions = {
		times: Math.max(...b.classes.map((c) => reached(c.level, EXTRA_ATTACKS[c.classId] ?? []) ?? 1), features.some((f) => f.name === 'Extra Attack') ? 2 : 1),
		attacks: [],
		action: [],
		bonus: [],
		reaction: [{ name: OPPORTUNITY_ATTACK.name, from: 'Everyone' }]
	};

	// ---- Weapons

	const martialArts = b.armor || b.shield ? undefined : reached(levelIn('monk'), [[1, '1d6'], [5, '1d8'], [11, '1d10'], [17, '1d12']]);
	const better: Ability = mods.dex > mods.str ? 'dex' : 'str';
	const mastered = new Set([...b.options.filter((o) => o.group === 'weapon-mastery').map((o) => o.name), ...b.feats.flatMap((f) => f.mastery ?? [])].map((name) => lookup(optionKey('weapon-mastery', name))?.id));
	const invocation = (name: string) => b.options.some((o) => o.group === 'invocation' && o.name === name);

	/** What can add to a blow, but only at the right moment. Without a weapon it's an unarmed strike. */
	function moments(ability: Ability, w?: Weapon): string[] {
		const has = (property: string) => !!w?.properties.includes(property);
		const melee = !w?.ranged;
		const champion = b.classes.find((c) => c.subclassId === 'champion')?.level ?? 0;
		const all: [unknown, string][] = [
			[levelIn('rogue') && (w?.ranged || has('finesse')), `Sneak Attack ${Math.ceil(levelIn('rogue') / 2)}d6, once per turn`],
			[levelIn('barbarian') && ability === 'str', `Rage: +${reached(levelIn('barbarian'), [[1, 2], [9, 3], [16, 4]])} damage`],
			[levelIn('paladin') >= 11 && melee, 'Radiant Strikes: +1d8 radiant'],
			[champion >= 3, `critical hit on ${champion >= 15 ? '18' : '19'} or higher`],
			[feats.has('Dueling') && w && melee && !has('two-handed'), 'Dueling: +2 damage with no other weapon in hand'],
			[feats.has('Great Weapon Fighting') && melee && (has('two-handed') || has('versatile')), `Great Weapon Fighting: ${has('versatile') ? 'with two hands, ' : ''}a 1 or 2 on a damage die counts as 3`],
			[feats.has('Two-Weapon Fighting') && has('light'), 'Two-Weapon Fighting: the extra attack with a light weapon gets this damage bonus too'],
			[feats.has('Thrown Weapon Fighting') && has('thrown'), 'Thrown Weapon Fighting: +2 damage when thrown'],
			[feats.has('Unarmed Fighting') && !w, 'Unarmed Fighting: 1d8 with no weapon or shield in hand'],
			[feats.has('Savage Attacker') && w, "Savage Attacker: roll the weapon's dice twice, once per turn"]
		];
		return all.filter(([applies]) => applies).map(([, note]) => note);
	}

	function withWeapon(item: Item, w: Weapon): Attack {
		const { properties, damage } = w;
		const monks = martialArts && !w.ranged && (w.kind === 'simple' || properties.includes('light'));
		const ability = w.ranged ? 'dex' : monks || properties.includes('finesse') ? better : 'str';
		const trained = isProficient(b, item.actsAs ?? item.entryId ?? '', lookup);
		const bonus = item.bonus ?? 0;
		const dice = (own: string) => (monks ? best(own, martialArts) : own);
		const one = damage && dice(damage.dice);
		const two = damage?.twoHands && dice(damage.twoHands);

		const notes = moments(ability, w);
		if (properties.includes('two-handed') && b.shield) notes.unshift('needs both hands');
		if (!damage) notes.unshift('the library has no damage for it');
		if (!trained) notes.unshift('not proficient');
		// Nobody writes down which weapon is the pact weapon. It can be any melee weapon, or a magic ranged one, which only counts here if it has a bonus.
		const pact = invocation('Pact of the Blade') && (!w.ranged || !!bonus);
		if (pact && (mods.cha > mods[ability] || !trained)) {
			const score = Math.max(mods.cha, mods[ability]);
			notes.push(`as your pact weapon: ${signed(score + proficiency + bonus)} to hit${one ? `, ${plus(one, score + bonus)}` : ''}`);
		}
		if (pact && invocation('Thirsting Blade')) notes.push(`Thirsting Blade: ${invocation('Devouring Blade') ? 'three' : 'two'} attacks with your pact weapon`);
		return {
			name: `${item.name}${bonus ? `, +${bonus}` : ''}`,
			hit: mods[ability] + (trained ? proficiency : 0) + bonus + (w.ranged && feats.has('Archery') ? 2 : 0),
			damage: one ? `${plus(one, mods[ability] + bonus)} ${damage.type}` : '',
			twoHands: two && two !== one ? plus(two, mods[ability] + bonus) : undefined,
			range: w.range && `${w.range.join('/')} ft.`,
			mastery: mastered.has(item.actsAs ?? item.entryId) ? w.mastery : undefined,
			notes
		};
	}

	for (const item of items ?? []) {
		const { weapon } = gearOf(item, lookup);
		if (weapon && item.inUse) out.attacks.push(withWeapon(item, weapon));
	}
	// ---- Spells

	const ready = readySpells(b, lookup);

	/** A cantrip's numbers, or nothing when it deals no damage. */
	function withCantrip({ spell, classId }: { spell: Entry; classId?: string }): Attack | undefined {
		const { cantrip, name, id } = spell;
		if (!cantrip) return;
		const cast = sheet.casting.find((c) => c.classId === classId);
		// A feat or a lineage lets the player choose one of three abilities, which isn't written down.
		const own = cast?.ability ?? (['int', 'wis', 'cha'] as const).reduce((x, y) => (mods[y] > mods[x] ? y : x));
		const notes = cast ? [] : [`with ${ABILITY_NAMES[own]}, if that is the ability you chose`];
		if (kindOf(spell.castingTime) === 'bonus') notes.push('cast it first, as a bonus action');

		const tier = reached(sheet.level, [[1, 1], [5, 2], [11, 3], [17, 4]]) ?? 1;
		if (cantrip.beams && tier > 1) notes.push(`${tier} beams`);
		const [count, sides] = cantrip.dice.split('d');

		const blasts = b.options.filter((o) => o.group === 'invocation' && /^Agonizing Blast\b/.test(o.name)).map((o) => detailOf(o.name));
		const agonizing = classId === 'warlock' && blasts.includes(name.toLowerCase());
		if (classId === 'warlock' && !agonizing && blasts.includes(undefined)) notes.push('Agonizing Blast adds Charisma to one cantrip');

		const potent = b.classes.some((c) => c.classId === classId && (classId === 'cleric' || classId === 'druid') && c.level >= 7); // Divine or Primal Strike is the other choice
		if (potent && mods.wis > 0) notes.push(`Potent Spellcasting, if you chose it: +${mods.wis} damage`);

		return {
			name,
			...(cantrip.roll === 'attack' ? { hit: proficiency + mods[own] } : { save: { ability: cantrip.roll, dc: 8 + proficiency + mods[own] } }),
			damage: `${plus(cantrip.beams ? cantrip.dice : `${Number(count) * tier}d${sides}`, agonizing ? mods.cha : 0)} ${cantrip.type}`,
			range: shortRange(cantrip.range ?? spell.range),
			notes,
			spellId: id
		};
	}

	for (const s of [...ready.values()].sort((x, y) => (x.spell.level ?? 0) - (y.spell.level ?? 0) || x.spell.name.localeCompare(y.spell.name))) {
		const { id: spellId, name, castingTime } = s.spell;
		const attack = withCantrip(s);
		if (attack) out.attacks.push(attack);
		const kind = kindOf(castingTime);
		if (kind && !(attack && kind === 'action')) out[kind].push({ name, from: s.from, spellId });
	}

	// ---- Bare hands

	const fist = martialArts ? better : 'str';
	const fistDice = best('1', martialArts, feats.has('Tavern Brawler') && '1d4', feats.has('Unarmed Fighting') && '1d6');
	out.attacks.push({ name: 'Unarmed strike', hit: mods[fist] + proficiency, damage: `${plus(fistDice, mods[fist])} bludgeoning`, notes: moments(fist) });

	// ---- Features, feats, traits and items

	const tagged = (e: Entry, from: string) => {
		for (const a of e.actions ?? []) if ((a.level ?? 1) <= sheet.level) out[a.kind].push({ name: a.name ?? e.name, from, entryId: e.id });
	};
	for (const f of features) tagged(f, (f.parent ? lookup(f.parent)?.name : CLASSES[f.classes![0]]?.name) ?? '');
	for (const e of new Set(entriesOf(b, lookup))) tagged(e, e.type === 'feat' ? 'Feat' : e.name);
	for (const e of new Set((items ?? []).flatMap((i) => lookup(i.entryId ?? '') ?? [])))
		for (const { kind, name, text } of e.actions ?? []) out[kind].push({ name: name ?? e.name, from: name ? e.name : e.type === 'magic-item' ? 'Magic item' : 'Equipment', entryId: e.id, ...(text && { text }) });
	return out;
}
