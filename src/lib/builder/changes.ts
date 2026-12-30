// Comparing two builds or two sheets. Kept free of the server and the database, so a page can use it too.
// Tested in ./builder.test.ts, ../server/party/settle.test.ts and party.test.ts.
import { ABILITIES, ABILITY_NAMES, CLASSES, MAGIC_INITIATE, bonusSplits, computeSheet, type Sheet } from '../rules/index.ts';
import type { Build, FeatPick, Lookup, Scores, SpellPick } from '../rules/types.ts';
import { signed, skillName } from '../library/fields.ts';
import { METHODS, classSpells, featId, featName, groupName, minus, splitName } from './options.ts';

/** The numbers a sheet shows; any it doesn't show are left out. */
export interface SheetNumbers extends Partial<Pick<Sheet, 'scores' | 'hp' | 'ac' | 'initiative' | 'speed' | 'proficiency'>> {
	saves?: Partial<Scores>;
	skills?: Record<string, number>;
	passive?: Partial<Sheet['passive']>;
	saveDc?: Record<string, number>; // by class id
	spellAttack?: Record<string, number>;
	slots?: number[]; // slots[0] = level 1
	pact?: { count: number; level: number };
}

export interface NumberPair {
	label: string;
	theirs: string;
	ours: string;
	path: string;
}

/** The numbers that aren't the same on both sheets. Numbers the other sheet doesn't show are skipped. */
export function numberPairs(theirs: SheetNumbers, sheet: Sheet): NumberPair[] {
	const out: NumberPair[] = [];
	const ours = numbersOf(sheet);
	const say = (label: string, a: string | undefined, b: string | undefined, path: string) => {
		if (a !== undefined && a !== b) out.push({ label, theirs: a, ours: b ?? 'none', path });
	};
	const plain = (n?: number) => n?.toString();
	const sign = (n?: number) => (n === undefined ? undefined : signed(n));

	for (const a of ABILITIES) say(ABILITY_NAMES[a], plain(theirs.scores?.[a]), plain(ours.scores![a]), `scores.${a}`);
	say('Hit points', plain(theirs.hp), plain(ours.hp), 'hp');
	say('Armor class', plain(theirs.ac), plain(ours.ac), 'ac');
	say('Initiative', sign(theirs.initiative), sign(ours.initiative), 'initiative');
	say('Speed', plain(theirs.speed), plain(ours.speed), 'speed');
	say('Proficiency bonus', sign(theirs.proficiency), sign(ours.proficiency), 'proficiency');
	for (const a of ABILITIES) say(`${ABILITY_NAMES[a]} saving throw`, sign(theirs.saves?.[a]), sign(ours.saves![a]), `saves.${a}`);
	for (const [s, n] of Object.entries(theirs.skills ?? {})) say(skillName(s), sign(n), sign(ours.skills![s]), `skills.${s}`);
	for (const p of ['perception', 'insight', 'investigation'] as const) say(`Passive ${skillName(p)}`, plain(theirs.passive?.[p]), plain(ours.passive![p]), `passive.${p}`);
	for (const [id, n] of Object.entries(theirs.saveDc ?? {})) say(`${CLASSES[id]?.name ?? id} spell save DC`, plain(n), plain(ours.saveDc![id]), `saveDc.${id}`);
	for (const [id, n] of Object.entries(theirs.spellAttack ?? {})) say(`${CLASSES[id]?.name ?? id} spell attack`, sign(n), sign(ours.spellAttack![id]), `spellAttack.${id}`);
	const pact = (p?: { count: number; level: number } | null) => (p ? `${p.count} of level ${p.level}` : undefined);
	say('Spell slots', theirs.slots?.join(' / ') || undefined, ours.slots?.join(' / ') || undefined, 'slots');
	say('Pact slots', pact(theirs.pact), pact(ours.pact), 'pact');
	return out;
}

/** A sheet's numbers, in the shape another sheet is compared in. */
export const numbersOf = (s: Sheet): SheetNumbers => ({
	scores: s.scores,
	hp: s.hp,
	ac: s.ac,
	initiative: s.initiative,
	speed: s.speed,
	proficiency: s.proficiency,
	saves: Object.fromEntries(ABILITIES.map((a) => [a, s.saves[a].bonus])),
	skills: Object.fromEntries(Object.entries(s.skills).map(([k, v]) => [k, v.bonus])),
	passive: s.passive,
	saveDc: Object.fromEntries(s.casting.map((c) => [c.classId, c.saveDc])),
	spellAttack: Object.fromEntries(s.casting.map((c) => [c.classId, c.attack])),
	slots: s.slots.slots,
	pact: s.slots.pact ?? undefined
});

export interface Change {
	label: string;
	before: string; // empty: nothing there
	after: string;
}

/** What is different between two builds, in words: the choices, and the numbers that follow from them. */
export function buildChanges(before: Build, after: Build, lookup: Lookup): { choices: Change[]; numbers: Change[] } {
	const [x, y] = [choicesOf(before, before, lookup), choicesOf(after, before, lookup)];
	const choices = [...new Set([...y.keys(), ...x.keys()])].flatMap((label) => {
		const [old, now] = [x.get(label) ?? [], y.get(label) ?? []];
		const [gone, fresh] = [without(old, now), without(now, old)];
		return gone.length || fresh.length ? [{ label, before: gone.join(', '), after: fresh.join(', ') }] : [];
	});
	const [was, is] = [computeSheet(before, lookup), computeSheet(after, lookup)];
	const numbers = numberPairs(numbersOf(was), is).map((p) => ({ label: p.label, before: p.theirs, after: p.ours }));
	const fresh = numberPairs(numbersOf(is), was).filter((p) => p.ours === 'none').map((p) => ({ label: p.label, before: '', after: p.theirs }));
	return { choices, numbers: [...numbers, ...fresh] };
}

