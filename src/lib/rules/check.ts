// The rules checker (2024 rules). Returns everything it finds: broken rules, and choices nobody has made yet
// (`missing`). An empty list means the build is legal and complete.
import { casterOf, entriesOf, finalScores, maxSpellLevel, proficiencyBonus, skillProficiencies, skillsExceptFeatSkill, totalLevel } from './calc.ts';
import { ABILITIES, ABILITY_NAMES, ASI_FEAT, CLASSES, FIXED_OPTIONS, MAGIC_INITIATE, MAGIC_INITIATE_LISTS, PICK_GROUPS, POINT_BUY_COST, SKILLS, STANDARD_ARRAY, SUBCLASS_LEVEL, canMaster } from './data.ts';
import { optionKey } from './lookup.ts';
import type { Ability, Build, Entry, FeatPick, Issue, Lookup, Scores } from './types.ts';

export interface CheckOptions {
	multiclassing: boolean;
}

export const DEFAULT_OPTIONS: CheckOptions = { multiclassing: true };

const sortedValues = (o: Partial<Scores>) => ABILITIES.map((a) => o[a] ?? 0).filter((v) => v).sort().join();
const skillName = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const orList = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names.join(''));

const meets = (scores: Scores, need: Partial<Scores>) => ABILITIES.every((a) => need[a] === undefined || scores[a] >= need[a]!);

/** Multiclass prerequisite for a class: each group passes if any score in it is met. */
const meetsMulticlass = (classId: string, scores: Scores) =>
	(CLASSES[classId]?.multiclass ?? []).every((group) => ABILITIES.some((a) => group[a] !== undefined && scores[a] >= group[a]!));

const describeNeed = (groups: Partial<Scores>[]) =>
	groups.map((g) => ABILITIES.filter((a) => g[a] !== undefined).map((a) => `${ABILITY_NAMES[a]} ${g[a]}`).join(' or ')).join(' and ');

/** Broken rules that the DM hasn't allowed. Warnings and missing choices don't count. */
export const problems = (issues: Issue[]) => issues.filter((i) => i.severity !== 'warning' && !i.missing && !i.allowed);
/** Choices that still have to be made. */
export const toSettle = (issues: Issue[]) => issues.filter((i) => i.missing && !i.allowed);

interface Slot {
	label: string;
	from?: string[]; // missing = anything
	optional?: boolean; // fine to leave empty
}

/**
 * Shares the chosen items out over the slots so that as many as possible fit (bipartite matching), so nobody has to
 * say which pick came from where.
 */
function assign(chosen: string[], slots: Slot[]): { unplaced: string[]; open: Slot[]; spare: Slot[] } {
	const ordered = [...slots.filter((s) => !s.optional), ...slots.filter((s) => s.optional)];
	const holder: (string | undefined)[] = ordered.map(() => undefined);
	const place = (item: string, tried: Set<number>): boolean =>
		ordered.some((slot, i) => {
			if (tried.has(i) || (slot.from && !slot.from.includes(item))) return false;
			tried.add(i);
			if (holder[i] !== undefined && !place(holder[i]!, tried)) return false;
			holder[i] = item;
			return true;
		});
	return { unplaced: chosen.filter((c) => !place(c, new Set())), open: ordered.filter((s, i) => holder[i] === undefined && !s.optional), spare: ordered.filter((s, i) => holder[i] === undefined && s.optional) };
}

const slotsFor = (label: string, pick: { count: number; from?: string[] } | undefined, optional = false): Slot[] =>
	Array.from({ length: pick?.count ?? 0 }, () => ({ label, from: pick!.from, optional }));

