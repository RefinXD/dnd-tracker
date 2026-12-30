// Run with: npm run test:rules
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVERYONE, actionsFor, computeSheet, makeLookup, wear } from './index.ts';
import type { Build, Entry, FeatPick, Item, OptionPick, SpellPick, Weapon } from './types.ts';
import { entries, invocation, picks, s, wizard } from './fixtures.ts';

type Kind = [Weapon['kind'], 'melee' | 'ranged', string, string, Weapon['damage'], Weapon['range']?];
const weapon = (name: string, [kind, reach, properties, mastery, damage, range]: Kind): Entry => ({
	id: name.toLowerCase(), type: 'equipment', name,
	weapon: { kind, ranged: reach === 'ranged', properties: properties.split(' ').filter(Boolean), mastery, damage, range }
});
const spell = (id: string, name: string, more: Partial<Entry>): Entry => ({ id, type: 'spell', name, level: 0, classes: ['wizard'], castingTime: 'Action', range: '120 feet', ...more });
const feat = (name: string): Entry => ({ id: name.toLowerCase().replaceAll(' ', '-'), type: 'feat', name, featKind: 'fighting-style' });

const catalog: Entry[] = [
	...entries,
	weapon('Longsword', ['martial', 'melee', 'versatile', 'Sap', { dice: '1d8', type: 'slashing', twoHands: '1d10' }]),
	weapon('Dagger', ['simple', 'melee', 'finesse light thrown', 'Nick', { dice: '1d4', type: 'piercing' }, [20, 60]]),
	weapon('Quarterstaff', ['simple', 'melee', 'versatile', 'Topple', { dice: '1d6', type: 'bludgeoning', twoHands: '1d8' }]),
	weapon('Longbow', ['martial', 'ranged', 'ammunition heavy two-handed', 'Slow', { dice: '1d8', type: 'piercing' }, [150, 600]]),
	weapon('Blowgun', ['martial', 'ranged', 'ammunition loading', 'Vex', { dice: '1', type: 'piercing' }, [25, 100]]),
	weapon('Greatsword', ['martial', 'melee', 'heavy two-handed', 'Graze', { dice: '2d6', type: 'slashing' }]),
	weapon('Rapier', ['martial', 'melee', 'finesse', 'Vex', { dice: '1d8', type: 'piercing' }]),
	{ id: 'odd-blade', type: 'equipment', name: 'Odd Blade', weapon: { kind: 'simple', ranged: false, properties: [], mastery: 'Sap' } },
	{ id: 'staff-of-power', type: 'magic-item', name: 'Staff of Power', actions: [{ kind: 'action' }] },
	{ id: 'snake-staff', type: 'magic-item', name: 'Snake Staff', actions: [{ kind: 'action', name: 'Throw the staff', text: 'It becomes a snake.' }, { kind: 'bonus', name: 'Turn it back' }] },
	{ id: 'acid', type: 'equipment', name: 'Acid', actions: [{ kind: 'action' }] },
	{ id: 'shield-item', type: 'equipment', name: 'Shield', shield: true },
	spell('fire-bolt', 'Fire Bolt', { cantrip: { dice: '1d10', type: 'fire', roll: 'attack' } }),
	spell('eldritch-blast', 'Eldritch Blast', { classes: ['warlock'], cantrip: { dice: '1d10', type: 'force', roll: 'attack', beams: true } }),
	spell('sacred-flame', 'Sacred Flame', { classes: ['cleric'], range: '60 feet', cantrip: { dice: '1d8', type: 'radiant', roll: 'dex' } }),
	spell('produce-flame', 'Produce Flame', { classes: ['druid'], castingTime: 'Bonus Action', range: 'Self', cantrip: { dice: '1d8', type: 'fire', roll: 'attack', range: '60 feet' } }),
	spell('true-strike', 'True Strike', { range: 'Self' }),
	spell('mending', 'Mending', { castingTime: '1 minute' }),
	spell('magic-missile', 'Magic Missile', { level: 1 }),
	spell('misty-step', 'Misty Step', { level: 2, castingTime: 'Bonus Action' }),
	spell('shield', 'Shield', { level: 1, castingTime: 'Reaction, which you take when you are hit' }),
	...['Archery', 'Dueling', 'Unarmed Fighting', 'Great Weapon Fighting'].map(feat),
	invocation('option-agonizing-blast', 'Agonizing Blast'),
	{ id: 'second-wind', type: 'class-feature', name: 'Second Wind', level: 1, classes: ['fighter'], actions: [{ kind: 'bonus' }] },
	{ id: 'action-surge', type: 'class-feature', name: 'Action Surge', level: 2, classes: ['fighter'], actions: [{ kind: 'action', name: 'Action Surge (one more action)' }] },
	{ id: 'indomitable', type: 'class-feature', name: 'Indomitable', level: 9, classes: ['fighter'] },
	{ id: 'valor', type: 'subclass', name: 'College of Valor', classes: ['bard'] },
	{ id: 'valor-attack', type: 'subclass-feature', name: 'Extra Attack', level: 6, classes: ['bard'], parent: 'valor' },
	{ id: 'inspire', type: 'subclass-feature', name: 'Combat Inspiration', level: 3, classes: ['bard'], parent: 'valor', actions: [{ kind: 'reaction' }] },
	{ id: 'dragonborn', type: 'species', name: 'Dragonborn', speed: 30, actions: [{ kind: 'bonus', name: 'Draconic Flight', level: 5 }] },
	{ id: 'red', type: 'lineage', name: 'Red Dragonborn', parent: 'dragonborn', actions: [{ kind: 'action', name: 'Breath Weapon' }] }
];
const content = { catalog, lookup: makeLookup(catalog) };

