// A build as sections of fields: what can be chosen, what is chosen, and what is wrong with it. The page draws these.
// What is legal comes from the rules checker. Kept free of the server and the database. Tested in ./builder.test.ts.
import {
	ABILITIES, ABILITY_NAMES, ASI_FEAT, CLASSES, FIXED_OPTIONS, MAGIC_INITIATE, MAGIC_INITIATE_LISTS, SKILLS, SUBCLASS_LEVEL,
	canMaster, casterOf, checkBuild, expertSkills, expertisePicks, featPrereqProblems, featSpells, fightingStyles, grantedSpells, maxSpellLevel, momentOf, onSpellList, optionCount, optionKey, optionNeeds, problems,
	raisesOf, scoresOverCap, skillPicks, skillProficiencies, skillsExceptFeatSkill, spellCounts, toSettle, totalLevel
} from '../rules/index.ts';
import type { Ability, Build, ClassLevel, Entry, FeatPick, Issue, Scores, SpellPick } from '../rules/types.ts';
import { skillName } from '../library/fields.ts';
import {
	METHODS, byName, classSpells, featId, featName, groupName, initiate, markOwned, option, originFeatOptions, splitId, splitName, splitOptions, subclassOptions,
	type Content, type Option
} from './options.ts';

export type SectionId = 'classes' | 'feats' | 'spells' | 'skills' | 'options' | 'origin' | 'scores'; // in this order

export type Field = { name: string; label: string; help?: string; issues: Issue[]; fresh: boolean } & (
	| { kind: 'select'; value: string; options: Option[]; none?: string } // none: the words for no choice; without it there has to be one
	| { kind: 'checks'; picked: string[]; options: Option[]; count: number; atLeast?: boolean } // atLeast: the spellbook
	| { kind: 'number'; value: number | null; min: number; max: number }
	| { kind: 'text'; value: string; max: number }
);

export interface Section {
	id: SectionId;
	title: string;
	help?: string;
	suggest?: boolean; // the library may not have what the player wants yet
	fields: Field[];
	fresh: boolean; // has a field that is new since `base`
	open: number; // choices still to make; broken rules are in the fields' issues
}

/** Where an issue goes: a field, and the option in it that breaks the rule. */
interface Place {
	field: string;
	option?: string;
}

const TITLES: Record<SectionId, string> = {
	classes: 'Classes and levels',
	feats: 'Feats',
	spells: 'Spells',
	skills: 'Skills and expertise',
	options: 'Class options',
	origin: 'Species and background',
	scores: 'Ability scores'
};
const SUGGEST: SectionId[] = ['classes', 'feats', 'spells', 'options', 'origin'];
const UNDECIDED = 'Not decided yet';
const NO_COUNT = 99;
/** Spells from features that have no field yet, said next to the class's spells from that level. */
const UNPLACED: { id: string; level: number; help: string }[] = [
	{ id: 'warlock', level: 11, help: "The app doesn't have a place for your Mystic Arcanum yet. Put it in your note." },
	{ id: 'college-of-lore', level: 6, help: "The app doesn't have a place for your Magical Discoveries yet. Put them in your note." }
];
const RAISE_CODES = ['feat-asi', 'asi-shape', 'half-feat', 'feat-asi-score', 'feat-raises-unknown'];
const MOST_TEXT = 100;
const ONE_UP: Partial<Scores>[] = ABILITIES.map((a) => ({ [a]: 1 }));
/** An ability score increase: +2 to one score, or +1 to two. */
const INCREASES: Partial<Scores>[] = [...ABILITIES.map((a) => ({ [a]: 2 })), ...ABILITIES.flatMap((x, n) => ABILITIES.slice(n + 1).map((y) => ({ [x]: 1, [y]: 1 })))];

/**
 * The choices of `now`, with the ones that are new since `base` marked. Every issue the checker finds is next to one
 * field, or in `other` when there is no field for it.
 */
