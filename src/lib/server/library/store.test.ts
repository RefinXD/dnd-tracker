// Run with: npm run test:library
// The queries, against an empty database in memory.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { Build, Entry } from '../../rules/types.ts';
import type { EntryData } from '../db/schema.ts';

process.env.DATABASE_PATH = ':memory:';
const { db, schema } = await import('../db/index.ts');
const { builderEntries, loadContent } = await import('../content.ts');
const { finder, removeEntry, saveSrd, setItemActions, usesOf } = await import('./store.ts');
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

// ---- What the free rules' items do, and the DM's changes to it

const staff = { id: 'magic-item-snake', type: 'magic-item' as const, name: 'Snake Staff', data: { category: 'Staffs', actions: [{ kind: 'action' as const, name: 'Throw it' }] }, description: 'Hiss.' };
const mine: EntryData['actions'] = [{ kind: 'bonus', name: 'Turn it back', text: 'Then not for 1 hour.' }];
const actionsOf = (id: string) => loadContent(C).lookup(id)?.actions;

test('the DM’s actions take the place of the original ones, and can be taken back', () => {
	saveSrd(C, [staff]);
	assert.deepEqual(actionsOf(staff.id), staff.data.actions);
	assert.equal(setItemActions(C, staff.id, mine), true);
	assert.deepEqual(actionsOf(staff.id), mine);
	assert.ok(!('ownActions' in loadContent(C).lookup(staff.id)!));
	setItemActions(C, staff.id, []);
	assert.deepEqual(actionsOf(staff.id), []);
	setItemActions(C, staff.id, null);
	assert.deepEqual(loadContent(C).row(staff.id)!.data, staff.data);
	setItemActions(C, staff.id, mine);
	setItemActions(C, staff.id, [{ name: 'Throw it', kind: 'action' }]); // the original again
	assert.deepEqual(loadContent(C).row(staff.id)!.data, staff.data);
});

test('an update of the free rules keeps the DM’s actions, summary and link, and brings everything else', () => {
	const next = { ...staff, name: 'Staff of Snakes', data: { category: 'Staves', actions: [{ kind: 'reaction' as const }] }, description: 'Hiss!' };
	for (const own of [mine, []]) {
		saveSrd(C, [staff]);
		setItemActions(C, staff.id, own);
		db.update(schema.entries).set({ summary: 'Ours' }).run();
		saveSrd(C, [next]);
		const row = loadContent(C).row(staff.id)!;
		assert.deepEqual([row.name, row.description, row.summary, row.data], ['Staff of Snakes', 'Hiss!', 'Ours', { ...next.data, ownActions: own }]);
	}
	setItemActions(C, staff.id, null);
	assert.deepEqual(actionsOf(staff.id), [{ kind: 'reaction' }]);
});

test('only items from the free rules, in this campaign, get other actions this way', () => {
	saveSrd(C, [staff, { ...staff, id: 'light', type: 'spell', name: 'Light' }]);
	entry('hb-ring', 'magic-item', 'Ring', {});
	const before = db.select().from(schema.entries).all();
	assert.deepEqual([setItemActions(C, 'light', mine), setItemActions(C, 'hb-ring', mine), setItemActions('other', staff.id, mine), setItemActions(C, 'nope', mine)], [false, false, false, false]);
	assert.deepEqual(db.select().from(schema.entries).all(), before);
});

test('the builder’s page gets no actions', () => {
	saveSrd(C, [{ ...staff, data: { ...staff.data, shield: true } as EntryData }]);
	setItemActions(C, staff.id, mine);
	const [sent] = builderEntries(C).filter((e) => e.id === staff.id);
	assert.deepEqual(Object.keys(sent).filter((k) => /actions/i.test(k)), []);
});