/** "Choose 1 more skill for Wizard: Arcana, History or Insight." for each kind of slot still open. */
function openMessages(open: Slot[], what: string, taken: Set<string>): string[] {
	const groups = new Map<string, Slot[]>();
	for (const s of open) {
		const key = `${s.label}|${s.from?.join() ?? ''}`;
		groups.set(key, [...(groups.get(key) ?? []), s]);
	}
	return [...groups.values()].map(([s, ...rest]) => {
		const names = s.from?.filter((x) => !taken.has(x)).map(skillName);
		const list = names ? `: ${orList(names)}` : '';
		return `Choose ${rest.length + 1} more ${what}${rest.length ? 's' : ''} for ${s.label}${list}.`;
	});
}

/** What is wrong with the starting scores for this method, and what they cost in points. */
export function methodProblems(base: Scores, method: Build['abilityMethod']): { found: { code: string; message: string; path: string }[]; cost: number } {
	const found: { code: string; message: string; path: string }[] = [];
	let cost = 0;
	if (method === 'point-buy') {
		for (const a of ABILITIES) {
			if (!(base[a] in POINT_BUY_COST)) found.push({ code: 'point-buy-range', message: `${ABILITY_NAMES[a]} must be 8 to 15 before bonuses.`, path: `baseScores.${a}` });
			else cost += POINT_BUY_COST[base[a]];
		}
		if (cost > 27) found.push({ code: 'point-buy-cost', message: `Point buy uses ${cost} points; the limit is 27.`, path: 'baseScores' });
	}
	if (method === 'standard-array') {
		const got = ABILITIES.map((a) => base[a]).sort((x, y) => y - x);
		if (got.join() !== STANDARD_ARRAY.join()) found.push({ code: 'standard-array', message: 'Scores must be 15, 14, 13, 12, 10 and 8, once each.', path: 'baseScores' });
	}
	if (method === 'rolled') {
		for (const a of ABILITIES) if (base[a] < 3 || base[a] > 18) found.push({ code: 'rolled-range', message: `${ABILITY_NAMES[a]} must be 3 to 18 before bonuses.`, path: `baseScores.${a}` });
	}
	return { found, cost };
}

/** Every way a background's bonuses can go: +2 and +1, or +1 to three. */
export function bonusSplits(among: Ability[] = ABILITIES): Partial<Scores>[] {
	const pairs = among.flatMap((x) => among.filter((y) => y !== x).map((y) => ({ [x]: 2, [y]: 1 })));
	const threes = among.flatMap((x, i) => among.slice(i + 1).flatMap((y, k) => among.slice(i + k + 2).map((z) => ({ [x]: 1, [y]: 1, [z]: 1 }))));
	return [...pairs, ...threes];
}

/** The chosen skills shared out over every pick: those that fit nowhere, and the picks still open (`spare`: may stay empty). */
export function skillPicks(b: Build, lookup: Lookup) {
	const entries = entriesOf(b, lookup);
	const given = new Set(entries.flatMap((e) => e.effects?.skillProficiencies ?? []));
	const slots = [
		...b.classes.flatMap((c, i) => slotsFor(CLASSES[c.classId]?.name ?? c.classId, i ? CLASSES[c.classId]?.multiclassSkills : CLASSES[c.classId]?.skills)),
		...entries.flatMap((e) => slotsFor(e.name, e.skillChoice, e.skillChoice?.orTool))
	];
	return assign([...new Set(b.skills)].filter((s) => s in SKILLS && !given.has(s)), slots);
}

/** How many cantrips and prepared spells a class has at its level, and how many spells a wizard's book holds at least. */
export function spellCounts(b: Build, classId: string, lookup: Lookup): { cantrips: number; prepared: number; book: number } {
	const c = b.classes.find((x) => x.classId === classId);
	const rules = CLASSES[classId];
	if (!c || !rules?.prepared) return { cantrips: 0, prepared: 0, book: 0 };
	const extra = b.options.some((o) => o.classId === classId && ['Magician', 'Thaumaturge'].includes(o.name)) ? 1 : 0;
	const savant = c.subclassId && lookup(c.subclassId)?.effects?.savant ? maxSpellLevel('full', c.level) : 0; // 2 at level 3, then 1 per new spell level
	return { cantrips: (rules.cantrips?.[c.level - 1] ?? 0) + extra, prepared: rules.prepared[c.level - 1] ?? 0, book: classId === 'wizard' ? 6 + 2 * (c.level - 1) + savant : 0 };
}

