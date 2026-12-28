// Letting a player fill in what an imported character leaves open. `openPoints` works out the fields, and the same
// fields check the answers, so nothing outside them can change. Pure functions, tested in ./settle.test.ts.
import {
	ABILITIES, ABILITY_NAMES, CLASSES, MAGIC_INITIATE, MAGIC_INITIATE_LISTS, SKILLS, SUBCLASS_LEVEL,
	bonusSplits, casterOf, checkBuild, computeSheet, grantedSpells, maxSpellLevel, methodProblems, skillPicks, skillProficiencies, spellCounts
} from '../../rules/index.ts';
import type { Build, Entry, FeatPick, Lookup, Scores, SpellPick } from '../../rules/types.ts';
import { numberPairs, numbersOf } from './core.ts';

export interface Option {
	id: string;
	name: string;
	level?: number; // spells: the form groups them by level
}
interface Base {
	name: string;
	label: string;
}
export type Field =
	| (Base & { kind: 'select'; value: string; options: Option[]; none: string })
	| (Base & { kind: 'checks'; picked: string[]; options: Option[]; count: number })
	| (Base & { kind: 'number'; value: string; min: number; max: number });

export interface Section {
	title: string;
	help?: string;
	suggest?: boolean; // the library may not have what the player wants yet
	fields: Field[];
}

export interface Context {
	lookup: Lookup;
	catalog: Entry[]; // every approved entry
}

const skillName = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const byName = (a: Option, b: Option) => (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name);
const option = (e: Entry): Option => ({ id: e.id, name: e.name, ...(e.type === 'spell' ? { level: e.level ?? 0 } : {}) });

// ---- Background bonuses, written as 'con:1,wis:2'

const splitId = (s: Partial<Scores>) => ABILITIES.filter((a) => s[a]).map((a) => `${a}:${s[a]}`).join(',');
const splitName = (s: Partial<Scores>) => ABILITIES.filter((a) => s[a]).sort((x, y) => s[y]! - s[x]!).map((a) => `${signed(s[a]!)} ${ABILITY_NAMES[a]}`).join(', ');
const readSplit = (id: string): Partial<Scores> => Object.fromEntries(id.split(',').filter(Boolean).map((p) => [p.split(':')[0], Number(p.split(':')[1])]));
const sameScores = (x: Scores, y: Scores) => ABILITIES.every((a) => x[a] === y[a]);
const minus = (s: Scores, split: Partial<Scores>) => Object.fromEntries(ABILITIES.map((a) => [a, s[a] - (split[a] ?? 0)])) as Scores;

// ---- Origin feats, written as 'alert' or 'magic-initiate:cleric'

const featId = (f?: FeatPick) => (f ? [f.featId, f.spellList].filter(Boolean).join(':') : '');
const initiate = (list: string) => `${MAGIC_INITIATE}:${list}`;
const featName = (id: string, lookup: Lookup) => {
	const [feat, list] = id.split(':');
	return `${lookup(feat)?.name ?? feat}${list ? ` (${CLASSES[list]?.name ?? list})` : ''}`;
};

const originFeats = (b: Build, from: 'background' | 'species') => b.feats.filter((f) => f.from === from);
const classSpells = (b: Build, classId: string, lookup: Lookup) => {
	const own = b.spells.filter((p) => p.classId === classId);
	const level = (p: SpellPick) => lookup(p.spellId)?.level ?? 0;
	return { cantrips: own.filter((p) => !level(p)), levelled: own.filter((p) => level(p)) };
};
const idsOf = (list: SpellPick[]) => list.map((p) => p.spellId);

/**
 * The fields for whatever was open or broken in `before`, the build as it was first sent. They stay after they are
 * answered, so an answer can be changed, and an answer can open more: a feat its spells, for example.
 */