export function choicesFor(base: Build, now: Build, content: Content): { sections: Section[]; other: Issue[] } {
	const { sections, places } = describe(now, content, base);
	const fields = new Map(sections.flatMap((s) => s.fields.map((f) => [f.name, f])));
	const other: Issue[] = [];
	for (const issue of checkBuild(now, content.lookup)) {
		const about = issue.pick ?? issue.path ?? '';
		const place = places.get(`${issue.code} ${about}`) ?? places.get(about);
		const field = place && fields.get(place.field);
		if (!field) {
			other.push(issue);
			continue;
		}
		field.issues.push(issue);
		if ('options' in field && place.option && problems([issue]).length) block(field.options, place.option, issue.message, content);
	}

	const before = new Map((base === now ? sections : describe(base, content).sections).flatMap((s) => s.fields.map((f) => [f.name, f])));
	for (const s of sections) {
		for (const f of s.fields) {
			// A level never adds a score. Its fields only change when the split of the background's bonuses is settled.
			f.fresh = s.id !== 'scores' && isNew(f, before.get(f.name));
			if ('options' in f) f.options.sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked));
		}
		s.fresh = s.fields.some((f) => f.fresh);
		// The checker says nothing about a roll nobody entered, which counts as the average, so a new empty one is counted here.
		s.open = toSettle(s.fields.flatMap((f) => f.issues)).length + s.fields.filter((f) => f.kind === 'number' && f.fresh && f.value === null).length;
	}
	return { sections, other };
}

/** A field that wasn't there, one with room for more, or a level that went up. Another answer to the same question isn't new. */
function isNew(f: Field, before?: Field): boolean {
	if (!before) return true;
	if (f.kind === 'checks') return before.kind === 'checks' && f.count > before.count;
	return f.name.startsWith('level.') && f.kind === 'number' && before.kind === 'number' && f.value! > before.value!;
}

/** "Grappler: needs Strength 13." becomes "needs Strength 13", since it stands next to the name. */
function block(options: Option[], id: string, message: string, { lookup }: Content) {
	const o = options.find((x) => x.id === id);
	if (!o) return;
	const name = lookup(id)?.name ?? o.name;
	const said = message.replace(/\.$/, '');
	const why = said.startsWith(`${name}: `) ? said.slice(name.length + 2) : said.startsWith(`${name} needs `) ? said.slice(name.length + 1) : said;
	o.blocked = o.blocked ? `${o.blocked}; ${why}` : why;
}

