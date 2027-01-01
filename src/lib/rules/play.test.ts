// Run with: npm run test:rules
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONDITIONS, NEW_PLAY, conditionNotes, limitsOf, settled, step, computeSheet, makeLookup, type Limits, type Play, type Step } from './index.ts';
import type { Entry } from './types.ts';
import { entries, picks, spell, wizard } from './fixtures.ts';

const limits: Limits = {
	max: { 'slot:1': 4, 'slot:2': 2, pact: 2, rage: 4, surge: 1, ki: 9 },
	short: { pact: 'all', rage: 'one', surge: 'all', ki: 'all' },
	concentration: [{ id: 'bless', name: 'Bless' }, { id: 'bane', name: 'Bane' }],
	tireless: false
};
const play = (over: Partial<Play> = {}): Play => ({ ...NEW_PLAY, ...over });
const after = (p: Play, s: Step, l = limits) => {
	const r = step(p, s, l);
	assert.ok(r.ok, r.ok ? '' : r.message);
	return r;
};
const no = (p: Play, s: Step, reason: 'stale' | 'invalid', message?: RegExp, l = limits) => {
	const r = step(p, s, l);
	assert.ok(!r.ok, 'expected it to be refused');
	assert.equal(r.reason, reason);
	if (message) assert.match(r.message, message);
};
const spend = (what: string, from: number, to: number): Step => ({ kind: 'spend', what, from, to });

test('a slot is spent once, however often the same tap arrives', () => {
	const two = after(play({ spent: { 'slot:1': 1 } }), spend('slot:1', 1, 2)).play;
	assert.deepEqual(two.spent, { 'slot:1': 2 });
	no(two, spend('slot:1', 1, 2), 'stale', /^Someone changed this first\. It now says 2 spent\.$/);
	assert.deepEqual(after(two, spend('slot:1', 2, 0)).play.spent, {}, 'nothing spent is not stored');
});

test('no more than there is, and nothing that is not there', () => {
	no(play({ spent: { 'slot:1': 4 } }), spend('slot:1', 4, 5), 'invalid');
	no(play(), spend('slot:1', 0, -1), 'invalid');
	no(play(), spend('slot:1', 0, 0.5), 'invalid');
	no(play(), spend('slot:3', 0, 1), 'invalid');
	no(play(), spend('luck', 0, 1), 'invalid');
	no(play(), spend('toString', 0, 1), 'invalid');
	no(play(), spend('own:x', 0, 1), 'invalid');
});

test('a short rest gives back what the rules say', () => {
	const tired = play({ spent: { rage: 2, pact: 2, 'slot:1': 1, surge: 1 }, exhaustion: 2, conditions: ['poisoned'], concentration: 'bless' });
	const rested = after(tired, { kind: 'rest', long: false }).play;
	assert.deepEqual(rested.spent, { rage: 1, 'slot:1': 1 });
	assert.equal(rested.exhaustion, 2);
	assert.equal(rested.concentration, 'bless');
	assert.equal(after(tired, { kind: 'rest', long: false }, { ...limits, tireless: true }).play.exhaustion, 1, 'a ranger with Tireless');
});

test('a long rest gives everything back, takes off one exhaustion and ends concentration', () => {
	const r = after(play({ spent: { rage: 2, 'slot:1': 1, pact: 1 }, exhaustion: 2, conditions: ['poisoned'], concentration: 'bless' }), { kind: 'rest', long: true });
	assert.deepEqual([r.play.spent, r.play.exhaustion, r.play.conditions, r.play.concentration], [{}, 1, ['poisoned'], null]);
	assert.equal(after(play(), { kind: 'rest', long: true }).play.exhaustion, 0);
});

test('a rest can be undone once, until the next change', () => {
	const before = play({ spent: { rage: 2 }, exhaustion: 1, concentration: 'bane', own: [{ id: 'a', name: 'Staff', max: 3, back: 'long' }] });
	const rested = after(before, { kind: 'rest', long: true }).play;
	const undone = after(rested, { kind: 'undo' }).play;
	assert.deepEqual(undone, before);
	no(undone, { kind: 'undo' }, 'invalid');
	no(after(rested, spend('rage', 0, 1)).play, { kind: 'undo' }, 'invalid');
	assert.deepEqual(after(after(rested, { kind: 'rest', long: false }).play, { kind: 'undo' }).play.undo, undefined, 'one step back, not two');
});

test('a new spell to concentrate on ends the old one', () => {
	const r = after(play({ concentration: 'bless' }), { kind: 'concentrate', spellId: 'bane' });
	assert.equal(r.play.concentration, 'bane');
	assert.equal(r.message, 'Concentration on Bless ended.');
	assert.equal(after(play(), { kind: 'concentrate', spellId: 'bane' }).message, undefined);
	assert.equal(after(r.play, { kind: 'concentrate', spellId: null }).play.concentration, null);
	no(play(), { kind: 'concentrate', spellId: 'fireball' }, 'invalid');
});