export function openPoints(before: Build, now: Build, ctx: Context): Section[] {
	const { lookup, catalog } = ctx;
	const open = checkBuild({ ...before, allowed: now.allowed }, lookup).filter((i) => !i.allowed && i.severity !== 'warning');
	const found = (...codes: string[]) => open.some((i) => codes.includes(i.code));
	const sections: Section[] = [];
	const add = (s: Section) => s.fields.length && sections.push(s);

	// Scores
	const badScores = found('point-buy-cost', 'point-buy-range', 'standard-array', 'rolled-range');
	const background = lookup(before.backgroundId);
	const scoreFields: Field[] = [];
	if (found('background-bonuses')) {
		const all = bonusSplits(background?.abilityOptions);
		const fit = before.bonusesIncluded ? all.filter((s) => !methodProblems(minus(before.baseScores, s), before.abilityMethod).found.length) : all;
		scoreFields.push({ kind: 'select', name: 'split', label: 'Background bonuses', value: splitId(now.backgroundBonuses), options: (fit.length ? fit : all).map((s) => ({ id: splitId(s), name: splitName(s) })), none: 'Not decided yet' });
	}
	// Scores before bonuses only exist once it's known where the bonuses went.
	if (badScores && !now.bonusesIncluded) {
		const [min, max] = before.abilityMethod === 'rolled' ? [3, 18] : [8, 15];
		for (const a of ABILITIES) scoreFields.push({ kind: 'number', name: `base.${a}`, label: ABILITY_NAMES[a], value: String(now.baseScores[a]), min, max });
	}
	add({
		title: 'Ability scores',
		help: before.bonusesIncluded
			? `Your scores already include the bonuses from ${background?.name ?? 'your background'}. Say where they went.${badScores ? ' Then save, and you can change the scores you started with.' : ''}`
			: `These are added to your scores.`,
		fields: scoreFields
	});

	// Origin feats
	const feats: Field[] = [];
	const featField = (from: 'background' | 'species', index: number, label: string, only?: string) => {
		const mine = originFeats(now, from)[index];
		const others = now.feats.filter((f) => f !== mine);
		// Magic Initiate needs a new spell list each time; other feats repeat only if their entry says so.
		const free = (id: string) => !others.some((f) => (id.includes(':') || lookup(id)?.repeatable ? id.includes(':') && featId(f) === id : f.featId === id));
		const options = only
			? [only]
			: catalog.filter((e) => e.type === 'feat' && e.featKind === 'origin').flatMap((e) => (e.id === MAGIC_INITIATE ? MAGIC_INITIATE_LISTS.map(initiate) : [e.id])).filter(free);
		feats.push({ kind: 'select', name: from === 'background' ? 'feat.background' : `feat.species.${index}`, label, value: featId(mine), options: options.map((id) => ({ id, name: featName(id, lookup) })).sort(byName), none: from === 'background' ? 'Not decided yet' : 'No feat' });
	};
	if (open.some((i) => i.path === 'feats.background')) {
		const given = background?.originFeat;
		featField('background', 0, `Origin feat from ${background?.name ?? 'your background'}`, given && [given.id, given.spellList].filter(Boolean).join(':'));
	}
	if (open.some((i) => i.path === 'feats.species')) {
		const species = lookup(before.speciesId);
		const slots = Math.max(species?.originFeats ?? 0, originFeats(before, 'species').length);
		for (let i = 0; i < slots; i++) featField('species', i, `Origin feat ${slots > 1 ? `${i + 1} ` : ''}from ${species?.name}`);
	}
	add({ title: 'Origin feat', help: 'A feat can open more choices. Save to see them.', suggest: true, fields: feats });

	const spellOptions = (list: string, levels: [number, number], without: string[]) =>
		catalog.filter((e) => e.type === 'spell' && e.classes?.includes(list) && (e.level ?? 0) >= levels[0] && (e.level ?? 0) <= levels[1] && !without.includes(e.id)).map(option).sort(byName);

	for (const list of new Set(now.feats.filter((f) => f.featId === MAGIC_INITIATE).flatMap((f) => f.spellList ?? []))) {
		const from = (b: Build) => {
			const ids = idsOf(b.spells.filter((p) => p.grantedBy === initiate(list)));
			return { cantrips: ids.filter((id) => !lookup(id)?.level), first: ids.filter((id) => lookup(id)?.level) };
		};
		const [had, has] = [from(before), from(now)];
		const elsewhere = new Set([...now.spells.filter((p) => p.grantedBy !== initiate(list)).map((p) => p.spellId), ...grantedSpells(now, lookup).map((g) => g.spellId)]);
		const offer = (level: number) => spellOptions(list, [level, level], []).map((o) => (elsewhere.has(o.id) ? { ...o, name: `${o.name} (you already have it)` } : o));
		if (had.cantrips.length === 2 && had.first.length === 1) continue; // the import already knew
		add({
			title: featName(initiate(list), lookup),
			suggest: true,
			fields: [
				{ kind: 'checks', name: `mi.${list}.cantrips`, label: 'Cantrips', count: 2, picked: has.cantrips, options: offer(0) },
				{ kind: 'select', name: `mi.${list}.spell`, label: 'Level 1 spell', value: has.first[0] ?? '', options: offer(1), none: 'Not decided yet' }
			]
		});
	}

	// Subclass
	for (const c of before.classes)
		if (c.level >= SUBCLASS_LEVEL && !c.subclassId)
			add({
				title: `${CLASSES[c.classId]?.name} subclass`,
				suggest: true,
				fields: [{ kind: 'select', name: `subclass.${c.classId}`, label: 'Subclass', value: now.classes.find((x) => x.classId === c.classId)?.subclassId ?? '', options: catalog.filter((e) => e.type === 'subclass' && e.classes?.includes(c.classId)).map(option).sort(byName), none: 'Not decided yet' }]
			});

	// Skills: the picks left over once the skills the import knew have theirs
	const known = { ...now, skills: before.skills };
	const picks = skillPicks(known, lookup);
	const has = skillProficiencies(known, lookup);
	const free = Object.keys(SKILLS).filter((s) => !has.has(s) && !skillPicks({ ...known, skills: [...before.skills, s] }, lookup).unplaced.length);
	const mine = now.skills.filter((s) => !before.skills.includes(s));
	add({
		title: 'Skills',
		help: picks.spare.length ? 'You can take tools instead of the picks marked "or a tool": leave them empty, and name the tools in your note.' : undefined,
		fields: [...picks.open, ...picks.spare].map((s, i) => ({ kind: 'select', name: `skill.${i}`, label: `Skill from ${s.label}${s.optional ? ', or a tool' : ''}`, value: mine[i] ?? '', options: free.map((id) => ({ id, name: skillName(id) })), none: 'Not decided yet' }))
	});

	// Cantrips and spells
	for (const c of now.classes) {
		const want = spellCounts(now, c.classId, lookup);
		const [had, own] = [classSpells(before, c.classId, lookup), classSpells(now, c.classId, lookup)];
		const max = maxSpellLevel(casterOf(c.classId, c.subclassId, lookup).kind, c.level);
		const always = grantedSpells(now, lookup).filter((g) => g.classId === c.classId).map((g) => g.spellId);
		const later = (list: SpellPick[], earlier: SpellPick[]) => idsOf(list).filter((id) => !idsOf(earlier).includes(id));
		const fields: Field[] = [];
		const checks = (name: string, label: string, count: number, picked: string[], options: Option[]) => count > 0 && fields.push({ kind: 'checks', name: `${name}.${c.classId}`, label, count, picked, options });
		checks('cantrips', 'Cantrips', want.cantrips - had.cantrips.length, later(own.cantrips, had.cantrips), spellOptions(c.classId, [0, 0], [...idsOf(had.cantrips), ...always]));
		if (want.book) {
			const ready = (list: SpellPick[]) => list.filter((p) => p.prepared);
			checks('book', 'Add to the spellbook', want.book - had.levelled.length, later(own.levelled, had.levelled), spellOptions(c.classId, [1, max], idsOf(had.levelled)));
			checks('prepared', 'Prepared from the spellbook', want.prepared - ready(had.levelled).length, later(ready(own.levelled), ready(had.levelled)), own.levelled.filter((p) => !ready(had.levelled).some((h) => h.spellId === p.spellId)).flatMap((p) => lookup(p.spellId) ?? []).map(option).sort(byName));
		} else checks('prepared', 'Prepared spells', want.prepared - had.levelled.length, later(own.levelled, had.levelled), spellOptions(c.classId, [1, max], [...idsOf(had.levelled), ...always]));
		add({
			title: `${CLASSES[c.classId]?.name} spells`,
			help: want.book ? 'Save after adding a spell to the spellbook, and you can prepare it.' : always.length ? 'Spells you always have prepared are left out.' : undefined,
			suggest: true,
			fields
		});
	}
	return sections;
}

