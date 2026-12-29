// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillFeats } from './feat-details.ts';
import type { EntryData } from '../src/lib/server/db/schema.ts';

const feat = (name: string, data: EntryData = { featKind: 'general' }) => ({ id: `hb-${name.toLowerCase().replaceAll(' ', '-')}`, name, data });
const library = [feat('Moon Reader'), feat('Iron Grip', { featKind: 'general', prereq: { minLevel: 4 }, raises: ['str'] }), feat('Swift Foot', { effects: { abilities: { dex: 1 } } })];
const refuses = (input: unknown, message: RegExp) =>
	assert.throws(() => fillFeats(library, input), (e: Error) => {
		assert.match(e.message, message);
		assert.match(e.message, /Nothing was changed\.$/);
		return true;
	});

test('adds the fields, finds feats in any case, and keeps what the feat already says', () => {
	const r = fillFeats(library, [
		{ name: 'moon READER', data: { raises: ['int', 'wis'], spellChoice: { count: 'proficiency', level: 1, ritual: true } } },
		{ name: 'Iron Grip', data: { raises: ['str', 'dex'], weaponMastery: true } }
	]);
	assert.deepEqual(r, {
		changes: [
			{ id: 'hb-moon-reader', data: { featKind: 'general', raises: ['int', 'wis'], spellChoice: { count: 'proficiency', level: 1, ritual: true } } },
			{ id: 'hb-iron-grip', data: { featKind: 'general', prereq: { minLevel: 4 }, raises: ['str'], weaponMastery: true } }
		],
		kept: ['Iron Grip: raises (the file says something else)'],
		leftAlone: 0
	});
});

test('a second run leaves everything alone', () => {
	const input = [{ name: 'Moon Reader', data: { raises: ['int'], asks: 'Moon phase' } }];
	const [change] = fillFeats(library, input).changes;
	const again = fillFeats([{ ...library[0], data: change.data }], input);
	assert.deepEqual(again, { changes: [], kept: ['Moon Reader: raises, asks'], leftAlone: 1 });
});

test('a name that is not in the library stops everything', () => {
	refuses([{ name: 'Moon Reader', data: { raises: ['int'] } }, { name: 'Moon Raeder', data: { raises: ['int'] } }, { name: 'Nobody', data: { raises: ['int'] } }], /^Not in the library: Moon Raeder, Nobody\. Nothing was changed\.$/);
});

test('typing mistakes are refused, with the feat they are in', () => {
	const wrong = (data: unknown, message: RegExp) => refuses([{ name: 'Moon Reader', data }], message);
	wrong({ raises: ['inteligence'] }, /Moon Reader: .*pick from the list/);
	wrong({ raises: 'int' }, /Moon Reader: raises/);
	wrong({ raises: ['int', 'int'] }, /Moon Reader: raises/);
	wrong({ skillOrExpertise: ['Arcana'] }, /Moon Reader: .*pick from the list/);
	wrong({ expertiseChoice: { count: '1' } }, /Moon Reader: expertiseChoice/);
	wrong({ expertiseChoice: { count: 1, form: ['arcana'] } }, /Moon Reader: expertiseChoice/);
	wrong({ spellChoice: { count: 9, level: 1 } }, /Moon Reader: .*pick one from the list/);
	wrong({ spellChoice: { count: 1 } }, /Moon Reader: .*level/);
	wrong({ spellChoice: { count: 1, level: 1, school: ['Illusion'] } }, /Moon Reader: spellChoice/);
	wrong({ weaponMastery: 'yes' }, /Moon Reader: weaponMastery/);
	wrong({ asks: 5 }, /Moon Reader: asks/);
	wrong({ raise: ['int'] }, /Moon Reader: raise /);
	wrong({ featKind: 'origin' }, /Moon Reader: featKind /);
	wrong({}, /Moon Reader: .*nothing to fill in/);
	wrong(null, /Moon Reader: .*nothing to fill in/);
});

test('a file of the wrong shape is refused', () => {
	refuses({ name: 'Moon Reader' }, /list of feats/);
	refuses([{ data: { raises: ['int'] } }], /Feat 1 .*name/);
	refuses([{ name: 'Moon Reader', data: { raises: ['int'] } }, { name: 'moon reader', data: { asks: 'x' } }], /moon reader is in the file twice/);
});

test('a feat with a fixed increase gets no scores to choose from', () => {
	refuses([{ name: 'Swift Foot', data: { raises: ['dex'] } }], /Swift Foot: .*fixed increase/);
	assert.equal(fillFeats(library, [{ name: 'Swift Foot', data: { skillOrExpertise: ['stealth'] } }]).changes.length, 1);
});

test('effects are added next to what is already filled in', () => {
	const input = [
		{ name: 'Iron Grip', data: { effects: { training: ['heavy'] } } },
		{ name: 'Swift Foot', data: { effects: { mediumDexCap: 3, martial: true } } }
	];
	const first = fillFeats(library, input);
	assert.deepEqual(first, {
		changes: [
			{ id: 'hb-iron-grip', data: { featKind: 'general', prereq: { minLevel: 4 }, raises: ['str'], effects: { training: ['heavy'] } } },
			{ id: 'hb-swift-foot', data: { effects: { abilities: { dex: 1 }, mediumDexCap: 3, martial: true } } }
		],
		kept: [],
		leftAlone: 0
	});
	const again = fillFeats(library.map((f) => ({ ...f, data: first.changes.find((c) => c.id === f.id)?.data ?? f.data })), input);
	assert.deepEqual(again, { changes: [], kept: ['Iron Grip: effects.training', 'Swift Foot: effects.mediumDexCap, effects.martial'], leftAlone: 2 });
});

test('an effect that is already set stays', () => {
	const feats = [feat('Old Hand', { effects: { mediumDexCap: 4 } })];
	assert.deepEqual(fillFeats(feats, [{ name: 'Old Hand', data: { effects: { mediumDexCap: 3 } } }]), { changes: [], kept: ['Old Hand: effects.mediumDexCap (the file says something else)'], leftAlone: 1 });
});

test('effects a feat can not have are refused', () => {
	refuses([{ name: 'Moon Reader', data: { effects: { training: ['plate'] } } }], /Moon Reader: .*pick from the list/);
	refuses([{ name: 'Moon Reader', data: { effects: { trainning: ['heavy'] } } }], /Moon Reader: effects isn't written/);
	refuses([{ name: 'Moon Reader', data: { effects: {} } }], /Moon Reader: effects isn't written/);
	refuses([{ name: 'Iron Grip', data: { effects: { abilities: { str: 1 } } } }], /Iron Grip: .*scores to choose from/);
});
