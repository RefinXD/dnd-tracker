// Derived numbers. Pure functions of a Build plus the content lookup.
import { ABILITIES, ABILITY_NAMES, CLASSES, FULL_SLOTS, MAGIC_INITIATE, ORDER_SKILLS, ORDER_TRAINING, PACT_SLOTS, SKILLS } from './data.ts';
import { optionKey } from './lookup.ts';
import type { Ability, ArmorKind, Build, CasterKind, Effects, Entry, Lookup, Scores, Worn } from './types.ts';

export const mod = (score: number) => Math.floor((score - 10) / 2);
export const totalLevel = (b: Build) => b.classes.reduce((n, c) => n + c.level, 0);
export const proficiencyBonus = (level: number) => 2 + Math.floor((Math.max(1, level) - 1) / 4);

/** The library entries this build uses, apart from spells: species, lineage, background, subclasses and feats. */
export function entriesOf(b: Build, lookup: Lookup): Entry[] {
	const ids = [b.speciesId, b.lineageId, b.backgroundId, ...b.classes.map((c) => c.subclassId), ...b.feats.map((f) => f.featId)];
	return ids.flatMap((id) => (id && lookup(id)) || []);
}

export const entryEffects = (b: Build, lookup: Lookup): Effects[] => entriesOf(b, lookup).flatMap((e) => e.effects ?? []);

/** Skills the player chose plus those an entry grants. Only a `skillOrExpertise` pick is left out: it depends on these. */
export const skillsExceptFeatSkill = (b: Build, lookup: Lookup): Set<string> =>
	new Set([...b.skills, ...entryEffects(b, lookup).flatMap((e) => e.skillProficiencies ?? [])]);

export const skillProficiencies = (b: Build, lookup: Lookup): Set<string> =>
	new Set([...skillsExceptFeatSkill(b, lookup), ...b.feats.flatMap((f) => f.skill ?? [])]);

/** Skills with expertise: chosen, or picked inside a feat when something else already gives the proficiency. */
export function expertSkills(b: Build, lookup: Lookup): Set<string> {
	const known = skillsExceptFeatSkill(b, lookup);
	const expert = new Set(b.expertise);
	for (const { skill } of b.feats) {
		if (!skill) continue;
		if (known.has(skill)) expert.add(skill);
		known.add(skill);
	}
	return expert;
}

const total = (effects: Effects[], pick: (e: Effects) => number | undefined) => effects.reduce((n, e) => n + (pick(e) ?? 0), 0);

/** Ability scores after the background's bonuses and feat increases, before what a class adds at level 20. */
export function raisedScores(b: Build, lookup: Lookup): Scores {
	const s = { ...b.baseScores };
	for (const a of ABILITIES) {
		s[a] += b.backgroundBonuses[a] ?? 0;
		for (const f of b.feats) s[a] += (f.asi?.[a] ?? 0) + (lookup(f.featId)?.effects?.abilities?.[a] ?? 0);
	}
	return s;
}

/** The scores on the sheet. An increase that goes too high still counts: the checker reports it. */
export function finalScores(b: Build, lookup: Lookup): Scores {
	const s = raisedScores(b, lookup);
	for (const { classId, level } of b.classes) {
		const capstone = level >= 20 ? CLASSES[classId]?.capstone : undefined;
		if (capstone) for (const a of ABILITIES) s[a] = Math.max(s[a], Math.min(capstone.max, s[a] + (capstone.by[a] ?? 0)));
	}
	return s;
}

/** How a class casts for this character: the class itself, or a third-caster subclass. */
export function casterOf(classId: string, subclassId: string | undefined, lookup: Lookup): { kind: CasterKind; ability?: Ability } {
	const rules = CLASSES[classId];
	if (rules && rules.caster !== 'none') return { kind: rules.caster, ability: rules.castAbility };
	const sub = subclassId ? lookup(subclassId) : undefined;
	if (sub?.effects?.caster) return { kind: sub.effects.caster, ability: sub.effects.castAbility };
	return { kind: 'none' };
}

/** Effective caster level of one class when it is the only spellcasting class (rounds up). */
function soloCasterLevel(kind: CasterKind, level: number): number {
	if (kind === 'full') return level;
	if (kind === 'half') return Math.ceil(level / 2);
	if (kind === 'third') return level >= 3 ? Math.ceil(level / 3) : 0;
	return 0;
}

