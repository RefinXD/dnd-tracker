// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { facts, shortLine } from './describe.ts';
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