test('a condition that stops someone from acting ends their concentration', () => {
	for (const name of ['stunned', 'unconscious', 'incapacitated', 'paralyzed', 'petrified']) {
		const r = after(play({ concentration: 'bless' }), { kind: 'condition', name, on: true });
		assert.deepEqual([r.play.concentration, r.message], [null, 'Concentration on Bless ended.'], name);
		no(r.play, { kind: 'concentrate', spellId: 'bless' }, 'invalid', /can't concentrate/);
	}
	const r = after(play({ concentration: 'bless' }), { kind: 'condition', name: 'poisoned', on: true });
	assert.deepEqual([r.play.concentration, r.play.conditions, r.message], ['bless', ['poisoned'], undefined]);
});

test('conditions: added once, taken off, and only the ones there are', () => {
	const p = after(play(), { kind: 'condition', name: 'prone', on: true }).play;
	assert.deepEqual(after(p, { kind: 'condition', name: 'prone', on: true }).play.conditions, ['prone']);
	assert.deepEqual(after(p, { kind: 'condition', name: 'prone', on: false }).play.conditions, []);
	for (const name of ['sleepy', 'constructor', 'exhaustion']) no(play(), { kind: 'condition', name, on: true }, 'invalid');
	assert.equal(Object.keys(CONDITIONS).length, 15);
});

test('exhaustion goes from 0 to 6', () => {
	assert.equal(after(play(), { kind: 'exhaustion', from: 0, to: 1 }).play.exhaustion, 1);
	no(play({ exhaustion: 6 }), { kind: 'exhaustion', from: 6, to: 7 }, 'invalid');
	no(play({ exhaustion: 2 }), { kind: 'exhaustion', from: 1, to: 2 }, 'stale', /It now says 2/);
});

test("the player's own counters", () => {
	let p = after(play(), { kind: 'track', name: '  Staff ', max: 10, back: 'long' }).play;
	const [{ id, ...staff }] = p.own;
	assert.deepEqual(staff, { name: 'Staff', max: 10, back: 'long' });
	p = after(p, spend(`own:${id}`, 0, 3)).play;
	p = after(p, { kind: 'rest', long: false }).play;
	assert.equal(p.spent[`own:${id}`], 3);
	assert.equal(after(p, { kind: 'rest', long: true }).play.spent[`own:${id}`], undefined);
	no(p, spend(`own:${id}`, 3, 11), 'invalid');
	assert.deepEqual(after(p, { kind: 'untrack', id }).play, play(), 'with what was spent of it');
	no(play(), { kind: 'untrack', id }, 'stale');

	const back = (b: 'short' | 'never') => {
		const own = [{ id: 'x', name: 'X', max: 3, back: b }];
		return [false, true].map((long) => after(play({ own, spent: { 'own:x': 2 } }), { kind: 'rest', long }).play.spent['own:x']);
	};
	assert.deepEqual(back('short'), [undefined, undefined]);
	assert.deepEqual(back('never'), [2, 2]);
});

test('limits of own counters', () => {
	const track = (over: object): Step => ({ kind: 'track', name: 'X', max: 3, back: 'long', ...over }) as Step;
	for (const bad of [{ name: 'x'.repeat(61) }, { name: '  ' }, { name: 5 }, { max: 0 }, { max: 100 }, { max: 1.5 }, { back: 'dawn' }]) no(play(), track(bad), 'invalid');
	const own = Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, name: 'X', max: 1, back: 'long' as const }));
	no(play({ own }), track({}), 'invalid', /at most 20/);
});

test('what was stored fits the character as it is now', () => {
	const p = settled(play({ spent: { rage: 4, gone: 2, 'own:x': 1 }, concentration: 'fireball' }), { ...limits, max: { rage: 3 } });
	assert.deepEqual([p.spent, p.concentration], [{ rage: 3 }, null]);
	assert.deepEqual(settled(null, limits), NEW_PLAY);
	no(p, spend('rage', 4, 3), 'stale', /3 spent/, { ...limits, max: { rage: 3 } });
});

test('steps that make no sense are refused', () => {
	for (const bad of [null, 5, {}, { kind: 'fly' }, { kind: 'spend' }, { kind: 'spend', what: 'rage', from: '0', to: 1 }, { kind: 'exhaustion', from: 0 }]) no(play(), bad as Step, 'invalid');
});

test('limits come from the build: slots, uses and spells that need concentration', () => {
	const conc = (id: string, level: number, more: Partial<Entry> = {}): Entry => ({ ...spell(id, level, 'wizard'), concentration: true, ...more });
	const all = [...entries, conc('web', 2), conc('haste', 3), conc('detect', 1, { ritual: true }), conc('blur', 2)];
	const content = { lookup: makeLookup(all), catalog: all };
	const b = wizard({ speciesId: 'human', spells: [...picks('wizard', 'web', 'w1'), { classId: 'wizard', spellId: 'blur', prepared: false }, { classId: 'wizard', spellId: 'detect', prepared: false }] });
	const l = limitsOf(b, computeSheet(b, content.lookup), content);
	assert.deepEqual(l.max, { 'slot:1': 4, 'slot:2': 2, 'feature-wizard-arcane-recovery': 1 });
	assert.deepEqual(l.concentration.map((s) => s.id), ['detect', 'web'], 'prepared ones, and rituals from the spellbook');
	assert.equal(l.tireless, false);

	const warlock = wizard({ classes: [{ classId: 'warlock', level: 3 }], spells: [] });
	const w = limitsOf(warlock, computeSheet(warlock, content.lookup), content);
	assert.deepEqual([w.max.pact, w.short.pact, w.max['slot:1']], [2, 'all', undefined]);
	const ranger = wizard({ classes: [{ classId: 'ranger', level: 10 }], spells: [] });
	assert.equal(limitsOf(ranger, computeSheet(ranger, content.lookup), content).tireless, true);
});

test('notes of conditions, next to what they affect', () => {
	assert.deepEqual(conditionNotes(play(), 'attacks'), []);
	assert.deepEqual(conditionNotes(play({ conditions: ['poisoned'], exhaustion: 2 }), 'attacks'), ['Poisoned: disadvantage on attack rolls', 'Exhaustion 2: −4 on attack rolls']);
	assert.deepEqual(conditionNotes(play({ conditions: ['restrained', 'stunned'] }), 'speed'), ['Restrained: speed 0']);
	assert.deepEqual(conditionNotes(play({ exhaustion: 1 }), 'speed'), ['Exhaustion 1: 5 feet slower']);
});