export interface Slots {
	slots: number[]; // index 0 = 1st-level slots
	pact?: { count: number; level: number };
	casterLevel: number;
}

export function spellSlots(b: Build, lookup: Lookup): Slots {
	const casters = b.classes
		.map((c) => ({ c, k: casterOf(c.classId, c.subclassId, lookup).kind }))
		.filter((x) => x.k !== 'none' && x.k !== 'pact');
	let casterLevel = 0;
	if (casters.length === 1) {
		casterLevel = soloCasterLevel(casters[0].k, casters[0].c.level);
	} else {
		for (const { c, k } of casters) {
			if (k === 'full') casterLevel += c.level;
			if (k === 'half') casterLevel += Math.ceil(c.level / 2);
			if (k === 'third') casterLevel += Math.floor(c.level / 3);
		}
	}
	const warlock = b.classes.find((c) => casterOf(c.classId, c.subclassId, lookup).kind === 'pact');
	const pactRow = warlock ? PACT_SLOTS[Math.min(20, warlock.level) - 1] : undefined;
	return {
		slots: casterLevel > 0 ? [...FULL_SLOTS[Math.min(20, casterLevel) - 1]] : [],
		pact: pactRow ? { count: pactRow[0], level: pactRow[1] } : undefined,
		casterLevel
	};
}

/** Highest spell level a class can learn or prepare, judged by that class alone. */
export function maxSpellLevel(kind: CasterKind, classLevel: number): number {
	if (kind === 'full') return Math.min(9, Math.ceil(classLevel / 2));
	if (kind === 'pact') return Math.min(5, Math.ceil(classLevel / 2));
	if (kind === 'half') return Math.min(5, Math.ceil(classLevel / 4));
	if (kind === 'third') return classLevel >= 3 ? Math.min(4, Math.ceil(classLevel / 6)) : 0;
	return 0;
}

export function maxHp(b: Build, scores: Scores, lookup: Lookup): number {
	const con = mod(scores.con);
	const subclass = (id?: string) => (id && lookup(id)?.effects?.hpPerLevel) || 0; // counts its own class's levels only
	const perLevel = (b.bonuses?.hpPerLevel ?? 0) + total(entryEffects(b, lookup), (e) => e.hpPerLevel) - b.classes.reduce((n, c) => n + subclass(c.subclassId), 0);
	let hp = 0;
	let first = true;
	for (const c of b.classes) {
		const die = CLASSES[c.classId]?.hitDie ?? 8;
		for (let i = 0; i < c.level; i++) {
			const roll = b.hpMethod === 'rolled' ? c.hpRolls?.[i] : undefined;
			const gain = first ? die : (roll ?? die / 2 + 1);
			first = false;
			hp += Math.max(1, gain + con) + perLevel + subclass(c.subclassId);
		}
	}
	return hp;
}

export interface Sheet {
	level: number;
	proficiency: number;
	scores: Scores;
	mods: Scores;
	saves: Record<Ability, { bonus: number; proficient: boolean }>;
	skills: Record<string, { bonus: number; proficient: boolean; expertise: boolean; half: boolean; ability: Ability }>;
	passive: { perception: number; insight: number; investigation: number };
	initiative: number;
	speed?: number; // left out when the species has no speed recorded
	hp: number;
	ac: number;
	casting: { classId: string; ability: Ability; saveDc: number; attack: number; maxSpellLevel: number }[];
	slots: Slots;
}

export function trainedArmor(b: Build, lookup: Lookup): Set<ArmorKind> {
	return new Set([
		...b.classes.flatMap((c, i) => CLASSES[c.classId]?.[i ? 'multiclassArmor' : 'armor'] ?? []),
		...b.options.flatMap((o) => ORDER_TRAINING[o.name] ?? []),
		...entryEffects(b, lookup).flatMap((e) => e.training ?? [])
	]);
}

/** The abilities this character can add to armor class while wearing no armor. Only one of them counts. */
function unarmoredAbilities(b: Build, lookup: Lookup): Ability[] {
	return b.classes.flatMap((c) => {
		const own = CLASSES[c.classId]?.unarmored;
		const sub = c.subclassId ? lookup(c.subclassId)?.effects?.unarmoredAbility : undefined;
		return [...(own && (own.shield || !b.shield) ? [own.ability] : []), ...(sub ? [sub] : [])];
	});
}

