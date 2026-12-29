// Run with: npm run test:onboarding
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checklist, type Mine } from './onboarding.ts';

const mine = (o: Partial<Mine> = {}): Mine => ({ id: 'n', name: 'Natasha', accepted: false, state: 'draft', holder: 'player', open: 3, ...o });
const short = (list: Mine[]) => checklist(list)?.map((s) => `${s.state}: ${s.label}${s.link ? ` [${s.link.text}]` : ''}`);

test('a fresh draft: finish it first', () => {
	assert.deepEqual(short([mine()]), ['done: Join the party', 'now: Finish Natasha: 3 things to settle [Continue]', 'later: Send it to the DM', 'later: The DM accepts it']);
	assert.equal(checklist([mine()])![1].link!.href, '/characters/n');
	assert.match(short([mine({ open: 1 })])![1], /1 thing to settle/);
});

test('nothing open: send it', () => {
	assert.deepEqual(short([mine({ open: 0 })]), ['done: Join the party', 'done: Finish Natasha', 'now: Send it to the DM [Check and send]', 'later: The DM accepts it']);
});

test('sent: the DM is next, also with things left open', () => {
	for (const open of [0, 2]) assert.deepEqual(short([mine({ state: 'submitted', holder: 'dm', open })]), ['done: Join the party', 'done: Finish Natasha', 'done: Send it to the DM', 'now: The DM is reviewing it. Nothing for you to do']);
});

test('returned: the note comes first, whatever is open', () => {
	for (const open of [0, 2]) assert.deepEqual(short([mine({ state: 'returned', open })]), ['done: Join the party', 'now: The DM returned Natasha with a note [Read it]', 'later: Send it to the DM again', 'later: The DM accepts it']);
});

test('no character yet, or one accepted: no checklist', () => {
	assert.equal(checklist([]), null);
	assert.equal(checklist([mine({ accepted: true, state: 'approved', holder: 'dm' })]), null);
	assert.equal(checklist([mine(), mine({ id: 'b', accepted: true })]), null, 'they know how it works by now');
});

test('of several drafts, the one that needs the player most', () => {
	const sent = mine({ id: 's', name: 'Sent', state: 'submitted', holder: 'dm' });
	const back = mine({ id: 'r', name: 'Back', state: 'returned' });
	assert.match(short([sent, mine()])![1], /Finish Natasha/);
	assert.match(short([sent, mine(), back])![1], /returned Back/);
});
