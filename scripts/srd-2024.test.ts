// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMaster } from '../src/lib/rules/data.ts';
import { CLASS_OPTIONS, FEAT_DATA } from './srd-2024.ts';
import { armorOf, isShield, weaponOf } from './srd-items.ts';

const byId = new Map(CLASS_OPTIONS.map((o) => [o.id, o]));
const named = (group: string) => CLASS_OPTIONS.filter((o) => o.data.group === group);

test('28 invocations and 10 Metamagic options, each with its own id and a line of text', () => {
	assert.deepEqual([named('invocation').length, named('metamagic').length, byId.size], [28, 10, 38]);
	for (const o of CLASS_OPTIONS) {
		assert.match(o.id, /^option-[a-z-]+$/);
		assert.ok(o.description && !o.description.includes('\n'), o.name);
		assert.deepEqual(o.data.classes, [o.data.group === 'invocation' ? 'warlock' : 'sorcerer']);
	}
	assert.ok(byId.has('option-devils-sight'));
});

test('an option needs one that comes no later than itself', () => {
	const needing = CLASS_OPTIONS.filter((o) => o.data.needs);
	assert.equal(needing.length, 6);
	for (const o of needing) {
		const other = byId.get(o.data.needs!);
		assert.equal(other?.data.group, o.data.group, o.name);
		assert.ok((other!.data.level ?? 1) <= (o.data.level ?? 1), o.name);
	}
	assert.equal(byId.get(byId.get('option-devouring-blade')!.data.needs!)!.name, 'Thirsting Blade');
});

test('the four options that can be taken again each remind the DM of something', () => {
	const again = CLASS_OPTIONS.filter((o) => o.data.repeatable);
	assert.deepEqual(again.map((o) => o.name).sort(), ['Agonizing Blast', 'Eldritch Spear', 'Lessons of the First Ones', 'Repelling Blast']);
	assert.deepEqual(CLASS_OPTIONS.filter((o) => o.data.reminder), again);
});

const ref = (...names: string[]) => names.map((name) => ({ index: name.toLowerCase().replaceAll(' ', '-'), name }));

test('a weapon from the open data', () => {
	const handCrossbow = weaponOf({ name: 'Hand Crossbow', equipment_categories: ref('Martial Ranged Weapons', 'Weapons'), properties: ref('Ammunition', 'Light', 'Loading'), mastery: { index: 'vex', name: 'Vex' } });
	assert.deepEqual(handCrossbow, { kind: 'martial', ranged: true, properties: ['ammunition', 'light', 'loading'], mastery: 'Vex' });
	assert.equal(canMaster('rogue', handCrossbow!), true);
	assert.deepEqual(weaponOf({ name: 'Mace', equipment_categories: ref('Melee Weapons', 'Simple Melee Weapons'), mastery: { index: 'sap', name: 'Sap' } }), { kind: 'simple', ranged: false, properties: [], mastery: 'Sap' });
	assert.equal(weaponOf({ name: 'Rope', equipment_categories: ref('Adventuring Gear') }), undefined);
	assert.throws(() => weaponOf({ name: 'Mace', equipment_categories: ref('Simple Melee Weapons') }), /Mace has no weapon mastery/);
});

test('armor from the open data, without shields', () => {
	const armor = (armor_class: object, category = 'Armor', str_minimum?: number) => armorOf({ name: 'Test', equipment_categories: ref(category), armor_class, str_minimum });
	assert.deepEqual(armor({ base: 11, dex_bonus: true }), { base: 11, dexCap: null });
	assert.deepEqual(armor({ base: 14, dex_bonus: true, max_bonus: 2 }), { base: 14, dexCap: 2 });
	assert.deepEqual(armor({ base: 16, dex_bonus: false, max_bonus: 0 }), { base: 16, dexCap: 0 });
	assert.deepEqual(armor({ base: 16, dex_bonus: false }, 'Armor', 13), { base: 16, dexCap: 0, strength: 13 });
	assert.deepEqual(armor({ base: 14, dex_bonus: false }, 'Armor', 0), { base: 14, dexCap: 0 });
	assert.equal(armor({ base: 2, dex_bonus: false }, 'Shields'), undefined);
	assert.deepEqual(['Shields', 'Armor'].map((c) => isShield({ name: 'Test', equipment_categories: ref(c) })), [true, false]);
	assert.equal(armorOf({ name: 'Rope', equipment_categories: ref('Adventuring Gear') }), undefined);
});

test('Defense adds armor class only in armor', () => assert.deepEqual(FEAT_DATA.defense.effects, { acInArmor: 1 }));
