// Run with: npm run test:rules
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeLookup, optionKey } from './lookup.ts';
import type { Entry } from './types.ts';

const invocation = (id: string, name: string): Entry => ({ id, type: 'class-option', name, group: 'invocation' });
const find = (name: string, ...entries: Entry[]) => makeLookup(entries)(optionKey('invocation', name))?.id;

test('a stored option can end with a detail, such as the cantrip it is for', () => {
	const blast = invocation('blast', 'Agonizing Blast');
	assert.equal(find('Agonizing Blast (Eldritch Blast)', blast), 'blast');
	assert.equal(find('Laser Blast (Eldritch Blast)', blast), undefined);
	assert.equal(find('Agonizing Blast (Fire)', blast, invocation('fire', 'Agonizing Blast (Fire)')), 'fire'); // the exact name goes first
	assert.equal(makeLookup([blast])('blast (old)'), undefined); // ids have no details
});