export function checkBuild(b: Build, lookup: Lookup, opts: CheckOptions = DEFAULT_OPTIONS): Issue[] {
	const issues: Issue[] = [];
	const add = (code: string, message: string, path?: string, severity: Issue['severity'] = 'error') => issues.push({ code, message, path, severity });
	const missing = (code: string, message: string, path?: string) => issues.push({ code, message, path, severity: 'error', missing: true });

	const species = lookup(b.speciesId);
	const background = lookup(b.backgroundId);
	const scores = finalScores(b, lookup);
	const level = totalLevel(b);

	checkScores();
	checkOrigin();
	checkClasses();
	checkFeats();
	checkSkills();
	checkOptions();
	checkSpells();

	for (const i of issues) {
		const ok = b.allowed?.find((x) => x.code === i.code && x.message === i.message);
		if (ok) i.allowed = ok.reason;
	}
	return issues;

	function checkScores() {
		if (!b.bonusesIncluded) {
			for (const i of methodProblems(b.baseScores, b.abilityMethod).found) add(i.code, i.message, i.path);
			return;
		}
		// Nobody knows which scores got the background's bonuses, so any legal split that works will do.
		const tries = bonusSplits(background?.abilityOptions).map((split) =>
			methodProblems(Object.fromEntries(ABILITIES.map((a) => [a, b.baseScores[a] - (split[a] ?? 0)])) as Scores, b.abilityMethod)
		);
		if (!tries.length || tries.some((t) => !t.found.length)) return;
		const overCost = tries.filter((t) => t.found.every((i) => i.code === 'point-buy-cost')).map((t) => t.cost);
		if (overCost.length) add('point-buy-cost', `Wherever the background's bonuses went, point buy uses at least ${Math.min(...overCost)} points; the limit is 27.`, 'baseScores');
		else add(tries[0].found[0].code, `Wherever the background's bonuses went: ${tries[0].found[0].message}`, 'baseScores');
	}

	function checkOrigin() {
		if (species?.type !== 'species') add('unknown-species', `Species "${b.speciesId}" is not in the content library.`, 'speciesId');
		const lineage = b.lineageId ? lookup(b.lineageId) : undefined;
		if (b.lineageId && lineage?.type !== 'lineage') add('unknown-lineage', `Lineage "${b.lineageId}" is not in the content library.`, 'lineageId');
		else if (lineage && species && lineage.parent !== species.id) add('lineage-species', `${lineage.name} is not a ${species.name} lineage.`, 'lineageId');
		if (species?.needsLineage && !b.lineageId) missing('lineage-missing', `Choose a lineage for ${species.name}.`, 'lineageId');

		if (background?.type !== 'background') {
			add('unknown-background', `Background "${b.backgroundId}" is not in the content library.`, 'backgroundId');
			return;
		}
		const values = sortedValues(b.backgroundBonuses);
		const among = background.abilityOptions;
		const names = among ? ` among ${among.map((a) => ABILITY_NAMES[a]).join(', ')}` : '';
		if (b.bonusesIncluded) missing('background-bonuses', `Say which scores the bonuses from ${background.name} went to. The scores shown already include them.`, 'backgroundBonuses');
		else if (!values) missing('background-bonuses', `Choose the ability bonuses from ${background.name}: +2 and +1, or +1 to three scores${names}.`, 'backgroundBonuses');
		else if (!['1,2', '1,1,1'].includes(values) || (among && ABILITIES.some((a) => b.backgroundBonuses[a] && !among.includes(a))))
			add('background-bonuses', `${background.name} gives +2 and +1, or +1 to three scores${names}.`, 'backgroundBonuses');
	}

	function checkClasses() {
		if (b.classes.length === 0) add('no-class', 'A character needs at least one class.', 'classes');
		if (level > 20) add('level-cap', `Total level is ${level}; the maximum is 20.`, 'classes');
		const ids = b.classes.map((c) => c.classId);
		if (new Set(ids).size !== ids.length) add('duplicate-class', 'Each class may appear only once.', 'classes');
		if (b.classes.length > 1) {
			if (!opts.multiclassing) add('multiclass-off', 'Multiclassing is turned off for this campaign.', 'classes');
			// The prerequisites apply to the starting class and every class added.
			for (const { classId } of b.classes)
				if (!meetsMulticlass(classId, scores)) add('multiclass-prereq', `Multiclassing with ${CLASSES[classId].name} needs ${describeNeed(CLASSES[classId].multiclass)}.`, `classes.${classId}`);
		}
		for (const c of b.classes) {
			const rules = CLASSES[c.classId];
			const path = `classes.${c.classId}.subclassId`;
			if (!rules) {
				add('unknown-class', `Class "${c.classId}" is not supported.`, `classes.${c.classId}`);
				continue;
			}
			if (c.level < 1) add('class-level', `${rules.name} level must be at least 1.`, `classes.${c.classId}`);
			if (c.level >= SUBCLASS_LEVEL && !c.subclassId) missing('subclass-missing', `Choose a ${rules.name} subclass.`, path);
			if (c.level < SUBCLASS_LEVEL && c.subclassId) add('subclass-early', `${rules.name} cannot pick a subclass before level ${SUBCLASS_LEVEL}.`, path);
			if (c.subclassId) {
				const s = lookup(c.subclassId);
				if (s?.type !== 'subclass') add('unknown-subclass', `Subclass "${c.subclassId}" is not in the content library.`, path);
				else if (s.classes && !s.classes.includes(c.classId)) add('subclass-class', `${s.name} is not a ${rules.name} subclass.`, path);
			}
		}
	}

	function checkFeats() {
		const picks = (from: FeatPick['from'], classId?: string) => b.feats.filter((f) => f.from === from && (!classId || f.classId === classId));

		if (background?.type === 'background') {
			const given = background.originFeat;
			const name = given && (lookup(given.id)?.name ?? given.id);
			const [first, ...rest] = picks('background');
			if (!first) missing('origin-feat', given ? `Add the ${name} feat from ${background.name} and its choices.` : `Choose an origin feat for ${background.name}.`, 'feats.background');
			else if (given && (first.featId !== given.id || (given.spellList && first.spellList && first.spellList !== given.spellList)))
				add('background-feat', `${background.name} gives the ${name} feat${given.spellList ? ` with ${CLASSES[given.spellList].name} spells` : ''}.`, 'feats.background');
			if (rest.length) add('feat-count', `${background.name} gives 1 origin feat, not ${rest.length + 1}.`, 'feats.background');
		}
		if (species) {
			const [want, got] = [species.originFeats ?? 0, picks('species').length];
			if (got < want) missing('origin-feat', `Choose ${plural(want - got, 'origin feat')} for ${species.name}.`, 'feats.species');
			if (got > want) add('feat-count', `${species.name} gives ${want ? plural(want, 'origin feat') : 'no feat'}, not ${got}.`, 'feats.species');
		}
		for (const c of b.classes) {
			const rules = CLASSES[c.classId];
			if (!rules) continue;
			for (const at of rules.asiLevels.filter((l) => l <= c.level)) {
				const made = picks('level', c.classId).filter((f) => f.classLevel === at).length;
				if (!made) missing('asi-missing', `${rules.name} ${at}: choose a feat or an ability score increase.`, `feats.${c.classId}.${at}`);
				if (made > 1) add('asi-duplicate', `${rules.name} ${at}: only one choice is allowed.`, `feats.${c.classId}.${at}`);
			}
			const style = !!rules.fightingStyleLevel && c.level >= rules.fightingStyleLevel;
			if (style && !picks('fighting-style', c.classId).length) missing('fighting-style', `Choose a Fighting Style feat for ${rules.name}.`, `feats.${c.classId}.fighting-style`);
		}

		const taken = new Set<string>();
		for (const f of b.feats) {
			const path = `feats.${f.featId}`;
			const cl = b.classes.find((c) => c.classId === f.classId);
			const rules = cl && CLASSES[cl.classId];
			const className = CLASSES[f.classId ?? '']?.name ?? 'This character';
			if (f.from === 'level' && (!rules || !rules.asiLevels.includes(f.classLevel ?? 0) || f.classLevel! > cl!.level)) {
				add('choice-level', `${className} gets no feat at level ${f.classLevel ?? '?'}.`, path);
				continue;
			}
			if (f.from === 'fighting-style' && (!rules?.fightingStyleLevel || cl!.level < rules.fightingStyleLevel || picks('fighting-style', f.classId)[0] !== f)) {
				add('fighting-style', `${className} has no Fighting Style to spend on this feat.`, path);
				continue;
			}
			const feat = lookup(f.featId);
			if (feat?.type !== 'feat') {
				add('unknown-feat', `Feat "${f.featId}" is not in the content library.`, path);
				continue;
			}
			const kind = f.from === 'fighting-style' ? 'fighting-style' : f.from === 'level' ? undefined : 'origin';
			if (kind && feat.featKind && feat.featKind !== kind) add('feat-kind', `${feat.name} is not ${kind === 'origin' ? 'an origin' : 'a Fighting Style'} feat.`, path);
			if (taken.has(feat.id) && !feat.repeatable) add('feat-repeat', `${feat.name} is already taken.`, path);
			taken.add(feat.id);
			checkRaise(feat, f, path);
			checkFeatChoices(feat, f, path);
			for (const p of featPrereqProblems(feat, b, scores, lookup)) add(p.warning ? 'feat-prereq-confirm' : 'feat-prereq', `${feat.name}: ${p.message}`, path, p.warning ? 'warning' : 'error');
		}
		checkMagicInitiate();

		for (const a of ABILITIES) {
			const boon = b.feats.some((f) => f.asi?.[a] && lookup(f.featId)?.featKind === 'epic-boon');
			const cap = boon ? 30 : 20;
			if (scores[a] > cap) add('score-cap', `${ABILITY_NAMES[a]} is ${scores[a]}; increases cannot raise it above ${cap}.`, `scores.${a}`);
		}
	}

	/** The scores a feat raises. A feat without a kind and without `raises` may or may not raise one, so nothing is asked. */
	function checkRaise(feat: Entry, f: FeatPick, path: string) {
		const asi = f.asi ?? {};
		const values = sortedValues(asi);
		if (feat.id === ASI_FEAT) {
			if (!values) missing('feat-asi', `${feat.name}: choose +2 to one score or +1 to two.`, path);
			else if (!['2', '1,1'].includes(values)) add('asi-shape', 'An ability score increase is +2 to one score or +1 to two.', path);
			return;
		}
		const fixed = !!sortedValues(feat.effects?.abilities ?? {});
		if (fixed || feat.featKind === 'origin' || feat.featKind === 'fighting-style') {
			if (values) add('half-feat', fixed ? `${feat.name} raises a fixed score, so there is none to choose.` : `${feat.name} doesn't raise ability scores.`, path);
			return;
		}
		const names = feat.raises && orList(feat.raises.map((a) => ABILITY_NAMES[a]));
		if (!values) {
			if (feat.raises || feat.featKind) missing('feat-asi', `${feat.name}: choose +1 to ${names ?? 'one score'}.`, path);
		} else if (values !== '1') add('half-feat', `${feat.name} can add at most +1 to one score.`, path);
		else if (!feat.raises) {
			if (feat.featKind === 'general') add('feat-raises-unknown', `${feat.name}: the library doesn't say which scores it can raise (DM to confirm).`, path, 'warning');
		} else {
			const raised = ABILITIES.find((a) => asi[a])!;
			if (!feat.raises.includes(raised)) add('feat-asi-score', `${feat.name} can raise ${names}, not ${ABILITY_NAMES[raised]}.`, path);
		}
	}

	/** A feat's own choices. Magic Initiate's spells and picks that go in `skills` and `expertise` are checked with those. */
	function checkFeatChoices(feat: Entry, f: FeatPick, path: string) {
		const skills = feat.skillOrExpertise ?? [];
		if (f.skill && !skills.includes(f.skill)) add('feat-skill', skills.length ? `${feat.name} gives ${orList(skills.map(skillName))}, not ${skillName(f.skill)}.` : `${feat.name} has no skill to choose.`, path);
		if (!f.skill && skills.length) missing('feat-skill', `${feat.name}: choose ${orList(skills.map(skillName))}.`, path);

		if (feat.spellChoice) {
			const { count, level: spellLevel, schools, ritual } = feat.spellChoice;
			const want = count === 'proficiency' ? proficiencyBonus(level) : count;
			const what = [`level ${spellLevel}`, schools && orList(schools), ritual && 'ritual', 'spell'].filter(Boolean).join(' ');
			const own = b.spells.filter((p) => p.grantedBy === feat.id);
			for (const s of own.map((p) => lookup(p.spellId)))
				if (s && (s.level !== spellLevel || (schools && !schools.includes(s.school ?? '')) || (ritual && !s.ritual))) add('feat-spells', `${feat.name}: ${s.name} is not a ${what}.`, path);
			if (own.length < want) missing('feat-spells', `${feat.name}: choose ${plural(want - own.length, `more ${what}`)}.`, path);
			if (own.length > want) add('feat-spells', `${feat.name} gives ${plural(want, what)}, not ${own.length}.`, path);
		}

		if (f.mastery && !feat.weaponMastery) add('feat-mastery', `${feat.name} has no weapon mastery to choose.`, path);
		else if (f.mastery && !lookup(optionKey('weapon-mastery', f.mastery))) unknownOption(feat.name, 'weapon-mastery', f.mastery, path);
		if (!f.mastery && feat.weaponMastery) missing('feat-mastery', `${feat.name}: choose 1 weapon mastery.`, path);
		if (!f.detail && feat.asks) missing('feat-detail', `${feat.name}: fill in "${feat.asks}".`, path);
	}

	function checkMagicInitiate() {
		const lists = new Set<string>();
		for (const f of b.feats.filter((x) => x.featId === MAGIC_INITIATE)) {
			const path = `feats.${MAGIC_INITIATE}`;
			const list = f.spellList;
			if (!list) {
				missing('feat-spells', 'Magic Initiate: choose the Cleric, Druid or Wizard spell list.', path);
				continue;
			}
			const name = CLASSES[list]?.name ?? list;
			if (!MAGIC_INITIATE_LISTS.includes(list)) add('feat-spells', `Magic Initiate can't use the ${name} spell list.`, path);
			if (lists.has(list)) {
				add('feat-repeat', `Magic Initiate already uses the ${name} list; take a different one.`, path);
				continue;
			}
			lists.add(list);
			const spells = b.spells.filter((p) => p.grantedBy === `${MAGIC_INITIATE}:${list}`).map((p) => lookup(p.spellId));
			for (const s of spells) if (s && (!s.classes?.includes(list) || (s.level ?? 0) > 1)) add('feat-spells', `Magic Initiate (${name}): ${s.name} is not a cantrip or level 1 spell on that list.`, path);
			const [cantrips, firsts] = [0, 1].map((l) => spells.filter((s) => s?.level === l).length);
			const need = [cantrips < 2 && plural(2 - cantrips, 'more cantrip'), firsts < 1 && '1 level 1 spell'].filter(Boolean);
			if (need.length) missing('feat-spells', `Magic Initiate (${name}): choose ${need.join(' and ')}.`, path);
			if (cantrips > 2 || firsts > 1) add('feat-spells', `Magic Initiate (${name}) gives 2 cantrips and 1 level 1 spell.`, path);
		}
	}

	function checkSkills() {
		for (const s of b.skills) if (!(s in SKILLS)) add('unknown-skill', `"${s}" is not a skill.`, 'skills');
		const known = skillProficiencies(b, lookup);
		const skills = skillPicks(b, lookup);
		for (const s of skills.unplaced) add('skill-source', `${skillName(s)}: no class, background or feature has a pick left that allows it.`, `skills.${s}`);
		for (const m of openMessages(skills.open, 'skill', skillsExceptFeatSkill(b, lookup))) missing('skill-missing', m, 'skills');

		for (const s of b.expertise) if (!known.has(s)) add('expertise-without-proficiency', `Expertise in ${skillName(s)} needs proficiency in it first.`, `expertise.${s}`);
		const expert = assign([...new Set(b.expertise)], [
			...b.classes.flatMap((c) => (CLASSES[c.classId]?.expertise ?? []).filter((x) => x.level <= c.level).flatMap((x) => slotsFor(CLASSES[c.classId].name, x))),
			...entriesOf(b, lookup).flatMap((e) => slotsFor(e.name, e.expertiseChoice))
		]);
		for (const s of expert.unplaced) add('expertise-source', `Expertise in ${skillName(s)}: no class feature has a pick left that allows it.`, `expertise.${s}`);
		for (const m of openMessages(expert.open, 'expertise skill', new Set(b.expertise))) missing('expertise-missing', m, 'expertise');
	}

	function checkOptions() {
		const groups = new Set([...b.options.map((o) => `${o.classId}/${o.group}`), ...b.classes.flatMap((c) => Object.keys(CLASSES[c.classId]?.picks ?? {}).map((g) => `${c.classId}/${g}`))]);
		for (const key of groups) {
			const [classId, group] = key.split('/');
			const want = CLASSES[classId]?.picks?.[group]?.[(b.classes.find((c) => c.classId === classId)?.level ?? 0) - 1] ?? 0;
			const got = b.options.filter((o) => o.classId === classId && o.group === group).length;
			const [one, many] = PICK_GROUPS[group] ?? [group, group];
			const name = CLASSES[classId]?.name ?? classId;
			if (got < want) missing('option-missing', `${name}: choose ${plural(want - got, one, many)}.`, `options.${key}`);
			if (got > want) add('option-count', `${name} has ${plural(want, one, many)} at this level, not ${got}.`, `options.${key}`);
			checkPicked(classId, group);
		}
	}

	/** The options a class picked from one group, by name. An unknown name gets a reminder and no other check. */
	function checkPicked(classId: string, group: string) {
		const path = `options.${classId}/${group}`;
		const className = CLASSES[classId]?.name ?? classId;
		const classLevel = b.classes.find((c) => c.classId === classId)?.level;
		const names = b.options.filter((o) => o.classId === classId && o.group === group).map((o) => o.name);
		const fixed = FIXED_OPTIONS[group];
		const found = fixed ? [] : names.flatMap((n) => lookup(optionKey(group, n)) ?? []);
		for (const n of new Set(names)) if (fixed ? !fixed.includes(n) : !lookup(optionKey(group, n))) unknownOption(className, group, n, path);

		for (const o of new Map(found.map((e) => [e.id, e])).values()) {
			if (o.weapon && !canMaster(classId, o.weapon)) add('option-weapon', `${className} can't master the ${o.name}.`, path);
			if (classLevel && o.level && classLevel < o.level) add('option-level', `${o.name} needs ${className} level ${o.level}.`, path);
			if (o.needs && !found.some((e) => e.id === o.needs)) add('option-needs', `${o.name} needs ${lookup(o.needs)?.name ?? o.needs}.`, path);
			if (!o.repeatable && found.filter((e) => e.id === o.id).length > 1) add('option-repeat', `${className}: ${o.name} is picked more than once.`, path);
			if (o.reminder) add('option-confirm', `${o.name}: ${o.reminder}`, path, 'warning');
		}
	}

	function unknownOption(owner: string, group: string, name: string, path: string) {
		add('option-unknown', `${owner}: "${name}" is not a known ${PICK_GROUPS[group]?.[0] ?? group}.`, path, 'warning');
	}

	function checkSpells() {
		const seen = new Set<string>();
		for (const p of b.spells) {
			const path = `spells.${p.spellId}`;
			const spell = lookup(p.spellId);
			if (spell?.type !== 'spell') {
				add('unknown-spell', `Spell "${p.spellId}" is not in the content library.`, path);
				continue;
			}
			const key = `${p.classId ?? ''}/${p.grantedBy ?? ''}/${p.spellId}`;
			if (seen.has(key)) add('spell-repeat', `${spell.name} is listed twice for ${p.classId ? CLASSES[p.classId]?.name : p.grantedBy}.`, path);
			seen.add(key);
			if (!p.classId) continue; // from a feat or feature, which has its own rules
			const cl = b.classes.find((c) => c.classId === p.classId);
			const name = CLASSES[p.classId]?.name ?? p.classId;
			if (!cl) {
				add('spell-class', `${spell.name} is listed under ${name}, which the character does not have.`, path);
				continue;
			}
			const lists = spell.classes ?? [];
			// Magical Secrets: from level 10 a bard may also prepare cleric, druid and wizard spells.
			const secrets = p.classId === 'bard' && cl.level >= 10 && !!spell.level && ['cleric', 'druid', 'wizard'].some((c) => lists.includes(c));
			if (!secrets && !lists.includes(p.classId) && !lists.includes(`${p.classId}:${cl.subclassId}`)) add('spell-list', `${spell.name} is not on the ${name} spell list.`, path);
			const kind = casterOf(cl.classId, cl.subclassId, lookup).kind;
			const max = maxSpellLevel(kind, cl.level);
			if (kind === 'none') add('not-a-caster', `${name} at level ${cl.level} cannot cast spells.`, path);
			else if ((spell.level ?? 0) > max) add('spell-level', `${spell.name} is level ${spell.level}; ${name} ${cl.level} can cast up to level ${max}.`, path);
		}

		for (const c of b.classes) {
			const rules = CLASSES[c.classId];
			if (!rules?.prepared) continue; // subclass casters such as Eldritch Knight aren't counted
			const own = b.spells.filter((p) => p.classId === c.classId).map((p) => ({ ...p, level: lookup(p.spellId)?.level }));
			const want = spellCounts(b, c.classId, lookup);
			const count = (code: string, want: number, got: number, one: string, many: string) => {
				if (got < want) missing(code, `${rules.name}: choose ${want - got} more ${want - got === 1 ? one : many}.`, `spells.${c.classId}`);
				if (got > want) add(code, `${rules.name} ${c.level} has ${plural(want, one, many)}, not ${got}.`, `spells.${c.classId}`);
			};
			count('cantrip-count', want.cantrips, own.filter((p) => p.level === 0).length, 'cantrip', 'cantrips');
			const levelled = own.filter((p) => p.level);
			const wizard = c.classId === 'wizard';
			count('spell-count', want.prepared, (wizard ? levelled.filter((p) => p.prepared) : levelled).length, 'prepared spell', 'prepared spells');
			if (wizard) {
				const size = want.book;
				if (levelled.length < size) missing('spellbook', `The spellbook has ${levelled.length} of at least ${size} spells: add ${size - levelled.length}.`, 'spells.wizard'); // more is fine: spells can be copied in
			}
		}
	}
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
	if (p.spellcasting && !b.classes.some((c) => casterOf(c.classId, c.subclassId, lookup).kind !== 'none')) out.push({ message: 'needs the ability to cast at least one spell' });
	if (p.proficiency) out.push({ message: `needs ${p.proficiency} proficiency (DM to confirm)`, warning: true });
	return out;
}
