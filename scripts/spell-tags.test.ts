// Run with: npm run test:library
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traitLine } from '../src/lib/library/spells.ts';
import { OTHER_SPELL_TAGS, SRD_SPELL_TAGS, tagsFor } from './spell-tags.ts';

const all = [...SRD_SPELL_TAGS, ...OTHER_SPELL_TAGS];

test('339 SRD spells and 55 others are tagged', () => assert.deepEqual([SRD_SPELL_TAGS.size, OTHER_SPELL_TAGS.size], [339, 55]));

test('every spell has a trait, and damage types go with Damage', () => {
	for (const [key, t] of all) {
		assert.ok(t.traits?.length, `${key} has no trait`);
		if (t.damageTypes) assert.ok(t.traits.includes('damage'), `${key} has a damage type but not Damage`);
	}
	// Its damage is the weapon's own.
	assert.deepEqual(all.filter(([, t]) => t.traits?.includes('damage') && !t.damageTypes).map(([key]) => key), ['swift quiver']);
});

test('the sample the DM approved', () => {
	const srd = (id: string) => traitLine(tagsFor({ id, name: '', srd: true })!);
	assert.deepEqual(
		['fireball', 'cure-wounds', 'bless', 'hold-person', 'detect-magic', 'vampiric-touch', 'spirit-guardians', 'spike-growth', 'aid', 'goodberry', 'polymorph', 'invisibility', 'misty-step', 'counterspell', 'lesser-restoration', 'ray-of-frost', 'shield', 'summon-dragon', 'find-familiar'].map(srd),
		['Damage (Fire)', 'Healing', 'Support', 'Control', 'Utility', 'Damage (Necrotic), Healing', 'Damage (Necrotic, Radiant), Control', 'Damage (Piercing), Control', 'Healing, Support', 'Healing, Utility', 'Support, Control', 'Support, Utility', 'Utility', 'Control', 'Healing', 'Damage (Cold)', 'Support', 'Summoning', 'Utility, Summoning']
	);
	assert.equal(traitLine(tagsFor({ id: 'x', name: 'thorn whip', srd: false })!), 'Damage (Piercing), Control');
	assert.equal(traitLine(tagsFor({ id: 'x', name: 'Absorb Elements', srd: false })!), 'Support');
	assert.equal(tagsFor({ id: 'x', name: 'Homemade Spell', srd: false }), undefined);
});