const item = (entryId: string, more: Partial<Item> = {}): Item => ({ id: entryId, entryId, name: content.lookup(entryId)?.name ?? entryId, count: 1, inUse: true, ...more });
const hero = (classId: string, level: number, over: Partial<Build> = {}): Build =>
	wizard({ backgroundId: 'criminal', backgroundBonuses: {}, baseScores: s(10, 10, 10, 10, 10, 10), classes: [{ classId, level }], feats: [], options: [], spells: [], skills: [], expertise: [], ...over });
const style = (name: string): FeatPick => ({ featId: name, from: 'fighting-style' });
const knows = (name: string): OptionPick => ({ classId: 'warlock', group: 'invocation', name });

function act(b: Build, items: Item[] | null = []) {
	const worn = wear(b, items, content.lookup);
	return actionsFor(worn, items, computeSheet(worn, content.lookup), content);
}
/** The attack with this name, without the fields it doesn't have. */
const attack = (b: Build, name: string, items?: Item[] | null) => {
	const found = act(b, items).attacks.find((a) => a.name === name);
	return found && JSON.parse(JSON.stringify(found));
};
const strong = { baseScores: s(16, 10, 10, 10, 10, 10) };
const quick = { baseScores: s(10, 16, 10, 10, 10, 10) };

test('a longsword +1 in use', () => {
	const fighter = hero('fighter', 3, strong);
	assert.deepEqual(attack(fighter, 'Longsword, +1', [item('longsword', { bonus: 1 })]), { name: 'Longsword, +1', hit: 6, damage: '1d8+4 slashing', twoHands: '1d10+4', notes: [] });
	assert.deepEqual(act(fighter, [item('longsword', { inUse: false })]).attacks.map((a) => a.name), ['Unarmed strike']);
});

test('a mastery shows only for a weapon the character has mastered', () => {
	const mastered = hero('fighter', 3, { options: [{ classId: 'fighter', group: 'weapon-mastery', name: 'Longsword' }] });
	const items = [item('longsword'), item('dagger')];
	assert.equal(attack(mastered, 'Longsword', items).mastery, 'Sap');
	assert.equal(attack(mastered, 'Dagger', items).mastery, undefined);
	assert.equal(attack(hero('fighter', 3, { feats: [{ featId: 'weapon-master', from: 'level', mastery: 'Dagger' }] }), 'Dagger', items).mastery, 'Nick');
});

