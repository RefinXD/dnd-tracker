// An entry's structured fields as short label/value lines, for lists and the entry page.
import { ABILITIES, ABILITY_NAMES, CLASSES, PICK_GROUPS } from '../rules/data.ts';
import { armorKind } from '../rules/gear.ts';
import type { Entry, Scores } from '../rules/types.ts';
import { traitLine } from './spells.ts';
import { ACTION_KINDS, ARMOR_KINDS, FEAT_KINDS, TYPE_LABELS, WEAPON_KINDS, isItem, ordinal, signed, skillName, spellLevel, type EntryType } from './fields.ts';

interface Shown {
	type: EntryType;
	data: Omit<Entry, 'id' | 'type' | 'name'> & Record<string, unknown>;
}
type NameOf = (id: string) => string;

const abilityList = (s: Partial<Scores> | undefined, show: (n: number) => string, join = ', ') =>
	ABILITIES.filter((a) => s?.[a]).map((a) => `${ABILITY_NAMES[a]} ${show(s![a]!)}`).join(join);

const orList = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names.join(''));

function classList(classes: string[] | undefined, nameOf: NameOf): string {
	return (classes ?? [])
		.map((c) => {
			const [cls, sub] = c.split(':');
			const name = CLASSES[cls]?.name ?? cls;
			return sub ? `${name} (${nameOf(sub)})` : name;
		})
		.join(', ');
}

/** The paragraph for this name, as a species has for each trait: "Breath Weapon: Fire. When you…". All of it if there is none. */
export function partOf(text: string, name = ''): string {
	const heading = name.replace(/ \(.*\)$/, '');
	return (name && text.split('\n\n').find((p) => [`${heading}.`, `${heading}:`].some((h) => p.startsWith(h)))) || text;
}

/** "Light, armor class 11 + Dexterity", or a shield. */
function armorLine({ armor, shield }: Shown['data']): string | undefined {
	if (shield) return 'Shield, armor class +2';
	if (!armor) return undefined;
	const { base, dexCap, strength } = armor;
	const dexterity = dexCap === 0 ? '' : ` + Dexterity${dexCap === null ? '' : ` (at most ${dexCap})`}`;
	return [skillName(armorKind(armor)), `armor class ${base}${dexterity}`, strength && `needs Strength ${strength}`].filter(Boolean).join(', ');
}

/** One line under the name in a list: "Spell · 3rd level · Sorcerer, Wizard". */
export function shortLine({ type, data: d }: Shown): string {
	const parts: (string | undefined)[] = [d.featKind ? FEAT_KINDS[d.featKind] : d.group ? PICK_GROUPS[d.group][0] : TYPE_LABELS[type]];
	if (type === 'spell' && d.level !== undefined) parts.push(spellLevel(d.level));
	if ((type.endsWith('feature') || type === 'class-option') && d.level) parts.push(`level ${d.level}`);
	// Classes with the spell on their own list; ones that only get it through a subclass are on the entry page.
	const all = d.classes ?? [];
	const own = all.filter((c) => !c.includes(':'));
	const classes = [...new Set((own.length ? own : all).map((c) => CLASSES[c.split(':')[0]]?.name ?? c))];
	parts.push(classes.join(', '), d.category as string | undefined, d.rarity as string | undefined);
	if (type === 'spell') parts.push(traitLine(d));
	return parts.filter(Boolean).join(' · ');
}

