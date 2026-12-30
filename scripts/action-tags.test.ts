// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_TAGS, NO_ACTION, cantripOf, tagProblems } from './action-tags.ts';

const described = (id: string, name: string, description: string) => ({ id, name, description });

test('nothing is both tagged and left out on purpose', () => assert.deepEqual(NO_ACTION.filter((id) => ACTION_TAGS[id]), []));

test('a tag has to agree with the text', () => {
	const rows = [
		described('good', 'Good', 'As a Bonus Action, you hum.'),
		described('wrong', 'Wrong', 'As a Bonus Action, you hum.'),
		described('species', 'Orc', 'Size: Medium\n\nQuick Feet. As a Bonus Action, you run.\n\nLoud Voice. As a Reaction, you shout.')
	];
	assert.deepEqual(tagProblems(rows, { good: [{ kind: 'bonus' }], species: [{ kind: 'bonus', name: 'Quick Feet' }, { kind: 'reaction', name: 'Loud Voice (once)' }] }, ['wrong']), []);
	assert.deepEqual(tagProblems(rows, { good: [{ kind: 'bonus' }], wrong: [{ kind: 'reaction' }], species: [{ kind: 'reaction', name: 'Quick Feet' }] }, []), [
		"Wrong is tagged as a reaction, but its text doesn't say so.",
		"Orc: Quick Feet is tagged as a reaction, but its text doesn't say so."
	]);
	assert.deepEqual(tagProblems(rows, { gone: [{ kind: 'action' }] }, ['good', 'wrong', 'species', 'lost']), ['There is no entry gone.', 'There is no entry lost.']);
	assert.deepEqual(tagProblems(rows, { good: [{ kind: 'bonus' }] }, ['species']), ['Wrong mentions a bonus action or reaction, but has no tag.']);
});

const spell = (more: object) => ({ index: 'test', name: 'Test', level: 0, range: '60 feet', description: 'The damage increases by 1d8 when you reach levels 5 (2d8), 11 (3d8), and 17 (4d8).', ...more });
const damage = (dice: string, type = 'Fire') => ({ damage: { damage_type: { name: type }, damage_at_slot_level: { '0': dice } } });

test('a damage cantrip from the open data', () => {
	assert.deepEqual(cantripOf(spell({ attack_type: 'ranged', ...damage('1d8') })), { dice: '1d8', type: 'fire', roll: 'attack' });
	const save = 'The target must succeed on a Wisdom saving throw. ';
	assert.deepEqual(cantripOf(spell({ ...damage('1d8', 'Psychic'), description: save + spell({}).description })), { dice: '1d8', type: 'psychic', roll: 'wis' });
	assert.deepEqual(cantripOf(spell({ attack_type: 'ranged', ...damage('1d10', 'Force'), description: 'The spell creates two beams at level 5, three beams at level 11, and four beams at level 17.' })), { dice: '1d10', type: 'force', roll: 'attack', beams: true });
	assert.equal(cantripOf(spell({})), undefined);
	assert.equal(cantripOf(spell({ level: 1, attack_type: 'ranged', ...damage('1d8') })), undefined);
});

test('a damage cantrip that works differently stops the seed', () => {
	assert.throws(() => cantripOf(spell({ attack_type: 'ranged', ...damage('1d8'), description: 'It grows.' })), /Test: .*levels 5, 11 and 17/);
	assert.throws(() => cantripOf(spell(damage('1d8'))), /Test: .*saving throw/);
});
