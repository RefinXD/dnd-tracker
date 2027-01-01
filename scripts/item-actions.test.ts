// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ACTIONS } from '../src/lib/library/fields.ts';
import { ITEM_ACTIONS, NO_ITEM_ACTION, UNSAID, itemTagProblems } from './item-actions.ts';

test('nothing is both tagged and left out on purpose, and every tag fits the form', () => {
	assert.deepEqual(NO_ITEM_ACTION.filter((id) => ITEM_ACTIONS[id]), []);
	assert.deepEqual(UNSAID.filter((id) => !ITEM_ACTIONS[id]), []);
	for (const [id, list] of Object.entries(ITEM_ACTIONS)) {
		assert.ok(list.length > 0 && list.length <= MAX_ACTIONS, id);
		for (const t of list) assert.ok(t.name && t.name.length <= 60 && (t.text ?? '').length <= 200 && !/\.$/.test(t.text ?? ''), `${id}: ${t.name}`);
	}
});

const row = (id: string, description: string) => ({ id, name: id, description });
const times = new Map([['Web', 'Action'], ['Jump', 'Bonus Action'], ['Wounds', '1 action'], ['Mass Wounds', 'Bonus Action'], ['Scry', '10 minutes']]);
const problems = (r: ReturnType<typeof row>, tags: Parameters<typeof itemTagProblems>[2], no: string[] = [], unsaid: string[] = []) => itemTagProblems([r], times, tags, no, unsaid);

test('a tag has to agree with the text', () => {
	const staff = row('staff', 'As a Magic action, you throw it. As a Bonus Action, it returns.');
	assert.deepEqual(problems(staff, { staff: [{ kind: 'action', name: 'Throw' }, { kind: 'bonus', name: 'Return' }] }), []);
	assert.deepEqual(problems(staff, { staff: [{ kind: 'reaction', name: 'Throw' }] }), ["staff: Throw is tagged as a reaction, but its text doesn't say so."]);
	assert.deepEqual(problems(staff, {}), ['staff mentions a kind of action, but has no tag.']);
	assert.deepEqual(problems(staff, {}, ['staff']), []);
	assert.deepEqual(problems(row('net', 'When you take the Attack action, throw it.'), { net: [{ kind: 'action', name: 'Throw' }] }), []);
	const potion = row('potion', 'When you drink it, you fly.');
	assert.equal(problems(potion, { potion: [{ kind: 'bonus', name: 'Drink' }] }).length, 1);
	assert.deepEqual(problems(potion, { potion: [{ kind: 'bonus', name: 'Drink' }] }, [], ['potion']), []);
});

test('casting a spell takes what that spell takes, unless the item says otherwise', () => {
	const wand = row('wand', 'You can cast it.');
	const cast = (kind: 'action' | 'bonus', name: string, r = wand) => problems(r, { [r.id]: [{ kind, name }] }, [], [r.id]);
	assert.deepEqual([cast('action', 'Cast Web'), cast('bonus', 'Cast Jump'), cast('action', 'Cast Web or Wounds')], [[], [], []]);
	assert.deepEqual(cast('action', 'Cast Web, Jump or Wounds'), ['wand: Cast Web, Jump or Wounds is tagged as an action, but Jump takes Bonus Action.']);
	assert.deepEqual(cast('bonus', 'Cast Mass Wounds'), []);
	assert.equal(cast('action', 'Cast Scry').length, 1);
	assert.deepEqual(cast('bonus', 'Cast Web', row('ring', 'As a Bonus Action, you can cast Web.')), []);
});

test('numbers in our own words have to be in the text', () => {
	const acid = row('acid', 'As a Magic action, throw it within 20 feet: DC 13, or 2d6 damage in a 10-foot Cube.');
	const say = (text: string) => problems(acid, { acid: [{ kind: 'action', name: 'Throw it', text }] });
	assert.deepEqual(say('Within 20 feet, DC 13 or 2d6 damage, in 10 feet'), []);
	assert.deepEqual(say('Within 25 feet, DC 14 or 3d6 damage'), ["acid: Throw it says 25 and DC 14 and 3d6, but its text doesn't."]);
});