test('Dexterity for finesse when it is better, and for ranged weapons always', () => {
	const dagger = attack(hero('rogue', 1, quick), 'Dagger', [item('dagger')]);
	assert.deepEqual([dagger.hit, dagger.damage, dagger.range], [5, '1d4+3 piercing', '20/60 ft.']);
	assert.equal(attack(hero('fighter', 1, strong), 'Dagger', [item('dagger')]).hit, 5);
	assert.equal(attack(hero('fighter', 1, { baseScores: s(16, 8, 10, 10, 10, 10) }), 'Longbow', [item('longbow')]).damage, '1d8−1 piercing');
	assert.equal(attack(hero('fighter', 1, quick), 'Blowgun', [item('blowgun')]).damage, '4 piercing');
});

test('Archery counts for ranged weapons only', () => {
	const archer = hero('fighter', 1, { ...quick, feats: [style('archery')] });
	const items = [item('longbow'), item('dagger')];
	assert.deepEqual([attack(archer, 'Longbow', items).hit, attack(archer, 'Longbow', items).range, attack(archer, 'Dagger', items).hit], [7, '150/600 ft.', 5]);
});

test('without proficiency there is no bonus, and a note', () => {
	const sword = attack(hero('wizard', 1, strong), 'Longsword', [item('longsword')]);
	assert.deepEqual([sword.hit, sword.notes], [3, ['not proficient']]);
});

test("a monk's weapons and fists use the Martial Arts die when it is better", () => {
	const monk = (level: number) => hero('monk', level, quick);
	const damage = (level: number, id: string) => { const a = attack(monk(level), content.lookup(id)!.name, [item(id)]); return [a.damage, a.twoHands]; };
	assert.deepEqual(damage(3, 'dagger'), ['1d6+3 piercing', undefined]);
	assert.deepEqual(damage(11, 'dagger'), ['1d10+3 piercing', undefined]);
	assert.deepEqual(damage(3, 'quarterstaff'), ['1d6+3 bludgeoning', '1d8+3']);
	assert.deepEqual(damage(5, 'quarterstaff'), ['1d8+3 bludgeoning', undefined]);
	assert.equal(damage(3, 'longsword')[0], '1d8 slashing', 'not a monk weapon, so Strength');
	assert.equal(attack(monk(3), 'Unarmed strike').damage, '1d6+3 bludgeoning');
	assert.equal(attack(monk(3), 'Unarmed strike', [item('shield-item')]).damage, '1 bludgeoning', 'not with a shield');
});

test('an unarmed strike', () => {
	const strike = attack(hero('fighter', 3, strong), 'Unarmed strike');
	assert.deepEqual([strike.hit, strike.damage], [5, '4 bludgeoning']);
	assert.equal(attack(hero('wizard', 1, { baseScores: s(6, 10, 10, 10, 10, 10) }), 'Unarmed strike').damage, '0 bludgeoning');
	const boxer = attack(hero('fighter', 3, { ...strong, feats: [style('unarmed-fighting')] }), 'Unarmed strike');
	assert.deepEqual([boxer.damage, boxer.notes], ['1d6+3 bludgeoning', ['Unarmed Fighting: 1d8 with no weapon or shield in hand']]);
});

test('a cantrip gets more dice at character levels 5, 11 and 17', () => {
	const bolt = (level: number) => attack(hero('wizard', level, { spells: picks('wizard', 'fire-bolt') }), 'Fire Bolt');
	assert.deepEqual([4, 5, 11, 17].map((l) => bolt(l).damage), ['1d10 fire', '2d10 fire', '3d10 fire', '4d10 fire']);
	assert.deepEqual(bolt(1), { name: 'Fire Bolt', hit: 2, damage: '1d10 fire', range: '120 ft.', notes: [], spellId: 'fire-bolt' });
	const both = hero('wizard', 3, { classes: [{ classId: 'wizard', level: 3 }, { classId: 'fighter', level: 2 }], spells: picks('wizard', 'fire-bolt') });
	assert.equal(attack(both, 'Fire Bolt').damage, '2d10 fire');
});

