// The rules checker. Returns every problem it finds; an empty list means the build is legal.
import { casterOf, finalScores, maxSpellLevel, skillProficiencies, totalLevel } from './calc.ts';
import { ABILITIES, ABILITY_NAMES, CLASSES, POINT_BUY_COST, SKILLS, STANDARD_ARRAY } from './data.ts';
import type { Build, Entry, Issue, Lookup, Scores } from './types.ts';

export interface CheckOptions {
	multiclassing: boolean;
	feats: boolean;
	customOrigin: boolean;
}

export const DEFAULT_OPTIONS: CheckOptions = { multiclassing: true, feats: true, customOrigin: true };

const sum = (o: Partial<Scores>) => ABILITIES.reduce((n, a) => n + (o[a] ?? 0), 0);
const sortedValues = (o: Partial<Scores>) => ABILITIES.map((a) => o[a] ?? 0).filter((v) => v).sort();

function meets(scores: Scores, need: Partial<Scores>) {
	return ABILITIES.every((a) => need[a] === undefined || scores[a] >= need[a]!);
}

/** Multiclass prerequisite for a class: each group passes if any score in it is met. */
function meetsMulticlass(classId: string, scores: Scores) {
	return (CLASSES[classId]?.multiclass ?? []).every((group) =>
		ABILITIES.some((a) => group[a] !== undefined && scores[a] >= group[a]!)
	);
}

function describeNeed(groups: Partial<Scores>[]) {
	return groups
		.map((g) => ABILITIES.filter((a) => g[a] !== undefined).map((a) => `${ABILITY_NAMES[a]} ${g[a]}`).join(' or '))
		.join(' and ');
}

/** Errors block submission; warnings are shown to the DM in the approval view. */
export const blocking = (issues: Issue[]) => issues.filter((i) => i.severity !== 'warning');

