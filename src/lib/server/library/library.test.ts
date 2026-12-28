// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canEdit, canSee, entryIdsIn, likePattern, newEntryId, parseEntry, parseNotes, toValues, type FindEntry } from './core.ts';
import type { EntryType, FormValues } from '../../library/fields.ts';
import type { Build } from '../../rules/types.ts';

const find: FindEntry = (id) =>
	({ dwarf: { type: 'race' as const }, 'eldritch-knight': { type: 'subclass' as const, classes: ['fighter'] }, fireball: { type: 'spell' as const } })[id];

const form = (o: Record<string, string | string[]>): FormValues => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v].flat()]));
const basics = { name: 'Test', source: 'Homebrew', summary: 'Does a thing.' };
const parse = (type: EntryType, o: Record<string, string | string[]>) => parseEntry(type, form({ ...basics, ...o }), find);
const good = (type: EntryType, o: Record<string, string | string[]>) => {
	const r = parse(type, o);
	assert.ok(r.ok, r.ok ? '' : r.problems.join(' '));
	return r.value;
};
const bad = (type: EntryType, o: Record<string, string | string[]>, message: RegExp) => {
	const r = parse(type, o);
	assert.ok(!r.ok, 'expected a problem');
	assert.match(r.problems.join('\n'), message);
};

test('a spell keeps its fields, class lists and subclass lists', () => {
	const v = good('spell', { level: '3', classes: ['wizard', 'sorcerer'], subclassLists: 'fighter:eldritch-knight', school: 'Evocation', range: '150 feet', ritual: 'on' });
	assert.deepEqual(v.data.classes, ['wizard', 'sorcerer', 'fighter:eldritch-knight']);
	assert.equal(v.data.level, 3);
	assert.equal(v.data.ritual, true);
	assert.equal(v.data.concentration, false);
});

test('a cantrip is level 0, not missing', () => {
	assert.equal(good('spell', { level: '0', classes: 'wizard' }).data.level, 0);
	bad('spell', { classes: 'wizard' }, /spell level/i);
});

test('a spell needs a real class and a real subclass list', () => {
	bad('spell', { level: '1' }, /at least one class/);
	bad('spell', { level: '1', classes: 'artificer' }, /Classes: pick/);
	bad('spell', { level: '1', classes: 'wizard', subclassLists: 'wizard:eldritch-knight' }, /Subclass spell lists/);
	bad('spell', { level: '1', classes: 'wizard', subclassLists: 'fighter:fireball' }, /Subclass spell lists/);
});

test('a feat keeps prerequisites and bonuses, and leaves out blanks and zeros', () => {
	const v = good('feat', { prereqMode: 'any', 'prereq.int': '13', 'prereq.wis': '13', minLevel: '4', spellcasting: 'on', ac: '1', initiative: '0', 'save.wis': '', 'skill.stealth': '2', skillProf: 'stealth' });
	assert.deepEqual(v.data, {
		prereq: { anyAbility: { int: 13, wis: 13 }, minLevel: 4, spellcasting: true },
		effects: { ac: 1, skills: { stealth: 2 }, skillProficiencies: ['stealth'] }
	});
});

test('numbers must be whole and in range', () => {
	for (const ac of ['1.5', 'one', '99', '1e1']) bad('feat', { ac }, /Armor class: enter a whole number/);
	bad('spell', { level: '10', classes: 'wizard' }, /Spell level/);
});

test('fields of other types are ignored', () => {
	assert.deepEqual(good('equipment', { cost: '5 gp', ac: '9', level: '3' }).data, { category: undefined, cost: '5 gp', weight: undefined });
});

test('a subrace needs a race, a subclass feature needs a subclass and takes its class', () => {
	assert.equal(good('subrace', { parent: 'dwarf', 'racial.wis': '1' }).data.parent, 'dwarf');
	bad('subrace', { parent: 'fireball' }, /Pick the race/);
	bad('subrace', {}, /Pick the race/);
	assert.deepEqual(good('subclass-feature', { parent: 'eldritch-knight', level: '7' }).data.classes, ['fighter']);
});

test('a casting subclass needs its ability', () => {
	assert.deepEqual(good('subclass', { class: 'rogue', caster: 'on', castAbility: 'int' }).data.effects, { caster: 'third', castAbility: 'int' });
	bad('subclass', { class: 'rogue', caster: 'on' }, /spellcasting ability/);
	bad('subclass', {}, /Pick the class/);
});

