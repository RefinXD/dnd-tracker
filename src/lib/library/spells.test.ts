// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesSpell, traitLine, type SpellFilter, type SpellTags } from './spells.ts';

const spell = (name: string, traits: SpellTags['traits'], damageTypes?: string[]) => ({ name, traits, damageTypes });
const list = [
	spell('Fireball', ['damage'], ['Fire']),
	spell('Cone of Cold', ['damage'], ['Cold']),
	spell('Vampiric Touch', ['damage', 'healing'], ['Necrotic']),
	spell('Cure Wounds', ['healing']),
	spell('Swift Quiver', ['damage']),
	spell('Untagged', undefined)
];
const found = (f: Partial<SpellFilter>) => list.filter((s) => matchesSpell(s, { q: '', traits: [], damage: '', ...f })).map((s) => s.name);

test('without a filter every spell is listed, tagged or not', () => assert.equal(found({}).length, list.length));

test('two traits find spells with either one', () => {
	assert.deepEqual(found({ traits: ['healing'] }), ['Vampiric Touch', 'Cure Wounds']);
	assert.deepEqual(found({ traits: ['damage', 'healing'] }), ['Fireball', 'Cone of Cold', 'Vampiric Touch', 'Cure Wounds', 'Swift Quiver']);
});

test('a damage type narrows only the damage part', () => {
	assert.deepEqual(found({ traits: ['damage'], damage: 'Fire' }), ['Fireball']);
	assert.deepEqual(found({ traits: ['damage', 'healing'], damage: 'Fire' }), ['Fireball', 'Vampiric Touch', 'Cure Wounds']);
	assert.deepEqual(found({ traits: ['healing'], damage: 'Fire' }), ['Vampiric Touch', 'Cure Wounds'], 'left over from when Damage was on');
});

test('the search ignores case and spaces around it, and adds to the traits', () => {
	assert.deepEqual(found({ q: '  FIRE ' }), ['Fireball']);
	assert.deepEqual(found({ q: 'cold', traits: ['healing'] }), []);
});

test('traits in words, with the damage types behind Damage', () => {
	assert.equal(traitLine(list[2]), 'Damage (Necrotic), Healing');
	assert.equal(traitLine({ traits: ['damage', 'control'], damageTypes: ['Cold', 'Fire'] }), 'Damage (Cold, Fire), Control');
	assert.equal(traitLine(list[4]), 'Damage');
	assert.equal(traitLine({}), '');
});