test('Eldritch Blast gets more beams, and Agonizing Blast adds Charisma to the cantrip it names', () => {
	const warlock = (level: number, ...options: string[]) =>
		attack(hero('warlock', level, { baseScores: s(10, 10, 10, 10, 10, 16), spells: picks('warlock', 'eldritch-blast'), options: options.map(knows) }), 'Eldritch Blast');
	assert.deepEqual([warlock(1).damage, warlock(1).notes], ['1d10 force', []]);
	assert.deepEqual([warlock(5).damage, warlock(5).notes], ['1d10 force', ['2 beams']]);
	assert.deepEqual(warlock(5, 'Agonizing Blast (Eldritch Blast)').damage, '1d10+3 force');
	assert.deepEqual(warlock(5, 'Agonizing Blast (Chill Touch)').damage, '1d10 force');
	const open = warlock(2, 'Agonizing Blast');
	assert.deepEqual([open.damage, open.notes], ['1d10 force', ['Agonizing Blast adds Charisma to one cantrip']]);
});

test('a cantrip with a saving throw', () => {
	const flame = attack(hero('cleric', 1, { baseScores: s(10, 10, 10, 10, 16, 10), spells: picks('cleric', 'sacred-flame') }), 'Sacred Flame');
	assert.deepEqual(flame, { name: 'Sacred Flame', save: { ability: 'dex', dc: 13 }, damage: '1d8 radiant', range: '60 ft.', notes: [], spellId: 'sacred-flame' });
});

test('Potent Spellcasting is a note, since the app does not know whether it was chosen', () => {
	const notes = (level: number) => attack(hero('cleric', level, { baseScores: s(10, 10, 10, 10, 16, 10), spells: picks('cleric', 'sacred-flame') }), 'Sacred Flame').notes;
	assert.deepEqual([notes(6), notes(7)], [[], ['Potent Spellcasting, if you chose it: +3 damage']]);
});

test('a cantrip that is cast before it is thrown is in both places', () => {
	const druid = act(hero('druid', 1, { spells: picks('druid', 'produce-flame') }));
	assert.deepEqual([druid.attacks[0].range, druid.attacks[0].notes], ['60 ft.', ['cast it first, as a bonus action']]);
	assert.deepEqual(druid.bonus.map((a) => a.name), ['Produce Flame']);
});

test('a cantrip from a feat uses the best score the feat can use, and says so', () => {
	const spells: SpellPick[] = [{ spellId: 'fire-bolt', grantedBy: 'magic-initiate:wizard', prepared: true }];
	const bolt = attack(hero('fighter', 1, { baseScores: s(16, 10, 10, 10, 14, 8), spells }), 'Fire Bolt');
	assert.deepEqual([bolt.hit, bolt.notes], [4, ['with Wisdom, if that is the ability you chose']]);
	const tome = attack(hero('warlock', 1, { baseScores: s(10, 10, 10, 10, 14, 13), spells: [{ spellId: 'fire-bolt', grantedBy: 'Pact of the Tome' }], options: [knows('Pact of the Tome')] }), 'Fire Bolt');
	assert.deepEqual([tome.hit, tome.notes], [3, []]);
	const twice = act(hero('wizard', 1, { spells: [...spells, ...picks('wizard', 'fire-bolt')] }));
	assert.deepEqual(twice.attacks.map((a) => [a.name, a.notes]), [['Fire Bolt', []], ['Unarmed strike', []]]);
});

