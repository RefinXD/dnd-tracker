// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMaster } from '../src/lib/rules/data.ts';
import { CLASS_OPTIONS, FEAT_DATA } from './srd-2024.ts';
import { armorOf, corrected, isShield, weaponOf } from './srd-items.ts';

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

const damage = (damage_dice: string, type: string) => ({ damage_dice, damage_type: ref(type)[0] });

test('a weapon from the open data', () => {
	const handCrossbow = weaponOf({ name: 'Hand Crossbow', equipment_categories: ref('Martial Ranged Weapons', 'Weapons'), properties: ref('Ammunition', 'Light', 'Loading'), mastery: ref('Vex')[0], damage: damage('1d6', 'Piercing'), range: { normal: 30, long: 120 } });
	assert.deepEqual(handCrossbow, { kind: 'martial', ranged: true, properties: ['ammunition', 'light', 'loading'], mastery: 'Vex', damage: { dice: '1d6', type: 'piercing' }, range: [30, 120] });
	assert.equal(canMaster('rogue', handCrossbow!), true);
	const mace = { name: 'Mace', equipment_categories: ref('Melee Weapons', 'Simple Melee Weapons'), mastery: ref('Sap')[0], damage: damage('1d6', 'Bludgeoning'), range: { normal: 5 } };
	assert.deepEqual(weaponOf(mace), { kind: 'simple', ranged: false, properties: [], mastery: 'Sap', damage: { dice: '1d6', type: 'bludgeoning' } });
	assert.equal(weaponOf({ name: 'Rope', equipment_categories: ref('Adventuring Gear') }), undefined);
	assert.throws(() => weaponOf({ ...mace, mastery: undefined }), /Mace has no weapon mastery/);
	assert.throws(() => weaponOf({ ...mace, damage: undefined }), /Mace has no damage/);
});

test("a thrown weapon's range is how far it is thrown, and two hands can have their own dice", () => {
	const spear = weaponOf({ name: 'Spear', equipment_categories: ref('Simple Melee Weapons'), properties: ref('Thrown', 'Versatile'), mastery: ref('Sap')[0], damage: damage('1d6', 'Piercing'), two_handed_damage: damage('1d8', 'Piercing'), range: { normal: 5 }, throw_range: { normal: 20, long: 60 } });
	assert.deepEqual([spear?.damage, spear?.range], [{ dice: '1d6', type: 'piercing', twoHands: '1d8' }, [20, 60]]);
});

test('two weapons still have their 2014 damage in the open data', () => {
	const old = (name: string, dice: string) => corrected({ name, equipment_categories: [], damage: damage(dice, 'Piercing') });
	assert.deepEqual([old('Trident', '1d6').damage?.damage_dice, old('Trident', '1d6').two_handed_damage?.damage_dice, old('Sling', '1d4').damage?.damage_type.name], ['1d8', '1d10', 'Bludgeoning']);
	assert.deepEqual(old('Dagger', '1d4').damage, damage('1d4', 'Piercing'));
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