export type Answered = { ok: true; build: Build } | { ok: false; problems: string[] };

/** Puts a posted form into the build. `form.field` names the fields the page showed; everything else keeps its value. */
export function applyAnswers(before: Build, now: Build, form: Record<string, string[]>, ctx: Context): Answered {
	const { lookup } = ctx;
	const shown = new Set(form.field ?? []);
	const problems: string[] = [];
	const answers = new Map<string, string[]>();
	for (const s of openPoints(before, now, ctx))
		for (const f of s.fields) {
			const old = f.kind === 'checks' ? f.picked : [f.value].filter(Boolean);
			const got = shown.has(f.name) ? [...new Set((form[f.name] ?? []).map((v) => v.trim()).filter(Boolean))] : old;
			answers.set(f.name, got);
			if (!shown.has(f.name)) continue;
			if (f.kind === 'number') {
				const n = Number(got[0]);
				if (!/^\d{1,2}$/.test(got[0] ?? '') || n < f.min || n > f.max) problems.push(`${f.label}: enter a score from ${f.min} to ${f.max}.`);
			} else {
				if (got.some((v) => !old.includes(v) && !f.options.some((o) => o.id === v))) problems.push(`${f.label}: that is not on the list. Pick from the choices shown.`);
				const most = f.kind === 'checks' ? f.count : 1;
				if (got.length > most) problems.push(`${s.title}, ${f.label.toLowerCase()}: choose at most ${most}.`);
			}
		}
	if (problems.length) return { ok: false, problems };

	const one = (name: string) => answers.get(name)?.[0] ?? '';
	const b: Build = structuredClone(now);

	if (answers.has('split')) {
		const split = readSplit(one('split'));
		const moved = one('split') !== splitId(now.backgroundBonuses);
		const typed = answers.has('base.str') && !sameScores(typedScores(), now.baseScores);
		b.backgroundBonuses = split;
		delete b.bonusesIncluded;
		if (before.bonusesIncluded && !one('split')) Object.assign(b, { baseScores: { ...before.baseScores }, bonusesIncluded: true });
		else if (typed) b.baseScores = typedScores();
		// The scores the player knows are the final ones, so a different split means they started from other scores,
		// unless they have typed new starting scores since.
		else if (before.bonusesIncluded && moved && (now.bonusesIncluded || sameScores(minus(before.baseScores, now.backgroundBonuses), now.baseScores))) b.baseScores = minus(before.baseScores, split);
	} else if (answers.has('base.str')) b.baseScores = typedScores();
	function typedScores() {
		return Object.fromEntries(ABILITIES.map((a) => [a, Number(one(`base.${a}`))])) as Scores;
	}

	const pick = (from: 'background' | 'species', id: string): FeatPick => {
		const [feat, spellList] = id.split(':');
		return { featId: feat, from, ...(spellList ? { spellList } : {}) };
	};
	const originFrom = (from: 'background' | 'species') => {
		const names = [...answers.keys()].filter((n) => n.startsWith(`feat.${from}`));
		return names.length ? names.map(one).filter(Boolean).map((id) => originFeats(now, from).find((f) => featId(f) === id) ?? pick(from, id)) : originFeats(now, from);
	};
	b.feats = [...originFrom('background'), ...originFrom('species'), ...now.feats.filter((f) => f.from !== 'background' && f.from !== 'species')];
	const lists = b.feats.filter((f) => f.featId === MAGIC_INITIATE).map((f) => f.spellList);

	const initiated = MAGIC_INITIATE_LISTS.filter((l) => answers.has(`mi.${l}.spell`));
	b.spells = [
		...b.spells.filter((p) => !initiated.some((l) => p.grantedBy === initiate(l))),
		...initiated.flatMap((l) => [...answers.get(`mi.${l}.cantrips`)!, ...answers.get(`mi.${l}.spell`)!].map((spellId) => ({ spellId, grantedBy: initiate(l), prepared: true })))
	].filter((p) => !p.grantedBy?.startsWith(`${MAGIC_INITIATE}:`) || lists.includes(p.grantedBy.split(':')[1])); // a dropped feat takes its spells along

	for (const c of b.classes) if (answers.has(`subclass.${c.classId}`)) {
		const id = one(`subclass.${c.classId}`);
		if (id) c.subclassId = id;
		else delete c.subclassId;
	}

	for (const { classId } of now.classes) {
		const field = (n: string) => answers.get(`${n}.${classId}`);
		if (!['cantrips', 'prepared', 'book'].some(field)) continue;
		const [had, own] = [classSpells(before, classId, lookup), classSpells(now, classId, lookup)];
		const add = (ids: string[], prepared: boolean) => ids.map((spellId) => ({ classId, spellId, prepared }));
		const cantrips = field('cantrips') ? [...had.cantrips, ...add(field('cantrips')!, true)] : own.cantrips;
		let levelled = own.levelled;
		if (classId === 'wizard') {
			if (field('book')) levelled = [...had.levelled, ...add(field('book')!, false)].map((p) => own.levelled.find((o) => o.spellId === p.spellId) ?? p);
			if (field('prepared')) levelled = levelled.map((p) => ({ ...p, prepared: field('prepared')!.includes(p.spellId) || had.levelled.some((h) => h.spellId === p.spellId && h.prepared) }));
		} else if (field('prepared')) levelled = [...had.levelled, ...add(field('prepared')!, true)];
		b.spells = [...b.spells.filter((p) => p.classId !== classId), ...cantrips, ...levelled];
	}
	// Spells from feats go last, so saving the same answers twice gives the same build.
	b.spells = [...b.spells.filter((p) => p.classId), ...b.spells.filter((p) => !p.classId)];

	const skillFields = [...answers.keys()].filter((n) => n.startsWith('skill.'));
	if (skillFields.length) {
		const chosen = skillFields.map(one).filter(Boolean);
		if (new Set(chosen).size < chosen.length) return { ok: false, problems: ['Skills: the same skill is chosen twice.'] };
		b.skills = [...before.skills, ...chosen];
	}
	const added = b.skills.filter((s) => !before.skills.includes(s));
	const lost = skillPicks(b, lookup).unplaced.filter((s) => added.includes(s));
	if (lost.length) {
		// A feat that gave the pick may be gone. Otherwise the skills don't fit together.
		if (b.feats.map(featId).join() === now.feats.map(featId).join()) return { ok: false, problems: lost.map((s) => `Skills: there is no pick left that allows ${skillName(s)} next to your other skills.`) };
		b.skills = b.skills.filter((s) => !lost.includes(s));
	}

	// The confirmed armor class came from the imported sheet. It moves along only if the calculation gave the same.
	if (before.acOverride !== undefined && computeSheet(before, lookup).acHint === before.acOverride) b.acOverride = computeSheet(b, lookup).acHint;
	return { ok: true, build: b };
}