test('a two-handed weapon with a shield', () => {
	const fighter = hero('fighter', 1, strong);
	const items = [item('greatsword'), item('longsword'), item('shield-item')];
	assert.deepEqual([attack(fighter, 'Greatsword', items).notes, attack(fighter, 'Longsword', items).notes], [['needs both hands'], []]);
	assert.deepEqual(attack(fighter, 'Greatsword', [item('greatsword')]).notes, []);
});

test('attacks per Attack action', () => {
	const times = (...classes: [string, number, string?][]) => act(hero('fighter', 1, { classes: classes.map(([classId, level, subclassId]) => ({ classId, level, subclassId })) })).times;
	assert.deepEqual([4, 5, 11, 20].map((l) => times(['fighter', l])), [1, 2, 3, 4]);
	assert.deepEqual(['barbarian', 'monk', 'paladin', 'ranger', 'rogue'].map((c) => times([c, 5])), [2, 2, 2, 2, 1]);
	assert.equal(times(['fighter', 4], ['ranger', 4]), 1);
	assert.equal(times(['fighter', 5], ['ranger', 5]), 2);
	assert.deepEqual([times(['bard', 5, 'valor']), times(['bard', 6, 'valor'])], [1, 2]);
});

test('what depends on the moment is a note, for those who have it', () => {
	const rapier = (b: Build) => attack(b, 'Rapier', [item('rapier')]).notes;
	assert.deepEqual(rapier(hero('rogue', 3, quick)), ['Sneak Attack 2d6, once per turn']);
	assert.deepEqual(rapier(hero('fighter', 3, { ...quick, feats: [style('dueling')] })), ['Dueling: +2 damage with no other weapon in hand']);
	assert.deepEqual(rapier(hero('barbarian', 9, strong)), ['Rage: +3 damage']);
	assert.deepEqual(rapier(hero('barbarian', 9, quick)), [], 'Rage needs Strength');
	assert.deepEqual(rapier(hero('fighter', 3, { feats: [style('great-weapon-fighting')] })), [], 'not a weapon for two hands');
	const sword = attack(hero('fighter', 3, { feats: [style('dueling'), style('great-weapon-fighting')] }), 'Greatsword', [item('greatsword')]);
	assert.deepEqual(sword.notes, ['Great Weapon Fighting: a 1 or 2 on a damage die counts as 3']);
	assert.equal(attack(hero('rogue', 3), 'Unarmed strike').notes.length, 0);
});

test('Pact of the Blade is a note, since the app does not know which weapon it is', () => {
	const warlock = (cha: number) => attack(hero('warlock', 5, { baseScores: s(10, 10, 10, 10, 10, cha), options: [knows('Pact of the Blade')] }), 'Longsword', [item('longsword')]);
	assert.deepEqual([warlock(16).hit, warlock(16).notes], [0, ['not proficient', 'as your pact weapon: +6 to hit, 1d8+3']]);
	const strongOne = attack(hero('warlock', 5, { ...strong, options: [knows('Pact of the Blade')] }), 'Dagger', [item('dagger')]);
	assert.deepEqual(strongOne.notes, []);
	const twice = hero('warlock', 5, { ...strong, options: [knows('Pact of the Blade'), knows('Thirsting Blade')] });
	assert.deepEqual([attack(twice, 'Dagger', [item('dagger')]).notes, act(twice).times], [['Thirsting Blade: two attacks with your pact weapon'], 1]);
});

test('a weapon without damage in the library, and a magic item that counts as a weapon', () => {
	const fighter = hero('fighter', 1, strong);
	const odd = attack(fighter, 'Odd Blade', [item('odd-blade')]);
	assert.deepEqual([odd.hit, odd.damage, odd.notes], [5, '', ['the library has no damage for it']]);
	const staff = act(fighter, [item('staff-of-power', { actsAs: 'quarterstaff', bonus: 2 })]);
	assert.deepEqual([staff.attacks[0].name, staff.attacks[0].hit, staff.attacks[0].damage], ['Staff of Power, +2', 7, '1d6+5 bludgeoning']);
	assert.deepEqual(staff.action, [{ name: 'Staff of Power', from: 'Magic item', entryId: 'staff-of-power' }]);
});

