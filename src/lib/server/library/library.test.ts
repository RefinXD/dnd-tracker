// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canEdit, canSee, entryIdsIn, likePattern, newEntryId, parseEntry, parseItemActions, parseNotes, toValues, type FindEntry } from './core.ts';
import type { EntryType, FormValues } from '../../library/fields.ts';
import type { Build } from '../../rules/types.ts';
import type { EntryData } from '../db/schema.ts';

const find: FindEntry = (id) =>
	({ dwarf: { type: 'species' as const }, tough: { type: 'feat' as const, featKind: 'origin' as const }, grappler: { type: 'feat' as const, featKind: 'general' as const }, 'magic-initiate': { type: 'feat' as const, featKind: 'origin' as const }, 'eldritch-knight': { type: 'subclass' as const, classes: ['fighter'] }, fireball: { type: 'spell' as const }, 'option-pact-of-the-blade': { type: 'class-option' as const, classes: ['warlock'], group: 'invocation' as const } })[id];

const spells: Record<string, string> = { guidance: 'Guidance', 'guiding-bolt': 'Guiding Bolt' };
const findSpell = (name: string) => Object.keys(spells).find((id) => spells[id].toLowerCase() === name.toLowerCase());
const nameOf = (id: string) => spells[id] ?? id;

const form = (o: Record<string, string | string[]>): FormValues => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v].flat()]));
const basics = { name: 'Test', source: 'Homebrew', summary: 'Does a thing.' };
const parse = (type: EntryType, o: Record<string, string | string[]>) => parseEntry(type, form({ ...basics, ...o }), find, findSpell);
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