export interface Change {
	label: string;
	before: string; // empty: nothing there
	after: string;
}

/** What is different between two builds, in words: the choices, and the numbers that follow from them. */
export function buildChanges(before: Build, after: Build, lookup: Lookup): { choices: Change[]; numbers: Change[] } {
	const [x, y] = [choicesOf(before, before, lookup), choicesOf(after, before, lookup)];
	const choices = [...new Set([...x.keys(), ...y.keys()])].flatMap((label) => {
		const [old, now] = [x.get(label) ?? [], y.get(label) ?? []];
		const [gone, fresh] = [old.filter((v) => !now.includes(v)), now.filter((v) => !old.includes(v))];
		return gone.length || fresh.length ? [{ label, before: gone.join(', '), after: fresh.join(', ') }] : [];
	});
	const [was, is] = [computeSheet(before, lookup), computeSheet(after, lookup)];
	const numbers = numberPairs(numbersOf(was), is).map((p) => ({ label: p.label, before: p.theirs, after: p.ours }));
	const fresh = numberPairs(numbersOf(is), was).filter((p) => p.ours === 'none').map((p) => ({ label: p.label, before: '', after: p.theirs }));
	return { choices, numbers: [...numbers, ...fresh] };
}

function choicesOf(b: Build, imported: Build, lookup: Lookup): Map<string, string[]> {
	const out = new Map<string, string[]>();
	const put = (label: string, ...values: string[]) => out.set(label, [...(out.get(label) ?? []), ...values.filter(Boolean)]);
	const spell = (p: SpellPick) => lookup(p.spellId)?.name ?? p.spellId;

	put('Background bonuses', splitName(b.backgroundBonuses));
	// Starting scores follow from the split when the import had them included, so they show only when they were changed.
	const start = imported.bonusesIncluded ? minus(imported.baseScores, b.backgroundBonuses) : imported.baseScores;
	for (const a of ABILITIES) if (b.baseScores[a] !== start[a]) put('Starting scores', `${ABILITY_NAMES[a]} ${b.baseScores[a]} instead of ${start[a]}`);
	put('Origin feats', ...b.feats.filter((f) => f.from === 'background' || f.from === 'species').map((f) => featName(featId(f), lookup)));
	for (const c of b.classes) put(`${CLASSES[c.classId]?.name ?? c.classId} subclass`, c.subclassId ? (lookup(c.subclassId)?.name ?? c.subclassId) : '');
	put('Skills', ...b.skills.map(skillName));
	for (const { classId } of b.classes) {
		const { cantrips, levelled } = classSpells(b, classId, lookup);
		const name = CLASSES[classId]?.name ?? classId;
		put(`${name} cantrips`, ...cantrips.map(spell));
		if (classId === 'wizard') put('Spellbook', ...levelled.map(spell));
		put(`${name} prepared spells`, ...levelled.filter((p) => p.prepared).map(spell));
	}
	for (const p of b.spells) if (p.grantedBy) put(`Spells from ${p.grantedBy.startsWith(`${MAGIC_INITIATE}:`) ? featName(p.grantedBy, lookup) : (lookup(p.grantedBy)?.name ?? p.grantedBy)}`, spell(p));
	return out;
}