export const modsOf = (scores: Scores) => Object.fromEntries(ABILITIES.map((a) => [a, mod(scores[a])])) as Scores;

export interface AcPart {
	what: string;
	n: number;
	plus?: number; // the bonus of the armor or shield itself
}

/** What armor class is made of. All the numbers together are the armor class. */
export function acParts(b: Worn, mods: Scores, lookup: Lookup): AcPart[] {
	const entries = entriesOf(b, lookup);
	const parts: AcPart[] = [];
	if (b.armor) {
		const { base, dexCap } = b.armor;
		parts.push({ what: b.armorName ?? 'armor', n: base, plus: b.armorBonus });
		const most = dexCap && Math.max(dexCap, ...entries.map((e) => e.effects?.mediumDexCap ?? 0));
		if (dexCap !== 0) parts.push({ what: ABILITY_NAMES.dex, n: Math.min(most ?? Infinity, mods.dex) }); // heavy armor ignores low Dexterity too
	} else {
		const best = unarmoredAbilities(b, lookup).sort((x, y) => mods[y] - mods[x])[0];
		parts.push({ what: 'no armor', n: 10 }, { what: ABILITY_NAMES.dex, n: mods.dex });
		if (best) parts.push({ what: ABILITY_NAMES[best], n: Math.max(0, mods[best]) });
	}
	if (b.shield && trainedArmor(b, lookup).has('shield')) parts.push({ what: 'shield', n: 2, plus: b.shieldBonus });
	for (const { name, effects } of entries) parts.push({ what: name, n: (effects?.ac ?? 0) + (b.armor ? (effects?.acInArmor ?? 0) : 0) });
	parts.push({ what: 'other bonus', n: b.bonuses?.ac ?? 0 });
	return parts.filter((p) => p.n || p.plus);
}

export interface Granted {
	spellId: string;
	by: string; // what grants it, by name
	classId?: string; // set when the class or its subclass grants it, so it uses that class's spellcasting
}

/** Spells that are always prepared and never count towards a class's number. */
export function grantedSpells(b: Build, lookup: Lookup): Granted[] {
	const out: Granted[] = [];
	const add = (g: Granted) => out.some((x) => x.spellId === g.spellId && x.classId === g.classId) || out.push(g);
	for (const c of b.classes) {
		const sub = c.subclassId ? lookup(c.subclassId) : undefined;
		for (const s of CLASSES[c.classId]?.spells ?? []) if (s.level <= c.level) add({ spellId: s.spellId, by: CLASSES[c.classId].name, classId: c.classId });
		for (const s of sub?.spells ?? []) if (s.level <= c.level) add({ spellId: s.spellId, by: sub!.name, classId: c.classId });
	}
	const level = totalLevel(b);
	const subclasses = new Set(b.classes.map((c) => c.subclassId));
	for (const e of entriesOf(b, lookup).filter((x) => !subclasses.has(x.id)))
		for (const s of e.spells ?? []) {
			const swapped = s.swap && b.spells.some((p) => p.grantedBy === e.id && lookup(p.spellId)?.level === 0);
			if (s.level <= level && !swapped) add({ spellId: s.spellId, by: e.name });
		}
	return out;
}

/** The entries and options this character has, by id and by name, as `grantedBy` can hold them. Class features aren't in it, and the id of Magic Initiate only counts with its list. */
export function givers(b: Build, lookup: Lookup): Set<string> {
	const ids = [b.speciesId, b.lineageId, b.backgroundId, ...b.classes.map((c) => c.subclassId), ...b.feats.map((f) => f.featId)].filter((id) => id !== undefined);
	const lists = b.feats.flatMap((f) => (f.featId === MAGIC_INITIATE && f.spellList ? [`${MAGIC_INITIATE}:${f.spellList}`] : []));
	const options = b.options.flatMap((o) => [o.name, lookup(optionKey(o.group, o.name))?.name ?? o.name]);
	return new Set([...ids.filter((id) => id !== MAGIC_INITIATE), ...lists, ...ids.flatMap((id) => lookup(id)?.name ?? []), ...options]);
}