export function facts({ type, data: d }: Shown, nameOf: NameOf): [string, string][] {
	const e = d.effects ?? {};
	const p = d.prereq ?? {};
	const out: [string, string | undefined | false][] = [];
	if (type === 'spell') {
		out.push(['Good for', traitLine(d)]);
		out.push(['Level', d.level === undefined ? undefined : spellLevel(d.level)], ['School', d.school as string], ['Casting time', d.castingTime as string]);
		out.push(['Range', d.range as string], ['Components', d.components as string], ['Duration', d.duration as string]);
		out.push(['Concentration', !!d.concentration && 'Yes'], ['Ritual', !!d.ritual && 'Yes']);
	} else if (d.level && type !== 'class-option') out.push(['Gained at', `${ordinal(d.level)} level`]);
	if (d.parent) out.push([type === 'lineage' ? 'Species' : 'Subclass', nameOf(d.parent)]);
	out.push([type === 'spell' ? 'Who can take it' : 'Class', classList(d.classes, nameOf)]);
	out.push(['Category', d.category as string], ['Rarity', d.rarity as string], ['Attunement', !!d.attunement && 'Required']);
	const w = d.weapon;
	out.push(['Weapon', w && [WEAPON_KINDS[w.kind], w.ranged ? 'ranged' : 'melee', ...w.properties, `mastery ${w.mastery}`].join(', ')], ['Armor', armorLine(d)]);
	out.push(['Damage', w?.damage && `${w.damage.dice} ${w.damage.type}${w.damage.twoHands ? `, or ${w.damage.twoHands} with two hands` : ''}`], ['Range', w?.range && `${w.range.join('/')} ft.`]);
	const actions = (d.ownActions as Entry['actions']) ?? d.actions ?? [];
	if (isItem(type)) {
		for (const [kind, label] of Object.entries(ACTION_KINDS))
			out.push([label, actions.filter((a) => a.kind === kind).map((a) => [a.name ?? 'Use it', a.text].filter(Boolean).join(': ')).join('\n')]);
	}
	const takes = (isItem(type) ? [] : actions).map((a) => ACTION_KINDS[a.kind].toLowerCase() + (a.name ? ` (${a.name})` : '')).join(', ');
	out.push(['Takes', takes.replace(/^\w/, (c) => c.toUpperCase())]);
	out.push(['Cost', d.cost as string], ['Weight', d.weight as string]);

	const needs = [
		abilityList(p.abilities, String, ' and '),
		abilityList(p.anyAbility, String, ' or '),
		p.minLevel && `character level ${p.minLevel}`,
		p.spellcasting && 'the ability to cast a spell',
		p.proficiency && `${p.proficiency} proficiency`,
		type === 'class-option' && d.level && `${classList(d.classes, nameOf)} level ${d.level}`,
		d.needs && nameOf(d.needs)
	];
	out.push(['Needs', needs.filter(Boolean).join('; ')], ['The DM checks', d.reminder]);

	const each = (m: Record<string, number | undefined> | undefined, label: (k: string) => string) =>
		Object.entries(m ?? {}).filter(([, n]) => n).map(([k, n]) => `${label(k)} ${signed(n!)}`);
	const bonuses = [
		e.ac && `AC ${signed(e.ac)}`,
		e.acInArmor && `AC ${signed(e.acInArmor)} while wearing armor`,
		e.mediumDexCap && `up to ${e.mediumDexCap} Dexterity in medium armor`,
		e.initiative && `initiative ${signed(e.initiative)}`,
		e.hpPerLevel && `hit points ${signed(e.hpPerLevel)} per level`,
		e.speed && `speed ${signed(e.speed)} ft.`,
		...each(e.saves, (k) => `${ABILITY_NAMES[k as keyof Scores]} saves`),
		...each(e.skills, skillName),
		...each(e.passive, (k) => `passive ${skillName(k)}`)
	];
	if (e.initiativeProficiency) bonuses.push('initiative + proficiency bonus');
	if (e.unarmoredAbility) bonuses.push(`AC 10 + Dexterity + ${ABILITY_NAMES[e.unarmoredAbility]} without armor`);
	if (e.savant) bonuses.push('free spells for the spellbook');
	if (d.repeatable) out.push(['Can be taken again', 'Yes']);
	if (type === 'background') {
		out.push(['Ability bonuses', `+2 and +1, or +1 to three: ${d.abilityOptions ? d.abilityOptions.map((a) => ABILITY_NAMES[a]).join(', ') : 'any scores'}`]);
		const f = d.originFeat;
		out.push(['Origin feat', f ? `${nameOf(f.id)}${f.spellList ? ` (${CLASSES[f.spellList]?.name ?? f.spellList})` : ''}` : "The player's choice"]);
	}
	if (d.originFeats) out.push(['Origin feats', `${d.originFeats}, the player's choice`]);
	if (d.raises) out.push(['Raises', `${orList(d.raises.map((a) => ABILITY_NAMES[a]))} by 1`]);
	if (d.saveFromRaise) out.push(['Saving throws', 'Proficiency with the raised score']);
	if (d.expertiseChoice) out.push(['Expertise', `${d.expertiseChoice.count} skill${d.expertiseChoice.count === 1 ? '' : 's'} they are proficient in`]);
	if (d.skillOrExpertise) out.push(['Skill', `${orList(d.skillOrExpertise.map(skillName))}, or expertise in it if already proficient`]);
	if (d.spellChoice) {
		const { count, level, schools, ritual } = d.spellChoice;
		const what = [schools && orList(schools), ritual && 'ritual', count === 1 ? 'spell' : 'spells', `of ${spellLevel(level)}`].filter(Boolean).join(' ');
		out.push(['Spell picks', count === 'proficiency' ? `As many ${what} as the proficiency bonus` : `${count} ${what}`]);
	}
	if (d.weaponMastery) out.push(['Weapon mastery', '1 more']);
	if (d.asks) out.push(['The player also fills in', d.asks]);
	if (d.skillChoice) out.push(['Skill picks', `${d.skillChoice.count} from ${d.skillChoice.from?.map(skillName).join(', ') ?? 'any skill'}${d.skillChoice.orTool ? ', or tools' : ''}`]);
	const byLevel = new Map<number, string[]>();
	for (const s of d.spells ?? []) byLevel.set(s.level, [...(byLevel.get(s.level) ?? []), nameOf(s.spellId)]);
	out.push(['Always prepared', [...byLevel].map(([level, names]) => `level ${level}: ${names.join(', ')}`).join('; ')]);
	const proficiencies = [...(e.saveProficiencies ?? []).map((a) => `${ABILITY_NAMES[a]} saves`), ...(e.skillProficiencies ?? []).map(skillName), ...(e.training ?? []).map((k) => ARMOR_KINDS[k].toLowerCase()), ...(e.martial ? ['martial weapons'] : [])];
	out.push(['Speed', d.speed !== undefined && `${d.speed} ft.`]);
	out.push(['Ability scores', abilityList(e.abilities, signed)]);
	out.push(['Bonuses', bonuses.filter(Boolean).join(', ')], ['Proficiencies', proficiencies.join(', ')]);
	out.push(['Spellcasting', e.caster === 'third' && `One third of class level, using ${e.castAbility ? ABILITY_NAMES[e.castAbility] : 'no set ability'}`]);
	return out.filter((x): x is [string, string] => !!x[1]);
}