/** What is left of a list after taking out another. Something picked twice counts twice. */
function without(list: string[], taken: string[]): string[] {
	const left = [...taken];
	return list.filter((v) => {
		const at = left.indexOf(v);
		if (at >= 0) left.splice(at, 1);
		return at < 0;
	});
}

/** "War Caster (+1 Wisdom)": a feat with the choices inside it, apart from its spells. */
export function featChoice(f: FeatPick, lookup: Lookup): string {
	const inside = [splitName(f.asi ?? {}), f.skill && skillName(f.skill), f.mastery, f.detail && `${lookup(f.featId)?.asks ?? 'Choice'}: ${f.detail}`].filter(Boolean);
	return `${featName(featId(f), lookup)}${inside.length ? ` (${inside.join(', ')})` : ''}`;
}

/** Starting scores that were changed. When the old build had the bonuses included and the background is the same, they follow from the split. */
function startingScores(b: Build, before: Build, lookup: Lookup): string[] {
	const was = before.baseScores;
	const changed = (start: Scores) => ABILITIES.filter((a) => b.baseScores[a] !== start[a]).map((a) => `${ABILITY_NAMES[a]} ${b.baseScores[a]} instead of ${start[a]}`);
	if (!before.bonusesIncluded) return changed(was);
	if (b.backgroundId === before.backgroundId) return changed(minus(was, b.backgroundBonuses));
	// With another background, nothing else says where the bonuses of the old one went.
	const old = lookup(before.backgroundId);
	const name = old?.name ?? before.backgroundId;
	const split = bonusSplits(old?.abilityOptions).find((s) => !changed(minus(was, s)).length);
	if (split) return [`Without ${splitName(split)} from ${name}`];
	const list = (s: Scores) => ABILITIES.map((a) => s[a]).join(', ');
	return [`${list(b.baseScores)}. They were ${list(was)} with the bonuses from ${name}, and those don't explain the difference`];
}

function choicesOf(b: Build, imported: Build, lookup: Lookup): Map<string, string[]> {
	const out = new Map<string, string[]>();
	const put = (label: string, ...values: string[]) => out.set(label, [...(out.get(label) ?? []), ...values.filter(Boolean)]);
	const spell = (p: SpellPick) => lookup(p.spellId)?.name ?? p.spellId;

	const nameOf = (id?: string) => (id ? (lookup(id)?.name ?? id) : '');
	const className = (id: string) => CLASSES[id]?.name ?? id;

	put('Species', nameOf(b.speciesId));
	put('Lineage', nameOf(b.lineageId));
	put('Background', nameOf(b.backgroundId));
	put('Background bonuses', splitName(b.backgroundBonuses));
	put('Score method', METHODS[b.abilityMethod]);
	put('Starting scores', ...startingScores(b, imported, lookup));
	put('Classes', ...b.classes.map((c) => `${className(c.classId)} ${c.level}`));
	put('Starting class', className(b.classes[0]?.classId ?? ''));
	put('Hit point method', b.hpMethod === 'rolled' ? 'Rolled' : 'Average');
	if (b.hpMethod === 'rolled') put('Hit point rolls', ...b.classes.flatMap((c) => (c.hpRolls ?? []).slice(0, c.level).flatMap((roll, i) => (roll ? [`${className(c.classId)} ${i + 1}: ${roll}`] : []))));
	put('Origin feats', ...b.feats.filter((f) => f.from === 'background' || f.from === 'species').map((f) => featChoice(f, lookup)));
	for (const c of b.classes) put(`${className(c.classId)} subclass`, nameOf(c.subclassId));
	for (const f of b.feats.filter((x) => x.from === 'level').sort((x, y) => (x.classLevel ?? 0) - (y.classLevel ?? 0))) put(`${className(f.classId ?? '')} ${f.classLevel} feat`, featChoice(f, lookup));
	for (const f of b.feats) if (f.from === 'fighting-style') put(`${className(f.classId ?? '')} Fighting Style`, featChoice(f, lookup));
	put('Skills', ...b.skills.map(skillName));
	put('Expertise', ...b.expertise.map(skillName));
	for (const o of b.options) put(`${className(o.classId)} ${groupName(o.group)}`, o.name);
	for (const classId of new Set([...b.classes.map((c) => c.classId), ...b.spells.flatMap((p) => p.classId ?? [])])) {
		const { cantrips, levelled } = classSpells(b, classId, lookup);
		put(`${className(classId)} cantrips`, ...cantrips.map(spell));
		if (classId === 'wizard') put('Spellbook', ...levelled.map(spell));
		put(`${className(classId)} prepared spells`, ...(classId === 'wizard' ? levelled.filter((p) => p.prepared) : levelled).map(spell));
	}
	for (const p of b.spells) if (p.grantedBy) put(`Spells from ${p.grantedBy.startsWith(`${MAGIC_INITIATE}:`) ? featName(p.grantedBy, lookup) : (lookup(p.grantedBy)?.name ?? p.grantedBy)}`, spell(p));
	return out;
}