export function checkBuild(b: Build, lookup: Lookup, opts: CheckOptions = DEFAULT_OPTIONS): Issue[] {
	const issues: Issue[] = [];
	const add = (code: string, message: string, path?: string, severity: Issue['severity'] = 'error') =>
		issues.push({ code, message, path, severity });

	// Ability generation
	const base = b.baseScores;
	if (b.abilityMethod === 'point-buy') {
		let cost = 0;
		for (const a of ABILITIES) {
			if (!(base[a] in POINT_BUY_COST)) add('point-buy-range', `${ABILITY_NAMES[a]} must be 8 to 15 before racial bonuses.`, `baseScores.${a}`);
			else cost += POINT_BUY_COST[base[a]];
		}
		if (cost > 27) add('point-buy-cost', `Point buy uses ${cost} points; the limit is 27.`, 'baseScores');
	}
	if (b.abilityMethod === 'standard-array') {
		const got = ABILITIES.map((a) => base[a]).sort((x, y) => y - x);
		if (got.join() !== STANDARD_ARRAY.join()) add('standard-array', 'Scores must be 15, 14, 13, 12, 10 and 8, once each.', 'baseScores');
	}
	if (b.abilityMethod === 'rolled') {
		for (const a of ABILITIES)
			if (base[a] < 3 || base[a] > 18) add('rolled-range', `${ABILITY_NAMES[a]} must be 3 to 18 before racial bonuses.`, `baseScores.${a}`);
	}

	// Race
	const race = lookup(b.raceId);
	if (!race) add('unknown-race', `Race "${b.raceId}" is not in the content library.`, 'raceId');
	const sub = b.subraceId ? lookup(b.subraceId) : undefined;
	if (b.subraceId && !sub) add('unknown-subrace', `Subrace "${b.subraceId}" is not in the content library.`, 'subraceId');
	if (sub?.parent && race && sub.parent !== race.id) add('subrace-race', `${sub.name} is not a ${race.name} subrace.`, 'subraceId');
	if (race) {
		const expected: Partial<Scores> = { ...race.effects?.abilityBonuses };
		for (const a of ABILITIES) if (sub?.effects?.abilityBonuses?.[a]) expected[a] = (expected[a] ?? 0) + sub.effects.abilityBonuses[a]!;
		if (b.customOrigin) {
			if (!opts.customOrigin) add('custom-origin-off', 'Custom origin is turned off for this campaign.', 'customOrigin');
			else if (sortedValues(expected).join() !== sortedValues(b.racialBonuses).join())
				add('racial-bonuses', 'With custom origin, the racial bonuses can move but must keep the same values.', 'racialBonuses');
		} else if (ABILITIES.some((a) => (expected[a] ?? 0) !== (b.racialBonuses[a] ?? 0))) {
			add('racial-bonuses', `Racial bonuses do not match ${race.name}${sub ? ` (${sub.name})` : ''}.`, 'racialBonuses');
		}
	}
	if (!lookup(b.backgroundId)) add('unknown-background', `Background "${b.backgroundId}" is not in the content library.`, 'backgroundId');

	// Classes and levels
	const level = totalLevel(b);
	if (b.classes.length === 0) add('no-class', 'A character needs at least one class.', 'classes');
	if (level > 20) add('level-cap', `Total level is ${level}; the maximum is 20.`, 'classes');
	const ids = b.classes.map((c) => c.classId);
	if (new Set(ids).size !== ids.length) add('duplicate-class', 'Each class may appear only once.', 'classes');

	const scores = finalScores(b, lookup);
	if (b.classes.length > 1) {
		if (!opts.multiclassing) add('multiclass-off', 'Multiclassing is turned off for this campaign.', 'classes');
		// PHB: the prerequisites apply to the starting class and every class added.
		for (const c of b.classes) {
			const rules = CLASSES[c.classId];
			if (rules && !meetsMulticlass(c.classId, scores))
				add('multiclass-prereq', `Multiclassing with ${rules.name} needs ${describeNeed(rules.multiclass)}.`, `classes.${c.classId}`);
		}
	}

	for (const c of b.classes) {
		const rules = CLASSES[c.classId];
		if (!rules) {
			add('unknown-class', `Class "${c.classId}" is not supported.`, `classes.${c.classId}`);
			continue;
		}
		if (c.level < 1) add('class-level', `${rules.name} level must be at least 1.`, `classes.${c.classId}`);
		if (c.level >= rules.subclassLevel && !c.subclassId)
			add('subclass-missing', `${rules.name} picks a subclass at level ${rules.subclassLevel}.`, `classes.${c.classId}.subclassId`);
		if (c.level < rules.subclassLevel && c.subclassId)
			add('subclass-early', `${rules.name} cannot pick a subclass before level ${rules.subclassLevel}.`, `classes.${c.classId}.subclassId`);
		if (c.subclassId) {
			const s = lookup(c.subclassId);
			if (!s || s.type !== 'subclass') add('unknown-subclass', `Subclass "${c.subclassId}" is not in the content library.`, `classes.${c.classId}.subclassId`);
			else if (s.classes && !s.classes.includes(c.classId)) add('subclass-class', `${s.name} is not a ${rules.name} subclass.`, `classes.${c.classId}.subclassId`);
		}

		// One ASI-or-feat choice per ASI level reached.
		for (const at of rules.asiLevels.filter((l) => l <= c.level)) {
			const made = b.choices.filter((x) => x.classId === c.classId && x.classLevel === at);
			if (made.length === 0) add('asi-missing', `${rules.name} ${at}: choose an ability score increase or a feat.`, `choices.${c.classId}.${at}`);
			if (made.length > 1) add('asi-duplicate', `${rules.name} ${at}: only one choice is allowed.`, `choices.${c.classId}.${at}`);
		}
	}

	// Choices
	const featIds = new Set<string>();
	b.choices.forEach((x, i) => {
		const rules = CLASSES[x.classId];
		const cl = b.classes.find((c) => c.classId === x.classId);
		if (!rules || !cl || !rules.asiLevels.includes(x.classLevel) || x.classLevel > cl.level) {
			add('choice-level', `No ability score increase at ${rules?.name ?? x.classId} ${x.classLevel}.`, `choices.${i}`);
			return;
		}
		if (x.kind === 'asi') {
			const vals = sortedValues(x.asi ?? {});
			if (!(vals.join() === '2' || vals.join() === '1,1'))
				add('asi-shape', 'An ability score increase is +2 to one score or +1 to two.', `choices.${i}`);
		}
		if (x.kind === 'feat') {
			if (!opts.feats) add('feats-off', 'Feats are turned off for this campaign.', `choices.${i}`);
			const feat = x.featId ? lookup(x.featId) : undefined;
			if (!feat || feat.type !== 'feat') {
				add('unknown-feat', `Feat "${x.featId ?? ''}" is not in the content library.`, `choices.${i}`);
				return;
			}
			if (featIds.has(feat.id)) add('feat-repeat', `${feat.name} is already taken.`, `choices.${i}`);
			featIds.add(feat.id);
			if (sum(x.asi ?? {}) > 1) add('half-feat', `${feat.name} can add at most +1 to one score.`, `choices.${i}`);
			for (const pr of featPrereqProblems(feat, b, scores, lookup))
				add(pr.warning ? 'feat-prereq-confirm' : 'feat-prereq', `${feat.name}: ${pr.message}`, `choices.${i}`, pr.warning ? 'warning' : 'error');
		}
	});

	for (const a of ABILITIES)
		if (scores[a] > 20) add('score-cap', `${ABILITY_NAMES[a]} is ${scores[a]}; increases cannot raise a score above 20.`, `scores.${a}`);

	// Skills
	for (const s of b.skills) if (!(s in SKILLS)) add('unknown-skill', `"${s}" is not a skill.`, 'skills');
	const known = skillProficiencies(b, lookup);
	for (const s of b.expertise) if (!known.has(s)) add('expertise-without-proficiency', `Expertise in ${s} needs proficiency in it first.`, 'expertise');

	// Spells
	const seen = new Set<string>();
	b.spells.forEach((p, i) => {
		const cl = b.classes.find((c) => c.classId === p.classId);
		const spell = lookup(p.spellId);
		if (!cl) return add('spell-class', `Spell listed under ${p.classId}, which the character does not have.`, `spells.${i}`);
		if (!spell || spell.type !== 'spell') return add('unknown-spell', `Spell "${p.spellId}" is not in the content library.`, `spells.${i}`);
		const key = `${p.classId}/${p.spellId}`;
		if (seen.has(key)) add('spell-repeat', `${spell.name} is listed twice for ${CLASSES[p.classId]?.name}.`, `spells.${i}`);
		seen.add(key);
		const lists = spell.classes ?? [];
		const onList = lists.includes(p.classId) || (cl.subclassId !== undefined && lists.includes(`${p.classId}:${cl.subclassId}`));
		if (!onList) add('spell-list', `${spell.name} is not on the ${CLASSES[p.classId]?.name ?? p.classId} spell list.`, `spells.${i}`);
		const kind = casterOf(cl.classId, cl.subclassId, lookup).kind;
		const max = maxSpellLevel(kind, cl.level);
		if (kind === 'none') add('not-a-caster', `${CLASSES[p.classId]?.name ?? p.classId} at level ${cl.level} cannot cast spells.`, `spells.${i}`);
		else if ((spell.level ?? 0) > max)
			add('spell-level', `${spell.name} is level ${spell.level}; ${CLASSES[p.classId]?.name} ${cl.level} can cast up to level ${max}.`, `spells.${i}`);
	});

	return issues;
}