/** The sections without their issues, and for each part of the build that an issue can be about, the field it's in. `base` is what the player started from. */
export function describe(b: Build, content: Content, base: Build = b): { sections: Section[]; places: Map<string, Place> } {
	const { lookup, catalog } = content;
	const sections: Section[] = [];
	const places = new Map<string, Place>();
	let fields: Field[] = [];

	type Extra = { help?: string; about?: string[] };
	const add = <K extends Field['kind']>(kind: K, name: string, label: string, rest: Omit<Extract<Field, { kind: K }>, 'kind' | 'name' | 'label' | 'help' | 'issues' | 'fresh'>, { help, about = [] }: Extra = {}) => {
		const field = { kind, name, label, ...(help && { help }), ...rest, issues: [], fresh: false } as unknown as Field;
		fields.push(field);
		for (const key of about) places.set(key, { field: name, ...(field.kind === 'select' && { option: field.value }) });
	};
	/** `called` is the name of the value for when it isn't one of the options: what is picked always stays in the list. */
	const select = (name: string, label: string, value: string, options: Option[], none?: string, extra?: Extra & { called?: string }) =>
		add('select', name, label, { value, options: keep(options, value ? [value] : [], extra?.called), ...(none && { none }) }, extra);
	const checks = (name: string, label: string, count: number, picked: string[], options: Option[], extra?: Extra & { atLeast?: boolean }) =>
		add('checks', name, label, { count, picked, options: keep(options, picked), ...(extra?.atLeast && { atLeast: true }) }, extra);
	function keep(options: Option[], picked: string[], called?: string): Option[] {
		const lost = [...new Set(picked)].filter((id) => !options.some((o) => o.id === id));
		return [...options, ...lost.map((id) => (lookup(id) ? option(lookup(id)!) : { id, name: called ?? id }))];
	}
	const section = (id: SectionId, help?: string) => {
		if (fields.length) sections.push({ id, title: TITLES[id], ...(help && { help }), ...(SUGGEST.includes(id) && { suggest: true }), fields, fresh: false, open: 0 });
		fields = [];
	};

	const className = (id: string) => CLASSES[id]?.name ?? id;
	const entriesOfType = (type: Entry['type']) => catalog.filter((e) => e.type === type);
	const classes = b.classes.filter((c, n) => b.classes.findIndex((x) => x.classId === c.classId) === n);
	const skillNames = (ids: string[]): Option[] => ids.map((id) => ({ id, name: skillName(id) })).sort(byName);
	const feats = b.feats.map((f, n) => ({ f, key: `feats.${n}` }));

	classFields();
	section('classes');
	featFields();
	section('feats');
	spellFields();
	section('spells');
	skillFields();
	section('skills');
	optionFields();
	section('options');
	originFields();
	section('origin');
	scoreFields();
	section('scores', b.bonusesIncluded ? `The scores already include the bonuses from ${lookup(b.backgroundId)?.name ?? 'the background'}. Say where they went, and the starting scores can be changed.` : undefined);
	return { sections, places };

	function classFields() {
		const level = totalLevel(b);
		for (const c of classes) {
			add('number', `level.${c.classId}`, `${className(c.classId)} level`, { value: c.level, min: 1, max: Math.max(1, 20 - level + c.level) }, { about: ['classes', `classes.${c.classId}`] });
			if (c.level >= SUBCLASS_LEVEL || c.subclassId) select(`subclass.${c.classId}`, `${className(c.classId)} subclass`, c.subclassId ?? '', subclassOptions(content, c.classId), UNDECIDED, { about: [`classes.${c.classId}.subclassId`] });
		}
		if (!classes.length) return;
		select('hpMethod', 'Hit points', b.hpMethod, [{ id: 'average', name: 'The average for each level' }, { id: 'rolled', name: 'Rolled' }]);
		if (b.hpMethod !== 'rolled') return;
		for (const [n, c] of classes.entries()) {
			const die = CLASSES[c.classId]?.hitDie ?? 8;
			for (let at = n ? 1 : 2; at <= c.level; at++) // the character's first level always gives the whole die
				add('number', `hp.${c.classId}.${at}`, `Hit point roll for ${className(c.classId)} ${at}`, { value: c.hpRolls?.[at - 1] ?? null, min: 1, max: die }, { help: `The roll of a d${die}, without Constitution. Empty counts as ${die / 2 + 1}, the average.` });
		}
	}

	function featFields() {
		const lists = new Set<string>();
		const from = (kind: FeatPick['from'], classId?: string) => feats.filter(({ f }) => f.from === kind && (!classId || f.classId === classId));

		const background = lookup(b.backgroundId);
		const given = background?.originFeat;
		const only = given && (given.id === MAGIC_INITIATE && !given.spellList ? MAGIC_INITIATE_LISTS.map(initiate) : [[given.id, given.spellList].filter(Boolean).join(':')]);
		slot('feat.background', { from: 'background' }, `Origin feat from ${background?.name ?? 'the background'}`, from('background'), () => only?.map((id) => ({ id, name: featName(id, lookup) })) ?? originFeatOptions(content), ['feats.background'], !!only);

		const species = lookup(b.speciesId);
		const [want, own] = [species?.originFeats ?? 0, from('species')];
		const slots = Math.max(want, own.length);
		for (let n = 0; n < slots; n++)
			slot(`feat.species.${n}`, { from: 'species' }, `Origin feat ${slots > 1 ? `${n + 1} ` : ''}from ${species?.name ?? 'the species'}`, own.slice(n, n + 1), () => originFeatOptions(content), n === own.length || (own.length > want && n === slots - 1) ? ['feats.species'] : []);

		for (const c of classes) {
			const rules = CLASSES[c.classId];
			const mine = from('level', c.classId);
			const levels = new Set([...(rules?.asiLevels ?? []).filter((l) => l <= c.level), ...mine.flatMap(({ f }) => f.classLevel ?? [])]);
			for (const at of [...levels].sort((x, y) => x - y))
				slot(`feat.${c.classId}.${at}`, { from: 'level', classId: c.classId, classLevel: at }, `${className(c.classId)} ${at} feat`, mine.filter(({ f }) => f.classLevel === at), () => levelFeats(c.classId, at), [`feats.${c.classId}.${at}`]);
			const styles = from('fighting-style', c.classId);
			// A second place opens once the first is filled. Styles without a place are with the last one.
			const places = Math.max(styles.length ? 1 : 0, Math.min(fightingStyles(c), styles.length + 1));
			for (let n = 0; n < places; n++) {
				const last = n === places - 1;
				slot(`feat.${c.classId}.style${n ? n + 1 : ''}`, { from: 'fighting-style', classId: c.classId }, `${n ? 'Second ' : ''}${className(c.classId)} Fighting Style`, styles.slice(n, last ? undefined : n + 1), () => featsOfKind((e) => e.featKind === 'fighting-style'), last ? [`feats.${c.classId}.fighting-style`] : []);
			}
		}

		function featsOfKind(fits: (e: Entry) => boolean): Option[] {
			return entriesOfType('feat').filter(fits).map(option).sort(byName);
		}
		/** The feats to offer at that level: `slot` blocks the ones whose needs aren't met. The ones that aren't general say what they are. */
		function levelFeats(classId: string, classLevel: number): Option[] {
			const { level } = momentOf(b, { from: 'level', classId, classLevel }, lookup);
			const called = (options: Option[], what: string) => options.map((o) => ({ ...o, name: o.name.endsWith(')') ? `${o.name.slice(0, -1)}, ${what})` : `${o.name} (${what})` }));
			return [
				...featsOfKind((e) => !e.featKind || e.featKind === 'general'),
				...called(originFeatOptions(content), 'origin feat'),
				...called(classes.some(fightingStyles) ? featsOfKind((e) => e.featKind === 'fighting-style') : [], 'Fighting Style feat'),
				...called(featsOfKind((e) => e.featKind === 'epic-boon' && (e.prereq?.minLevel ?? 19) <= level), 'epic boon')
			];
		}

		/**
		 * One place for a feat, then the choices inside it. A `given` feat is offered even when it's taken elsewhere.
		 * Only a broken build has more than one feat in a place: the first is shown.
		 */
		function slot(name: string, place: Pick<FeatPick, 'from' | 'classId' | 'classLevel'>, label: string, [here, ...extra]: typeof feats, offer: () => Option[], about: string[], given = false) {
			const others = b.feats.filter((x) => x !== here?.f);
			const rest = { ...b, feats: others };
			const then = momentOf(rest, place, lookup);
			const value = featId(here?.f);
			// Magic Initiate needs a new spell list each time; other feats repeat only if their entry says so.
			const free = (id: string) => !others.some((x) => (id.includes(':') ? featId(x) === id : x.featId === id && !lookup(id)?.repeatable));
			const options = offer().filter((o) => given || o.id === value || free(o.id)).map((o) => {
				const feat = lookup(o.id.split(':')[0]);
				const needs = feat && o.id !== value ? featPrereqProblems(feat, rest, then, lookup).filter((p) => !p.warning) : [];
				return needs.length ? { ...o, blocked: needs.map((p) => p.message).join('; ') } : o;
			});
			select(name, label, value, options, UNDECIDED, { about, called: featName(value, lookup) });
			for (const { key } of extra) places.set(key, { field: name });
			if (!here) return;
			places.set(here.key, { field: name, option: value });
			const feat = lookup(here.f.featId);
			for (const a of ABILITIES) if ((here.f.asi?.[a] || feat?.effects?.abilities?.[a]) && blamed(a, feat)) places.set(`scores.${a}`, { field: name, option: value });
			if (feat) inside(name, feat, here);
		}

		/** Whether a score that is too high can be due to this feat. An epic boon may go past 20, so another raise comes first. */
		function blamed(a: Ability, feat?: Entry): boolean {
			return feat?.featKind !== 'epic-boon' || !b.feats.some((x) => x.asi?.[a] && lookup(x.featId)?.featKind !== 'epic-boon');
		}

		/** The choices inside a feat. One it doesn't have shows only when something is filled in, so it can be taken out. */
		function inside(name: string, feat: Entry, { f, key }: (typeof feats)[number]) {
			const raises = raisesOf(feat);
			const raised = splitId(f.asi ?? {});
			if (raises || raised) {
				const ways = feat.id === ASI_FEAT ? INCREASES : ONE_UP.filter((asi) => raises?.some((a) => asi[a]));
				const tooHigh = (asi?: Partial<Scores>) => scoresOverCap({ ...b, feats: b.feats.map((x) => (x === f ? { ...f, asi } : x)) }, lookup);
				const already = tooHigh().map((o) => o.message); // because of something else
				const options = ways.map((asi): Option => {
					const raise = { id: splitId(asi), name: splitName(asi) };
					if (raise.id === raised) return raise;
					const over = tooHigh(asi).find((o) => asi[o.ability] && !already.includes(o.message));
					return over ? { ...raise, blocked: over.message.replace(/\.$/, '') } : raise;
				});
				select(`${name}.raise`, 'Raises', raised, options, raises && (feat.featKind || feat.raises) ? UNDECIDED : 'Nothing', {
					called: splitName(f.asi ?? {}),
					about: [...RAISE_CODES.map((code) => `${code} ${key}`), ...ABILITIES.filter((a) => f.asi?.[a] && blamed(a, feat)).map((a) => `scores.${a}`)]
				});
			}
			if (feat.skillOrExpertise || f.skill) {
				const has = skillsExceptFeatSkill(b, lookup);
				const options = skillNames(feat.skillOrExpertise ?? []).map((o) => (has.has(o.id) ? { ...o, name: `${o.name} (you get expertise)` } : o));
				select(`${name}.skill`, 'Skill', f.skill ?? '', options, UNDECIDED, { called: skillName(f.skill ?? ''), about: [`feat-skill ${key}`] });
			}
			if (feat.weaponMastery || f.mastery)
				select(`${name}.mastery`, 'Weapon mastery', f.mastery ?? '', named('weapon-mastery', f.mastery ? [f.mastery] : [], feat.weaponMastery ? weapons(() => true) : [], masteries((x) => x !== f)), UNDECIDED, { about: [`feat-mastery ${key}`, `option-unknown ${key}`] });
			if (feat.spellChoice) {
				const { count, what, fits } = featSpells(feat.spellChoice, b);
				spellChecks(`${name}.spells`, 'Spells', count, (p) => p.grantedBy === feat.id, entriesOfType('spell').filter(fits), { help: `Each is a ${what}.`, about: [`feat-spells ${key}`] });
			}
			if (feat.asks) add('text', `${name}.detail`, feat.asks, { value: f.detail ?? '', max: MOST_TEXT }, { about: [`feat-detail ${key}`] });

			const list = f.spellList;
			if (feat.id !== MAGIC_INITIATE || !list || !MAGIC_INITIATE_LISTS.includes(list) || lists.has(list)) return;
			lists.add(list);
			const own = (level: (n: number) => boolean) => (p: SpellPick) => p.grantedBy === initiate(list) && level(lookup(p.spellId)?.level ?? 0);
			const offer = (level: number) => entriesOfType('spell').filter((e) => e.level === level && e.classes?.includes(list));
			const full = b.spells.filter(own((n) => !n)).length === 2;
			spellChecks(`mi.${list}.cantrips`, `${featName(initiate(list), lookup)} cantrips`, 2, own((n) => !n), offer(0), { about: full ? [] : [`feat-spells ${key}`] });
			const first = b.spells.map((p, n) => ({ p, n })).filter(({ p }) => own((n) => n > 0)(p));
			select(`mi.${list}.spell`, `${featName(initiate(list), lookup)} level 1 spell`, first[0]?.p.spellId ?? '', spellList(offer(1), first.map(({ p }) => p.spellId), own((n) => n > 0)), UNDECIDED);
			if (full) places.set(`feat-spells ${key}`, { field: `mi.${list}.spell` });
			for (const { p, n } of first) places.set(`spells.${n}`, { field: `mi.${list}.spell`, option: p.spellId });
		}
	}

	/** Spells to choose from, plus the ones already picked. Those the character also has from somewhere else say so. */
	function spellList(offered: Entry[], picked: string[], mine: (p: SpellPick) => boolean): Option[] {
		const owned = new Set([...b.spells.filter((p) => !mine(p)).map((p) => p.spellId), ...grantedSpells(b, lookup).map((g) => g.spellId)]);
		return markOwned(keep(offered.map(option), picked).sort(byName), owned);
	}
	function spellChecks(name: string, label: string, count: number, mine: (p: SpellPick) => boolean, offered: Entry[], extra: Extra & { atLeast?: boolean } = {}) {
		const own = b.spells.map((p, n) => ({ p, n })).filter(({ p }) => mine(p));
		const picked = own.map(({ p }) => p.spellId);
		checks(name, label, count, picked, spellList(offered, picked, mine), extra);
		for (const { p, n } of own) places.set(`spells.${n}`, { field: name, option: p.spellId });
	}

	function spellFields() {
		const strays = [...new Set(b.spells.flatMap((p) => p.classId ?? []))].filter((id) => !classes.some((c) => c.classId === id)); // of a class the character doesn't have
		for (const c of [...classes, ...strays.map((classId): ClassLevel => ({ classId, level: 0 }))]) {
			const { classId } = c;
			const counted = !!CLASSES[classId]?.prepared;
			const { kind } = casterOf(classId, c.subclassId, lookup);
			const casts = c.level > 0 && kind !== 'none';
			const want = counted ? spellCounts(b, classId, lookup) : { cantrips: casts ? NO_COUNT : 0, prepared: casts ? NO_COUNT : 0, book: 0 };
			const unplaced = UNPLACED.find((x) => (x.id === classId || x.id === c.subclassId) && c.level >= x.level)?.help;
			const help = casts && !counted ? "The app doesn't know how many this subclass gets." : undefined;
			const own = classSpells(b, classId, lookup);
			const offer = (from: number, to: number) => (casts ? entriesOfType('spell').filter((e) => (e.level ?? 0) >= from && (e.level ?? 0) <= to && onSpellList(e, c, lookup)) : []);
			const learned = (first: boolean) => (p: SpellPick) => p.classId === classId && !lookup(p.spellId)?.level === first;

			if (want.cantrips || own.cantrips.length) spellChecks(`cantrips.${classId}`, `${className(classId)} cantrips`, want.cantrips, learned(true), offer(0, 0), { help, about: [`cantrip-count spells.${classId}`] });
			const levelled = offer(1, maxSpellLevel(kind, c.level));
			if (want.book) {
				spellChecks('book.wizard', 'Spellbook', want.book, learned(false), levelled, { atLeast: true, help: 'The book can hold more: spells can be copied into it.', about: ['spellbook spells.wizard'] });
				checks('prepared.wizard', 'Wizard prepared spells', want.prepared, own.levelled.filter((p) => p.prepared).map((p) => p.spellId), spellList([], own.levelled.map((p) => p.spellId), learned(false)), { help: 'Only spells in the spellbook can be prepared.', about: ['spell-count spells.wizard'] });
			} else if (want.prepared || own.levelled.length) {
				spellChecks(`prepared.${classId}`, `${className(classId)} prepared spells`, want.prepared, learned(false), levelled, { help: help ?? unplaced, about: [`spell-count spells.${classId}`] });
			}
		}

		// A spell with a field of its own already has a place by now.
		const rest = b.spells.map((p, n) => ({ p, n })).filter(({ n }) => !places.has(`spells.${n}`));
		if (!rest.length) return;
		const sources = (id: string) => [...new Set(rest.filter(({ p }) => p.spellId === id).map(({ p }) => (p.grantedBy ? (lookup(p.grantedBy)?.name ?? featName(p.grantedBy, lookup)) : 'an unknown source')))].join(', ');
		const picked = rest.map(({ p }) => p.spellId);
		checks('granted', 'Spells from other features', picked.length, picked, keep([], picked).map((o) => ({ ...o, name: `${o.name} (from ${sources(o.id)})` })).sort(byName), { help: 'These can only be removed.' });
		for (const { p, n } of rest) places.set(`spells.${n}`, { field: 'granted', option: p.spellId });
	}

	function skillFields() {
		const given = skillsExceptFeatSkill({ ...b, skills: [] }, lookup);
		const picks = skillPicks(b, lookup);
		const chosen = [...new Set(b.skills)];
		skillChecks('skills', 'Skills', chosen, picks, (skills) => skillPicks({ ...b, skills }, lookup), Object.keys(SKILLS).filter((s) => !given.has(s)), given);
		for (const [n, s] of b.skills.entries()) places.set(`skills.${n}`, { field: 'skills', option: s });

		// A feat can give expertise by itself, without using a pick.
		const expert = expertSkills({ ...b, expertise: [] }, lookup);
		skillChecks('expertise', 'Expertise', [...new Set(b.expertise)], expertisePicks(b, lookup), (expertise) => expertisePicks({ ...b, expertise }, lookup), [...skillProficiencies(b, lookup)].filter((s) => s in SKILLS), expert);
	}

	function skillChecks(name: 'skills' | 'expertise', label: string, picked: string[], picks: ReturnType<typeof skillPicks>, after: (chosen: string[]) => ReturnType<typeof skillPicks>, offered: string[], owned: Set<string>) {
		const count = picks.slots.length - picks.idle.length;
		if (!count && !picked.length) return;
		const allowed = offered.filter((s) => picked.includes(s) || picks.slots.some((x) => !x.from || x.from.includes(s)));
		const room = picks.open.length + picks.spare.length > 0;
		const lost = picked.filter((s) => !allowed.includes(s));
		const options = markOwned(skillNames([...allowed, ...lost]), owned).map((o) =>
			room && !picked.includes(o.id) && after([...picked, o.id]).unplaced.length > picks.unplaced.length ? { ...o, blocked: "the picks that are left don't allow it" } : o
		);
		const tools = picks.slots.filter((s) => s.optional).length;
		// A skill that something else gives as well doesn't use up a pick.
		const free = name === 'skills' ? picked.filter((s) => owned.has(s)).length : 0;
		checks(name, label, count + free, picked, options, { help: tools ? `You can take tools instead of ${tools} of these. Leave those picks empty, and name the tools in your note.` : undefined, about: [name] });
		for (const s of picked) places.set(`${name}.${s}`, { field: name, option: s });
	}

	function weapons(fits: (w: NonNullable<Entry['weapon']>) => boolean): Entry[] {
		return catalog.filter((e) => e.type === 'equipment' && e.weapon && fits(e.weapon));
	}
	/** The weapon masteries the character has apart from the ones a field is about. */
	function masteries(others: (x: FeatPick | Build['options'][number]) => boolean): string[] {
		return [...b.options.filter((o) => o.group === 'weapon-mastery' && others(o)).map((o) => o.name), ...b.feats.filter(others).flatMap((f) => f.mastery ?? [])];
	}

	/** Options a build stores by name. The picked ones keep the name they were stored with. */
	function named(group: string, picked: string[], offered: Entry[], owned: string[] = [], needs: (e: Entry) => string[] = () => []): Option[] {
		const key = (name: string) => optionKey(group, name);
		const taken = new Set(picked.map(key));
		const known = new Set(picked.map((id) => lookup(key(id))));
		const has = new Set(owned.map(key));
		const show = (id: string, e?: Entry): Option => {
			// A stored name can end with a detail, such as which cantrip it is for.
			const name = e ? `${key(id) === key(e.name) ? e.name : id}${e.weapon ? ` (${e.weapon.mastery})` : ''}` : `${id} (not in the library)`;
			return { id, name: has.has(key(id)) ? `${name} (you already have it)` : name, ...(e?.repeatable && { repeatable: true }) };
		};
		const fresh = [...new Map(offered.map((e) => [key(e.name), e])).values()].filter((e) => !taken.has(key(e.name)) && (e.repeatable || !known.has(e))).map((e) => {
			const need = needs(e);
			return need.length ? { ...show(e.name, e), blocked: `needs ${need.join(' and ')}` } : show(e.name, e);
		});
		return [...[...new Set(picked)].map((id) => show(id, lookup(key(id)))), ...fresh].sort(byName);
	}

	function optionFields() {
		const all = b.options.map((o, n) => ({ o, n }));
		const ids = new Set([...classes.map((c) => c.classId), ...b.options.map((o) => o.classId)]);
		for (const classId of ids) {
			const level = classes.find((c) => c.classId === classId)?.level ?? 0;
			const table = CLASSES[classId]?.picks ?? {};
			for (const group of new Set([...Object.keys(table), ...b.options.filter((o) => o.classId === classId).map((o) => o.group)])) {
				const count = optionCount(b, classId, group);
				const own = all.filter(({ o }) => o.classId === classId && o.group === group);
				if (!count && !own.length) continue;
				const name = `options.${classId}.${group}`;
				const picked = own.map(({ o }) => o.name);
				const found = picked.flatMap((x) => lookup(optionKey(group, x)) ?? []);
				const fixed = FIXED_OPTIONS[group];
				const weapon = group === 'weapon-mastery';
				const options = fixed
					? [...fixed, ...picked.filter((x) => !fixed.includes(x))].map((x) => ({ id: x, name: fixed.includes(x) ? x : `${x} (not in the library)` }))
					: named(group, picked, weapon ? weapons((w) => canMaster(classId, w)) : catalog.filter((e) => e.type === 'class-option' && e.group === group), weapon ? masteries((x) => !own.some(({ o }) => o === x)) : [], (e) => optionNeeds(e, classId, level, found, lookup).map((x) => x.need));
				const label = groupName(group);
				checks(name, `${className(classId)} ${label}`, count, picked, options, { about: [`options.${classId}/${group}`] });
				for (const { o, n } of own) places.set(`options.${n}`, { field: name, option: o.name });
			}
		}
	}

	function originFields() {
		const species = lookup(b.speciesId);
		const all = (type: Entry['type'], fits: (e: Entry) => boolean = () => true) => entriesOfType(type).filter(fits).map(option).sort(byName);
		select('species', 'Species', b.speciesId, all('species'), undefined, { about: ['speciesId'] });
		const lineages = all('lineage', (e) => e.parent === b.speciesId);
		if (species?.needsLineage || lineages.length || b.lineageId) select('lineage', 'Lineage', b.lineageId ?? '', lineages, species?.needsLineage ? UNDECIDED : 'No lineage', { about: ['lineageId'] });
		const waits = b.bonusesIncluded && `say first where the bonuses from ${lookup(b.backgroundId)?.name ?? 'the background'} went`;
		const backgrounds = all('background').map((o) => (waits && o.id !== b.backgroundId ? { ...o, blocked: waits } : o));
		select('background', 'Background', b.backgroundId, backgrounds, undefined, { about: ['backgroundId'] });
	}

	function scoreFields() {
		const start = b.bonusesIncluded ? ['baseScores', ...ABILITIES.map((a) => `baseScores.${a}`)] : [];
		const methods = (Object.keys(METHODS) as Build['abilityMethod'][]).filter((m) => m !== 'manual' || b.abilityMethod === 'manual');
		select('method', 'How the scores were made', b.abilityMethod, methods.map((id) => ({ id, name: METHODS[id] })), undefined, { about: b.bonusesIncluded ? [] : ['baseScores'] });
		// Undecided means the old background's bonuses are in the scores again, so not with another background.
		const settled = base.bonusesIncluded && !b.bonusesIncluded && b.backgroundId !== base.backgroundId;
		select('split', 'Background bonuses', splitId(b.backgroundBonuses), splitOptions(b, lookup), settled ? undefined : UNDECIDED, { called: splitName(b.backgroundBonuses), about: ['backgroundBonuses', ...start] });
		const unplaced = ABILITIES.filter((a) => !places.has(`scores.${a}`)); // no feat raised it
		if (b.bonusesIncluded) {
			for (const a of unplaced) places.set(`scores.${a}`, { field: 'split' });
			return;
		}
		const [min, max] = { 'point-buy': [8, 15], 'standard-array': [8, 15], rolled: [3, 18], manual: [1, 30] }[b.abilityMethod];
		for (const a of ABILITIES) add('number', `base.${a}`, ABILITY_NAMES[a], { value: b.baseScores[a], min, max }, { about: [`baseScores.${a}`, ...(unplaced.includes(a) ? [`scores.${a}`] : [])] });
	}
}