test('classes cannot be added', () => bad('class', {}, /can't be added/));

test('name, source, and a summary or link are needed', () => {
	bad('background', { name: ' ' }, /Enter a name/);
	bad('background', { source: '' }, /Enter a source/);
	bad('background', { summary: '' }, /summary, a rules link/);
	assert.equal(good('background', { summary: '', wikidotUrl: 'https://dnd5e.wikidot.com/background:sage' }).summary, null);
});

test('only wikidot web links are accepted', () => {
	for (const wikidotUrl of ['javascript:alert(1)//dnd5e.wikidot.com', 'https://evil.test/wikidot.com', 'https://notwikidot.com/', 'https://wikidot.com@evil.test/', 'data:text/html,x', 'dnd5e.wikidot.com/feat:x'])
		bad('background', { wikidotUrl }, /Rules link/);
	assert.equal(parseNotes(form({ wikidotUrl: 'javascript:alert(1)' })).ok, false);
	assert.deepEqual(parseNotes(form({ summary: '  two\n lines ' })), { ok: true, value: { summary: 'two lines', wikidotUrl: null } });
});

test('editing without changes keeps an entry the same', () => {
	const cases: [EntryType, Record<string, string | string[]>][] = [
		['feat', { prereqMode: 'all', 'prereq.str': '13', proficiency: 'heavy armor', 'ability.str': '1', ac: '1', speedBonus: '10', 'save.con': '1', 'passive.insight': '5', saveProf: ['con', 'wis'] }],
		['spell', { level: '0', classes: ['wizard'], subclassLists: 'fighter:eldritch-knight', school: 'Illusion', concentration: 'on' }],
		['race', { speed: '30', 'racial.dex': '2', 'racial.str': '-2', skillProf: 'perception' }],
		['subclass', { class: 'fighter', caster: 'on', castAbility: 'int' }],
		['magic-item', { category: 'Ring', rarity: 'Rare', attunement: 'on', ac: '1' }]
	];
	for (const [type, o] of cases) {
		const v = good(type, o);
		const again = parseEntry(type, toValues(v), find);
		assert.deepEqual(again, { ok: true, value: v });
	}
});

test('who can see and edit', () => {
	const dm = { id: 'd', role: 'dm' as const };
	const sam = { id: 's', role: 'player' as const };
	const kit = { id: 'k', role: 'player' as const };
	for (const status of ['suggested', 'declined'] as const) {
		const e = { status, suggestedBy: 's' };
		assert.deepEqual([dm, sam, kit].map((v) => canSee(v, e)), [true, true, false]);
		assert.deepEqual([dm, sam, kit].map((v) => canEdit(v, e)), [true, true, false]);
	}
	const approved = { status: 'approved' as const, suggestedBy: 's' };
	assert.deepEqual([dm, sam, kit].map((v) => canSee(v, approved)), [true, true, true]);
	assert.deepEqual([dm, sam, kit].map((v) => canEdit(v, approved)), [true, false, false]);
});

test('every entry a build uses is found', () => {
	const b = {
		raceId: 'elf', subraceId: 'high-elf', backgroundId: 'sage',
		classes: [{ classId: 'wizard', level: 4, subclassId: 'evocation' }, { classId: 'rogue', level: 1 }],
		choices: [{ classId: 'wizard', classLevel: 4, kind: 'feat', featId: 'alert' }],
		spells: [{ classId: 'wizard', spellId: 'fireball' }]
	} as unknown as Build;
	assert.deepEqual([...entryIdsIn(b)].sort(), ['alert', 'elf', 'evocation', 'fireball', 'high-elf', 'sage']);
});

test('search text is matched literally, and new ids stay clear of SRD ids', () => {
	assert.equal(likePattern('50%_\\'), '%50\\%\\_\\\\%');
	assert.match(newEntryId('Élan: Fire Ball!'), /^hb-e-lan-fire-ball-[0-9a-f]{8}$|^hb-elan-fire-ball-[0-9a-f]{8}$/);
	assert.match(newEntryId('火'), /^hb-[0-9a-f]{8}$/);
	assert.notEqual(newEntryId('A'), newEntryId('A'));
});