test('an item can have several actions, each once however often it is carried', () => {
	const fighter = hero('fighter', 1, strong);
	const { action, bonus } = act(fighter, [item('snake-staff'), item('snake-staff', { id: 'second', inUse: false }), item('acid'), { id: 'x', name: 'Snake Staff', count: 1 }]);
	assert.deepEqual(action, [
		{ name: 'Throw the staff', from: 'Snake Staff', entryId: 'snake-staff', text: 'It becomes a snake.' },
		{ name: 'Acid', from: 'Equipment', entryId: 'acid' }
	]);
	assert.deepEqual(bonus.slice(1), [{ name: 'Turn it back', from: 'Snake Staff', entryId: 'snake-staff' }]);
	assert.deepEqual(act(fighter, [{ id: 'x', name: 'Snake Staff', count: 1 }]).action, []);
});

test('spells by the kind of action they take, only prepared ones', () => {
	const spells = [...picks('wizard', 'true-strike', 'mending', 'magic-missile', 'misty-step', 'shield'), { classId: 'wizard', spellId: 'fireball', prepared: false }];
	const { action, bonus, reaction, attacks } = act(hero('wizard', 5, { spells }));
	assert.deepEqual(action, [{ name: 'True Strike', from: 'Wizard', spellId: 'true-strike' }, { name: 'Magic Missile', from: 'Wizard', spellId: 'magic-missile' }]);
	assert.deepEqual(bonus.map((a) => a.name), ['Misty Step']);
	assert.deepEqual(reaction.map((a) => a.name), ['Opportunity attack', 'Shield']);
	assert.equal(attacks.length, 1);
	assert.deepEqual(act(hero('wizard', 5, { spells: [{ classId: 'wizard', spellId: 'magic-missile', prepared: false }] })).action, []);
});

test('features by the kind of action they take, from the level that gives them', () => {
	assert.deepEqual(act(hero('fighter', 1)).bonus, [{ name: 'Second Wind', from: 'Fighter', entryId: 'second-wind' }]);
	assert.deepEqual(act(hero('fighter', 1)).action, []);
	assert.deepEqual(act(hero('fighter', 2)).action, [{ name: 'Action Surge (one more action)', from: 'Fighter', entryId: 'action-surge' }]);
	assert.deepEqual(act(hero('bard', 3, { classes: [{ classId: 'bard', level: 3, subclassId: 'valor' }] })).reaction[1], { name: 'Combat Inspiration', from: 'College of Valor', entryId: 'inspire' });
	assert.equal(act(hero('bard', 3)).reaction.length, 1);
	const dragon = (level: number) => act(hero('wizard', level, { speciesId: 'dragonborn', lineageId: 'red' }));
	assert.deepEqual([dragon(4).action, dragon(4).bonus, dragon(5).bonus], [[{ name: 'Breath Weapon', from: 'Red Dragonborn', entryId: 'red' }], [], [{ name: 'Draconic Flight', from: 'Dragonborn', entryId: 'dragonborn' }]]);
});

test('before the equipment is read, only an unarmed strike and spells', () => {
	assert.deepEqual(act(hero('wizard', 1, { spells: picks('wizard', 'fire-bolt') }), null).attacks.map((a) => a.name), ['Fire Bolt', 'Unarmed strike']);
});

test('the 12 actions everyone has', () => {
	assert.deepEqual(EVERYONE.map((a) => a.name), ['Attack', 'Dash', 'Disengage', 'Dodge', 'Help', 'Hide', 'Influence', 'Magic', 'Ready', 'Search', 'Study', 'Utilize']);
	for (const a of EVERYONE) assert.ok(a.text.endsWith('.') && !a.text.includes('\n'), a.name);
});