test('a spell keeps its traits and damage types, in a fixed order', () => {
	const v = good('spell', { level: '3', classes: 'wizard', traits: ['control', 'damage'], damageTypes: ['Fire', 'Cold'] });
	assert.deepEqual([v.data.traits, v.data.damageTypes], [['damage', 'control'], ['Cold', 'Fire']]);
	const none = good('spell', { level: '3', classes: 'wizard' });
	assert.ok(!('traits' in none.data) && !('damageTypes' in none.data));
	bad('spell', { level: '3', classes: 'wizard', traits: 'tanking' }, /What it's good for: pick/);
	bad('spell', { level: '3', classes: 'wizard', traits: 'damage', damageTypes: 'Water' }, /Damage types: pick/);
	bad('spell', { level: '3', classes: 'wizard', traits: 'healing', damageTypes: 'Fire' }, /tick Damage too/);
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

test('a lineage needs a species, a subclass feature needs a subclass and takes its class', () => {
	assert.equal(good('lineage', { parent: 'dwarf' }).data.parent, 'dwarf');
	bad('lineage', { parent: 'fireball' }, /Pick the species/);
	bad('lineage', {}, /Pick the species/);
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
		['spell', { level: '0', classes: ['wizard'], subclassLists: 'fighter:eldritch-knight', school: 'Illusion', concentration: 'on', traits: ['damage', 'utility'], damageTypes: 'Psychic' }],
		['species', { speed: '30', skillProf: 'perception', skillPicks: '1', skillFrom: ['insight', 'survival'], originFeats: '1' }],
		['feat', { featKind: 'origin', repeatable: 'on', skillPicks: '3', skillOrTool: 'on', initiativeProficiency: 'on' }],
		['background', { abilityOptions: ['str', 'dex', 'con'], originFeat: 'magic-initiate:druid', skillPicks: '2' }],
		['background', { originFeat: 'tough' }],
		['subclass', { class: 'wizard', savant: 'on', unarmoredAbility: 'int', grantedSpells: '3: Guidance, Guiding Bolt\n5: guidance' }],
		['subclass', { class: 'fighter', caster: 'on', castAbility: 'int' }],
		['magic-item', { category: 'Ring', rarity: 'Rare', attunement: 'on', ac: '1' }],
		['feat', { featKind: 'general', raises: ['int', 'wis'], saveFromRaise: 'on', expertisePicks: '1', skillOrExpertise: ['arcana', 'history'], spellPicks: '1', spellPickLevel: '1', spellPickSchools: ['Divination', 'Enchantment'], weaponMastery: 'on', asks: 'Damage type' }],
		['feat', { spellPicks: 'proficiency', spellPickLevel: '1', spellPickRitual: 'on' }],
		['class-option', { group: 'invocation', level: '5', needs: 'option-pact-of-the-blade', repeatable: 'on', reminder: 'needs a warlock cantrip' }],
		['class-option', { group: 'metamagic' }],
		['feat', { featKind: 'fighting-style', acInArmor: '1', mediumDexCap: '3', training: ['medium', 'shield'], martial: 'on' }],
		['subclass', { class: 'bard', training: ['medium', 'shield'], martial: 'on' }],
		['equipment', { category: 'Odd blade', cost: '5 gp', weaponKind: 'martial', weaponRanged: 'on', weaponProperties: ['heavy', 'two-handed'], mastery: 'Slow' }],
		['equipment', { weaponKind: 'simple', weaponProperties: ['thrown', 'versatile'], mastery: 'Sap', weaponDamage: '1d6', weaponDamageType: 'piercing', weaponTwoHands: '1d8', weaponRange: '20', weaponLongRange: '60' }],
		['subclass-feature', { parent: 'eldritch-knight', level: '7', actionKind: 'bonus' }],
		['class-feature', { class: 'fighter', level: '2', actionKind: 'action' }],
		['feat', { featKind: 'general', actionKind: 'reaction' }],
		['magic-item', { rarity: 'Rare', actionKind: 'action' }],
		['equipment', { armorKind: 'heavy', armorBase: '16', armorStrength: '13' }],
		['equipment', { armorKind: 'shield' }],
		['magic-item', { rarity: 'Rare', weaponKind: 'simple', mastery: 'Topple' }],
		['magic-item', { rarity: 'Rare', armorKind: 'light', armorBase: '12' }]
	];
	for (const [type, o] of cases) {
		const v = good(type, o);
		const again = parseEntry(type, toValues(v, nameOf), find, findSpell);
		assert.deepEqual(again, { ok: true, value: v });
	}
});

test('a feat keeps what it asks the player to choose', () => {
	assert.deepEqual(
		good('feat', { raises: ['int', 'wis', 'cha'], saveFromRaise: 'on', expertisePicks: '1', skillOrExpertise: ['arcana', 'nature'], spellPicks: '2', spellPickLevel: '1', spellPickSchools: 'Illusion', weaponMastery: 'on', asks: ' Damage  type ' }).data,
		{ raises: ['int', 'wis', 'cha'], saveFromRaise: true, expertiseChoice: { count: 1 }, skillOrExpertise: ['arcana', 'nature'], spellChoice: { count: 2, level: 1, schools: ['Illusion'] }, weaponMastery: true, asks: 'Damage type' }
	);
	assert.deepEqual(good('feat', { spellPicks: 'proficiency', spellPickLevel: '1', spellPickRitual: 'on' }).data, { spellChoice: { count: 'proficiency', level: 1, ritual: true } });
	assert.deepEqual(good('feat', { expertisePicks: '0', spellPicks: '', asks: '' }).data, {});
});

test('saving a feat keeps the spells it always gives', () => {
	const feat = { ...basics, wikidotUrl: null, data: { raises: ['int' as const], spells: [{ level: 1, spellId: 'guidance' }] } };
	const again = parseEntry('feat', toValues(feat, nameOf), find, findSpell);
	assert.deepEqual(again.ok && again.value.data, feat.data);
});

test('saving equipment or a magic item keeps its weapon, armor and shield', () => {
	const gear: Partial<EntryData>[] = [
		{ weapon: { kind: 'martial', ranged: false, properties: ['finesse', 'light', 'thrown'], mastery: 'Nick' } },
		{ weapon: { kind: 'simple', ranged: true, properties: [], mastery: 'Vex' } },
		{ weapon: { kind: 'martial', ranged: false, properties: ['versatile'], mastery: 'Sap', damage: { dice: '1d8', type: 'slashing', twoHands: '1d10' } } },
		{ weapon: { kind: 'martial', ranged: true, properties: ['loading'], mastery: 'Vex', damage: { dice: '1', type: 'piercing' }, range: [25, 100] } },
		{ armor: { base: 11, dexCap: null } },
		{ armor: { base: 14, dexCap: 2 } },
		{ armor: { base: 18, dexCap: 0, strength: 15 } },
		{ shield: true }
	];
	for (const type of ['equipment', 'magic-item'] as const)
		for (const data of gear) {
			const again = parseEntry(type, toValues({ ...basics, wikidotUrl: null, data }, nameOf), find, findSpell);
			assert.ok(again.ok);
			const { weapon, armor, shield } = again.value.data;
			assert.deepEqual(JSON.parse(JSON.stringify({ weapon, armor, shield })), data);
		}
});

test('half a weapon or armor is refused', () => {
	bad('equipment', { weaponKind: 'martial' }, /Weapon: pick its mastery/);
	bad('equipment', { mastery: 'Sap' }, /Weapon: say whether it is simple or martial/);
	bad('equipment', { weaponKind: 'martial', mastery: 'Smash' }, /pick one from the list/);
	bad('equipment', { weaponKind: 'martial', mastery: 'Sap', weaponProperties: 'pointy' }, /pick from the list/);
	bad('equipment', { armorKind: 'light' }, /Armor: enter its armor class/);
	bad('equipment', { armorBase: '14' }, /Armor: pick light, medium, heavy or shield/);
	bad('equipment', { armorKind: 'shield', armorBase: '2' }, /A shield always gives 2/);
	bad('equipment', { weaponKind: 'simple', mastery: 'Sap', armorKind: 'light', armorBase: '11' }, /either a weapon or armor/);
	bad('feat', { training: 'plate' }, /pick from the list/);
	assert.equal(good('equipment', { category: 'Rope' }).data.weapon, undefined);
});

test("a weapon's damage and range", () => {
	const odd = { weaponKind: 'martial', mastery: 'Sap' };
	assert.deepEqual(good('equipment', { ...odd, weaponDamage: '2D6', weaponDamageType: 'slashing' }).data.weapon, { kind: 'martial', ranged: false, properties: [], mastery: 'Sap', damage: { dice: '2d6', type: 'slashing' } });
	for (const weaponDamage of ['a lot', '1d7', '1d8+1', '0d6', '0']) bad('equipment', { ...odd, weaponDamage, weaponDamageType: 'slashing' }, /Damage: write dice/);
	bad('equipment', { ...odd, weaponDamage: '1d8' }, /Damage: pick its type/);
	bad('equipment', { ...odd, weaponDamageType: 'slashing' }, /Damage: write its dice/);
	bad('equipment', { ...odd, weaponDamageType: 'sharp' }, /pick one from the list/);
	bad('equipment', { ...odd, weaponTwoHands: '1d10' }, /Damage: write its dice/);
	bad('equipment', { ...odd, weaponRange: '20' }, /Range: enter both/);
	bad('equipment', { ...odd, weaponRange: '60', weaponLongRange: '20' }, /Range: the long range/);
	bad('equipment', { weaponDamage: '1d8', weaponDamageType: 'slashing' }, /Weapon: say whether/);
	bad('equipment', { weaponRange: '20', weaponLongRange: '60' }, /Weapon: say whether/);
});

test('when something is used on a turn', () => {
	assert.deepEqual(good('subclass-feature', { parent: 'eldritch-knight', level: '7', actionKind: 'bonus' }).data.actions, [{ kind: 'bonus' }]);
	assert.ok(!('actions' in good('feat', { actionKind: '' }).data));
	bad('feat', { actionKind: 'free' }, /pick one from the list/);
});

test("a feat's choices that make no sense are refused", () => {
	bad('feat', { raises: 'dex', 'ability.dex': '1' }, /Pick either a fixed increase or the scores to choose from\./);
	bad('feat', { raises: 'luck' }, /pick from the list/);
	bad('feat', { skillOrExpertise: 'cooking' }, /pick from the list/);
	bad('feat', { spellPicks: '7', spellPickLevel: '1' }, /pick one from the list/);
	bad('feat', { spellPicks: '1' }, /pick their level/);
	bad('feat', { spellPicks: '1', spellPickLevel: '1', spellPickSchools: 'Alchemy' }, /pick from the list/);
	bad('feat', { spellPickSchools: 'Illusion' }, /say how many/);
	bad('feat', { asks: 'x'.repeat(61) }, /at most 60/);
});

test('a class option takes its class from its kind, and can only need an option of that kind', () => {
	assert.deepEqual(good('class-option', { group: 'invocation', level: '5', needs: 'option-pact-of-the-blade' }).data, { group: 'invocation', classes: ['warlock'], level: 5, needs: 'option-pact-of-the-blade' });
	assert.deepEqual(good('class-option', { group: 'metamagic', repeatable: 'on', reminder: 'needs a spell' }).data, { group: 'metamagic', classes: ['sorcerer'], repeatable: true, reminder: 'needs a spell' });
	bad('class-option', {}, /Pick the kind of option/);
	bad('class-option', { group: 'weapon-mastery' }, /pick one from the list/);
	bad('class-option', { group: 'metamagic', needs: 'option-pact-of-the-blade' }, /same kind/);
	for (const needs of ['fireball', 'nope']) bad('class-option', { group: 'invocation', needs }, /same kind/);
	bad('class-option', { group: 'invocation', level: '21' }, /whole number from 1 to 20/);
	bad('class-option', { group: 'invocation', reminder: 'x'.repeat(201) }, /at most 200/);
});

test('a background: three ability scores or none, and an origin feat or the player picks', () => {
	assert.deepEqual(good('background', { abilityOptions: ['int', 'wis', 'cha'], originFeat: 'magic-initiate:cleric' }).data, { abilityOptions: ['int', 'wis', 'cha'], originFeat: { id: 'magic-initiate', spellList: 'cleric' } });
	assert.deepEqual(good('background', { originFeat: 'tough', skillPicks: '2' }).data, { originFeat: { id: 'tough' }, skillChoice: { count: 2 } });
	assert.deepEqual(good('background', {}).data, {});
	bad('background', { abilityOptions: ['int', 'wis'] }, /exactly three/);
	for (const originFeat of ['grappler', 'dwarf', 'nope', 'magic-initiate', 'magic-initiate:bard', 'tough:cleric']) bad('background', { originFeat }, /Origin feat: pick/);
});

test('always prepared spells are written as a level and names', () => {
	const v = good('subclass', { class: 'druid', grantedSpells: '3: Guidance, guiding bolt\n\n 5 Guidance ' });
	assert.deepEqual(v.data.spells, [{ level: 3, spellId: 'guidance' }, { level: 3, spellId: 'guiding-bolt' }, { level: 5, spellId: 'guidance' }]);
	bad('subclass', { class: 'druid', grantedSpells: '3: Guidence' }, /"Guidence" is not a spell in the library/);
	bad('subclass', { class: 'druid', grantedSpells: 'Guidance' }, /start each line with a level/);
	bad('subclass', { class: 'druid', grantedSpells: '21: Guidance' }, /start each line with a level/);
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
		speciesId: 'elf', lineageId: 'high-elf', backgroundId: 'sage',
		classes: [{ classId: 'wizard', level: 4, subclassId: 'evocation' }, { classId: 'rogue', level: 1 }],
		feats: [{ featId: 'alert', from: 'background' }],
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

// ---- What an item does

const rows = (...list: [kind: string, name: string, text: string][]) => Object.fromEntries(list.flatMap(([kind, name, text], i) => [[`action.${i}.kind`, kind], [`action.${i}.name`, name], [`action.${i}.text`, text]]));

test('an item keeps several actions, in order and without the empty rows', () => {
	const actions = [{ kind: 'action', name: 'Throw it', text: 'It becomes a snake.' }, { kind: 'bonus', name: 'Turn it back' }];
	const v = good('magic-item', rows(['action', 'Throw it', ' It becomes  a snake. '], ['', '', ''], ['bonus', 'Turn it back', '']));
	assert.deepEqual(v.data.actions, actions);
	assert.deepEqual(good('equipment', rows(['reaction', '', ''])).data.actions, [{ kind: 'reaction' }]);
	assert.ok(!('actions' in good('equipment', {}).data));
	assert.deepEqual(good('magic-item', toValues({ ...v, summary: null, wikidotUrl: null }, nameOf) as Record<string, string[]>).data.actions, actions);
});

test('an item from before, with one action without a name, stays the same', () => {
	const data: EntryData = { actions: [{ kind: 'bonus' }] };
	const values = toValues({ name: 'Ring', source: 'Homebrew', summary: null, wikidotUrl: null, data }, nameOf);
	assert.deepEqual(good('magic-item', values as Record<string, string[]>).data.actions, data.actions);
});

test('the form fills in the DM’s own actions, not the ones they replace', () => {
	const data: EntryData = { actions: [{ kind: 'bonus' }], ownActions: [{ kind: 'reaction', name: 'Duck' }] };
	const values = toValues({ name: 'Ring', source: 'SRD', summary: null, wikidotUrl: null, data }, nameOf);
	assert.deepEqual([values['action.0.kind'], values['action.0.name'], values['action.1.kind']], [['reaction'], ['Duck'], undefined]);
	assert.deepEqual(parseItemActions(values), { ok: true, value: data.ownActions });
});

test('a row that cannot be right is refused by its number', () => {
	bad('magic-item', rows(['action', 'Fine', ''], ['', 'Throw it', '']), /Action 2: pick/);
	bad('magic-item', rows(['', '', 'Only a text']), /Action 1: pick/);
	bad('magic-item', rows(['free', 'Drop it', '']), /Action 1: pick/);
	bad('magic-item', rows(['action', 'x'.repeat(61), '']), /Action 1, name: use at most 60/);
	bad('magic-item', rows(['action', '', 'x'.repeat(201)]), /Action 1, text: use at most 200/);
	bad('magic-item', rows(...Array.from({ length: 7 }, (): [string, string, string] => ['action', '', ''])), /at most 6 actions/);
	assert.deepEqual(parseItemActions(form(rows())), { ok: true, value: [] });
	assert.equal(parseItemActions(form(rows(['', 'Throw it', '']))).ok, false);
});
