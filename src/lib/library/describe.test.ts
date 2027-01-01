// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { facts, partOf, shortLine } from './describe.ts';
import type { Entry } from '../rules/types.ts';

const names: Record<string, string> = { 'option-pact-of-the-blade': 'Pact of the Blade' };
const nameOf = (id: string) => names[id] ?? id;
const data = (d: Partial<Entry>) => d as Omit<Entry, 'id' | 'type' | 'name'> & Record<string, unknown>;

test('a feat says what it asks the player to choose', () => {
	const lines = facts({ type: 'feat', data: data({ featKind: 'general', raises: ['int', 'wis', 'cha'], saveFromRaise: true, expertiseChoice: { count: 1 }, skillOrExpertise: ['arcana', 'nature'], spellChoice: { count: 1, level: 1, schools: ['Divination', 'Enchantment'] }, weaponMastery: true, asks: 'Damage type' }) }, nameOf);
	assert.deepEqual(lines, [
		['Raises', 'Intelligence, Wisdom or Charisma by 1'],
		['Saving throws', 'Proficiency with the raised score'],
		['Expertise', '1 skill they are proficient in'],
		['Skill', 'Arcana or Nature, or expertise in it if already proficient'],
		['Spell picks', '1 Divination or Enchantment spell of 1st level'],
		['Weapon mastery', '1 more'],
		['The player also fills in', 'Damage type']
	]);
});

test('spell picks that grow with the proficiency bonus', () => {
	assert.deepEqual(facts({ type: 'feat', data: data({ spellChoice: { count: 'proficiency', level: 1, ritual: true } }) }, nameOf), [['Spell picks', 'As many ritual spells of 1st level as the proficiency bonus']]);
	assert.deepEqual(facts({ type: 'feat', data: data({ spellChoice: { count: 2, level: 3 } }) }, nameOf), [['Spell picks', '2 spells of 3rd level']]);
});

test('a class option says what it needs', () => {
	const option = { type: 'class-option' as const, data: data({ group: 'invocation', classes: ['warlock'], level: 5, needs: 'option-pact-of-the-blade', repeatable: true, reminder: 'needs a warlock cantrip' }) };
	assert.equal(shortLine(option), 'Eldritch Invocation · level 5 · Warlock');
	assert.deepEqual(facts(option, nameOf), [
		['Class', 'Warlock'],
		['Needs', 'Warlock level 5; Pact of the Blade'],
		['The DM checks', 'needs a warlock cantrip'],
		['Can be taken again', 'Yes']
	]);
	assert.equal(shortLine({ type: 'class-option', data: data({ group: 'metamagic', classes: ['sorcerer'] }) }), 'Metamagic option · Sorcerer');
});

test('weapons, armor and shields', () => {
	const line = (d: Partial<Entry>) => facts({ type: 'equipment', data: data(d) }, nameOf);
	assert.deepEqual(line({ weapon: { kind: 'martial', ranged: true, properties: ['heavy', 'two-handed'], mastery: 'Slow' } }), [['Weapon', 'Martial, ranged, heavy, two-handed, mastery Slow']]);
	assert.deepEqual(line({ weapon: { kind: 'simple', ranged: false, properties: ['thrown', 'versatile'], mastery: 'Sap', damage: { dice: '1d6', type: 'piercing', twoHands: '1d8' }, range: [20, 60] } }), [['Weapon', 'Simple, melee, thrown, versatile, mastery Sap'], ['Damage', '1d6 piercing, or 1d8 with two hands'], ['Range', '20/60 ft.']]);
	assert.deepEqual(line({ armor: { base: 16, dexCap: 0, strength: 13 } }), [['Armor', 'Heavy, armor class 16, needs Strength 13']]);
	assert.deepEqual(line({ armor: { base: 14, dexCap: 2 } }), [['Armor', 'Medium, armor class 14 + Dexterity (at most 2)']]);
	assert.deepEqual(line({ armor: { base: 11, dexCap: null } }), [['Armor', 'Light, armor class 11 + Dexterity']]);
	assert.deepEqual(line({ shield: true }), [['Armor', 'Shield, armor class +2']]);
});

test('what a feat does for armor and weapons', () => {
	const e = { type: 'feat' as const, data: data({ effects: { acInArmor: 1, mediumDexCap: 3, training: ['medium', 'shield'], martial: true } }) };
	assert.deepEqual(facts(e, nameOf), [['Bonuses', 'AC +1 while wearing armor, up to 3 Dexterity in medium armor'], ['Proficiencies', 'medium armor, shields, martial weapons']]);
});

test('when a feature is used on a turn', () => {
	const line = (actions: Entry['actions']) => facts({ type: 'class-feature', data: data({ actions }) }, nameOf);
	assert.deepEqual(line([{ kind: 'bonus' }]), [['Takes', 'Bonus action']]);
	assert.deepEqual(line([{ kind: 'action', name: 'Divine Spark' }, { kind: 'bonus', name: 'Draconic Flight', level: 5 }]), [['Takes', 'Action (Divine Spark), bonus action (Draconic Flight)']]);
});

test('what an item does, and the DM’s own list in its place', () => {
	const actions: Entry['actions'] = [{ kind: 'action', name: 'Throw it', text: 'It becomes a snake.' }, { kind: 'action', name: 'Shake it' }, { kind: 'bonus' }];
	const line = (type: 'equipment' | 'magic-item', d: object) => facts({ type, data: data(d) }, nameOf);
	assert.deepEqual(line('magic-item', { actions }), [['Action', 'Throw it: It becomes a snake.\nShake it'], ['Bonus action', 'Use it']]);
	assert.deepEqual(line('equipment', { actions, ownActions: [{ kind: 'reaction', name: 'Drop it' }] }), [['Reaction', 'Drop it']]);
	assert.deepEqual(line('equipment', { actions, ownActions: [] }), []);
});

test("a trait's own part of a species' text", () => {
	const text = 'Size: Medium\n\nSpark: Red. You glow.\nTwice.\n\nSwift. You run.';
	assert.deepEqual([partOf(text, 'Swift'), partOf(text, 'Spark (once)'), partOf(text, 'Fly'), partOf(text)], ['Swift. You run.', 'Spark: Red. You glow.\nTwice.', text, text]);
});