export function featPrereqProblems(feat: Entry, b: Build, scores: Scores, lookup: Lookup): { message: string; warning?: boolean }[] {
	const p = feat.prereq;
	if (!p) return [];
	const out: { message: string; warning?: boolean }[] = [];
	if (p.abilities && !meets(scores, p.abilities))
		out.push({ message: `needs ${ABILITIES.filter((a) => p.abilities![a]).map((a) => `${ABILITY_NAMES[a]} ${p.abilities![a]}`).join(' and ')}` });
	if (p.anyAbility && !ABILITIES.some((a) => p.anyAbility![a] !== undefined && scores[a] >= p.anyAbility![a]!))
		out.push({ message: `needs ${ABILITIES.filter((a) => p.anyAbility![a]).map((a) => `${ABILITY_NAMES[a]} ${p.anyAbility![a]}`).join(' or ')}` });
	if (p.minLevel && totalLevel(b) < p.minLevel) out.push({ message: `needs character level ${p.minLevel}` });
	if (p.spellcasting && !b.classes.some((c) => casterOf(c.classId, c.subclassId, lookup).kind !== 'none'))
		out.push({ message: 'needs the ability to cast at least one spell' });
	if (p.proficiency) out.push({ message: `needs ${p.proficiency} proficiency (DM to confirm)`, warning: true });
	return out;
}
