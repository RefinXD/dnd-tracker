// Run with: npm run test:builder
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { AutoSave, type Answer, type SaveState } from './autosave.ts';

/** A page that saves words. The server answers what `answers` says, in order, and with a new version after that. */
function page(...answers: (Answer | 'lost')[]) {
	const sent: string[] = [];
	const shown: SaveState[] = [];
	let n = 0;
	const save = new AutoSave<string>({
		version: 'v0',
		send: async (work, version) => {
			sent.push(`${work} on ${version}`);
			const answer = answers.shift();
			if (answer === 'lost') throw new Error('no connection');
			return answer ?? { ok: true, version: `v${++n}` };
		},
		show: (s) => shown.push(s)
	});
	return { save, sent, shown, last: () => shown.at(-1)! };
}
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
async function pass(ms: number) {
	mock.timers.tick(ms);
	await settle();
}
const timed = (name: string, run: () => Promise<void>) =>
	test(name, async () => {
		mock.timers.enable({ apis: ['setTimeout'] });
		try {
			await run();
		} finally {
			mock.timers.reset();
		}
	});

timed('saves one second after the last change, with the latest version', async () => {
	const { save, sent, last } = page();
	save.change('a');
	await pass(900);
	save.change('ab');
	await pass(900);
	assert.deepEqual(sent, []);
	assert.ok(save.unsaved);
	await pass(100);
	assert.deepEqual(sent, ['ab on v0']);
	assert.equal(last().kind, 'saved');
	assert.ok(!save.unsaved);
	save.change('abc');
	await pass(1000);
	assert.deepEqual(sent, ['ab on v0', 'abc on v1']);
});

timed('one save at a time: a change meanwhile is saved after it', async () => {
	const sent: string[] = [];
	let answer: (a: Answer) => void = () => {};
	const save = new AutoSave<string>({ version: 'v0', send: (work, version) => (sent.push(`${work} on ${version}`), new Promise((done) => (answer = done))), show: () => {} });
	save.change('a');
	await pass(1000);
	save.change('b');
	await pass(5000);
	assert.deepEqual(sent, ['a on v0']);
	answer({ ok: true, version: 'v1' });
	await settle();
	assert.deepEqual(sent, ['a on v0', 'b on v1']);
});

timed('without a connection it keeps the work, says so, and tries again every 10 seconds', async () => {
	const { save, sent, last } = page('lost', 'lost');
	save.change('a');
	await pass(1000);
	assert.deepEqual(last(), { kind: 'failed', message: 'Not saved. Trying again…' });
	assert.ok(save.unsaved);
	await pass(10_000);
	await pass(10_000);
	assert.deepEqual(sent, ['a on v0', 'a on v0', 'a on v0']);
	assert.equal(last().kind, 'saved');
});

timed('when only the answer got lost, the work after it is still saved', async () => {
	const { save, sent } = page('lost');
	save.change('a');
	await pass(1000);
	save.change('ab');
	await pass(1000);
	assert.deepEqual(sent, ['a on v0', 'a on v0', 'ab on v1'], 'asks for the version of the first one before it sends the next');
	assert.ok(!save.unsaved);
});

timed('back online, it saves at once', async () => {
	const { save, sent } = page('lost');
	save.change('a');
	await pass(1000);
	save.retry();
	await settle();
	assert.equal(sent.length, 2);
	await pass(60_000);
	assert.equal(sent.length, 2, 'and not once more when the 10 seconds are over');
});

timed('after signing out it says so, and goes on once they signed in again', async () => {
	const ended: Answer = { ok: false, again: true, message: 'Your session has ended. Sign in in another tab, then come back here.' };
	const { save, last } = page(ended);
	save.change('a');
	await pass(1000);
	assert.deepEqual(last(), { kind: 'failed', message: ended.message });
	await pass(10_000);
	assert.equal(last().kind, 'saved');
});

timed('when it changed in another tab, it stops for good', async () => {
	const { save, sent, last } = page({ ok: false, message: 'This changed in another tab.' });
	save.change('a');
	await pass(1000);
	assert.deepEqual(last(), { kind: 'stopped', message: 'This changed in another tab.' });
	save.change('b');
	save.retry();
	await pass(60_000);
	assert.equal(sent.length, 1);
	assert.ok(save.unsaved);
	assert.equal(await save.flush(), false);
});

timed('before sending, everything is saved first', async () => {
	const { save, sent } = page();
	save.change('a');
	assert.equal(await save.flush(), true);
	assert.deepEqual(sent, ['a on v0']);
	assert.equal(save.version, 'v1');
	assert.equal(await save.flush(), true);
	await pass(5000);
	assert.equal(sent.length, 1, 'nothing left to save');
	const offline = page('lost');
	offline.save.change('a');
	assert.equal(await offline.save.flush(), false);
});

timed('flush waits for the save that is under way', async () => {
	let answer: (a: Answer) => void = () => {};
	const save = new AutoSave<string>({ version: 'v0', send: () => new Promise((done) => (answer = done)), show: () => {} });
	save.change('a');
	await pass(1000);
	const done = save.flush();
	answer({ ok: true, version: 'v1' });
	assert.equal(await done, true);
	assert.equal(save.version, 'v1');
});

timed('stopping gives up what is left', async () => {
	const { save, sent } = page();
	save.change('a');
	await save.stop();
	await pass(60_000);
	assert.deepEqual([sent, save.unsaved], [[], false]);
});
