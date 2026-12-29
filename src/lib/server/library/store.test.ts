// Run with: npm run test:library
// The queries, against an empty database in memory.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { Build, Entry } from '../../rules/types.ts';
import type { EntryData } from '../db/schema.ts';

process.env.DATABASE_PATH = ':memory:';
const { db, schema } = await import('../db/index.ts');
const { finder, removeEntry, usesOf } = await import('./store.ts');
migrate(db, { migrationsFolder: './drizzle' });

const C = 'test';
db.insert(schema.campaigns).values({ id: C, name: 'Test', ruleset: '2024', options: { multiclassing: true } }).run();

const build = (more: Partial<Build>): Build => ({
	version: 2, name: 'Test', speciesId: 'human', backgroundId: 'sage', abilityMethod: 'manual', baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
	backgroundBonuses: {}, classes: [{ classId: 'warlock', level: 5 }], hpMethod: 'average', feats: [], skills: [], expertise: [], options: [], spells: [], ...more
});
const knows = (name: string, group = 'invocation') => build({ options: [{ classId: 'warlock', group, name }] });

const entry = (id: string, type: Entry['type'], name: string, data: EntryData, status: 'approved' | 'suggested' = 'approved') =>
	db.insert(schema.entries).values({ id, campaignId: C, type, name, source: 'Homebrew', data, status }).run();
const character = (id: string, name: string, b: Build | null) => db.insert(schema.characters).values({ id, campaignId: C, name, build: b }).run();
const request = (id: string, characterId: string, proposed: Build, state: 'draft' | 'submitted' | 'approved' | 'returned') =>
	db.insert(schema.changeRequests).values({ id, characterId, kind: 'level-up', proposed, state }).run();

beforeEach(() => {
	db.delete(schema.characters).run();
	db.delete(schema.entries).run();
	entry('hb-moon-pact', 'class-option', 'Moon Pact', { group: 'invocation', classes: ['warlock'] });
});

test('a class option is in use when a build has its name in its group', () => {
	character('a', 'Ash', knows('moon pact'));
	character('b', 'Birch', knows('Moon Pact', 'metamagic'));
	character('c', 'Cedar', knows('Sun Pact'));
	character('d', 'Dogwood', knows('Moon Pact (Half Moon)'));
	assert.deepEqual(usesOf(C, 'hb-moon-pact'), ['Ash', 'Dogwood']);
	assert.deepEqual(removeEntry(C, 'hb-moon-pact'), { ok: false, uses: ['Ash', 'Dogwood'] });
});

test('a suggestion with the name of an option someone has is not in use', () => {
	entry('hb-sun-pact', 'class-option', 'Sun Pact', { group: 'invocation', classes: ['warlock'] }, 'suggested');
	character('a', 'Ash', knows('Sun Pact'));
	assert.deepEqual(usesOf(C, 'hb-sun-pact'), []);
});

test('an option that another option needs is in use', () => {
	entry('hb-moon-blade', 'class-option', 'Moon Blade', { group: 'invocation', classes: ['warlock'], needs: 'hb-moon-pact' });
	assert.deepEqual(usesOf(C, 'hb-moon-pact'), ['Moon Blade']);
	assert.deepEqual(usesOf(C, 'hb-moon-blade'), []);
});

test('open requests count, and approved ones are history', () => {
	entry('hb-lucky', 'feat', 'Lucky', {});
	const proposed = build({ options: knows('Moon Pact').options, feats: [{ featId: 'hb-lucky', from: 'species' }] });
	character('a', 'Ash', build({}));
	request('1', 'a', proposed, 'approved');
	for (const id of ['hb-moon-pact', 'hb-lucky']) assert.deepEqual(usesOf(C, id), []);
	for (const state of ['draft', 'submitted', 'returned'] as const) {
		request(state, 'a', proposed, state);
		for (const id of ['hb-moon-pact', 'hb-lucky']) assert.deepEqual(usesOf(C, id), ['Ash (change request)']);
		db.delete(schema.changeRequests).run();
	}
});

test('an unused option can be deleted, and the form can look one up', () => {
	assert.equal(finder(C)('hb-moon-pact')?.group, 'invocation');
	assert.deepEqual(removeEntry(C, 'hb-moon-pact'), { ok: true });
	assert.equal(finder(C)('hb-moon-pact'), undefined);
});

test('what a character carries is in use, also as the weapon a magic item acts as', () => {
	for (const id of ['hb-blade', 'hb-rope', 'hb-staff', 'hb-lamp']) entry(id, id === 'hb-staff' ? 'magic-item' : 'equipment', id, {});
	const items = [{ id: '1', entryId: 'hb-staff', name: 'Staff', count: 1, actsAs: 'hb-blade' }, { id: '2', entryId: 'hb-rope', name: 'Rope', count: 1 }];
	db.insert(schema.characters).values({ id: 'a', campaignId: C, name: 'Ash', build: build({}), items }).run();
	for (const id of ['hb-blade', 'hb-rope', 'hb-staff']) assert.deepEqual(removeEntry(C, id), { ok: false, uses: ['Ash'] });
	assert.deepEqual(removeEntry(C, 'hb-lamp'), { ok: true });
});