/** The numbers on the sheet. Give it the build as `wear` returns it, or armor class and speed go by the import. */
export function computeSheet(b: Worn, lookup: Lookup): Sheet {
	const level = totalLevel(b);
	const prof = proficiencyBonus(level);
	const scores = finalScores(b, lookup);
	const mods = modsOf(scores);

	const effects = entryEffects(b, lookup);

	const raisedSaves = b.feats.filter((f) => lookup(f.featId)?.saveFromRaise).flatMap((f) => ABILITIES.filter((a) => f.asi?.[a]));
	const laterSaves = b.classes.flatMap(({ classId, level }) => {
		const later = CLASSES[classId]?.laterSaves;
		return later && level >= later.level ? later.saves : [];
	});
	const saveProf = new Set<Ability>([...(CLASSES[b.classes[0]?.classId]?.saves ?? []), ...laterSaves, ...effects.flatMap((e) => e.saveProficiencies ?? []), ...raisedSaves]);
	const saves = Object.fromEntries(
		ABILITIES.map((a) => {
			const p = saveProf.has(a);
			return [a, { bonus: mods[a] + (p ? prof : 0) + (b.bonuses?.saves?.[a] ?? 0) + total(effects, (x) => x.saves?.[a]), proficient: p }];
		})
	) as Sheet['saves'];

	const known = skillProficiencies(b, lookup);
	const expert = expertSkills(b, lookup);
	const jack = b.classes.some((c) => c.classId === 'bard' && c.level >= 2); // Jack of All Trades
	const orders = b.options.flatMap((o) => ORDER_SKILLS[o.name] ?? []);
	const skills: Sheet['skills'] = {};
	for (const [skill, ability] of Object.entries(SKILLS)) {
		const p = known.has(skill);
		const e = p && expert.has(skill);
		const half = !p && jack;
		const fromProf = e ? prof * 2 : p ? prof : half ? Math.floor(prof / 2) : 0;
		const fromOrder = orders.includes(skill) ? Math.max(1, mods.wis) : 0;
		skills[skill] = { bonus: mods[ability] + fromProf + fromOrder + total(effects, (x) => x.skills?.[skill]), proficient: p, expertise: e, half, ability };
	}
	const pb = b.bonuses?.passive ?? {};
	const passiveBonus = (k: keyof typeof pb) => (pb[k] ?? 0) + total(effects, (x) => x.passive?.[k]);
	const passive = {
		perception: 10 + skills.perception.bonus + passiveBonus('perception'),
		insight: 10 + skills.insight.bonus + passiveBonus('insight'),
		investigation: 10 + skills.investigation.bonus + passiveBonus('investigation')
	};

	const baseSpeed = lookup(b.speciesId)?.speed;
	const classSpeed = b.classes.reduce((n, c) => {
		const s = CLASSES[c.classId]?.speed;
		const stopped = s?.needs === 'no-armor' ? b.armor || b.shield : b.armor?.dexCap === 0;
		return n + (s && !stopped ? (s.bonus[c.level - 1] ?? 0) : 0);
	}, 0);
	const tooHeavy = scores.str < (b.armor?.strength ?? 0) ? 10 : 0;

	const casting = b.classes.flatMap((c) => {
		const k = casterOf(c.classId, c.subclassId, lookup);
		if (k.kind === 'none' || !k.ability) return [];
		const m = mods[k.ability];
		return [{ classId: c.classId, ability: k.ability, saveDc: 8 + prof + m, attack: prof + m, maxSpellLevel: maxSpellLevel(k.kind, c.level) }];
	});

	return {
		level,
		proficiency: prof,
		scores,
		mods,
		saves,
		skills,
		passive,
		initiative: mods.dex + (effects.some((x) => x.initiativeProficiency) ? prof : 0) + (b.bonuses?.initiative ?? 0) + total(effects, (x) => x.initiative),
		speed: baseSpeed === undefined ? undefined : baseSpeed + classSpeed - tooHeavy + total(effects, (x) => x.speed),
		hp: maxHp(b, scores, lookup),
		ac: acParts(b, mods, lookup).reduce((n, p) => n + p.n + (p.plus ?? 0), 0),
		casting,
		slots: spellSlots(b, lookup)
	};
}
