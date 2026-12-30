import { fail } from '@sveltejs/kit';
import { checklist } from '#lib/onboarding.ts';
import { CLASSES } from '#lib/rules/index.ts';
import type { Build } from '#lib/rules/types.ts';
import { requireUser } from '#lib/server/auth/guard.ts';
import { hiddenHelp, openInvites, setHidden } from '#lib/server/auth/store.ts';
import { loadContent } from '#lib/server/content.ts';
import { reviewBuild } from '#lib/server/party/core.ts';
import { homeRequests } from '#lib/server/party/request-view.ts';
import { canSee, giveCharacter, listParty, playersWithout, unclaimed } from '#lib/server/party/store.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (({ locals }) => {
	const me = requireUser(locals);
	const dm = me.role === 'dm';
	const { lookup } = loadContent(me.campaignId);
	const line = (b: Build) =>
		[lookup(b.lineageId ?? b.speciesId)?.name ?? b.speciesId, b.classes.map((k) => `${CLASSES[k.classId]?.name ?? k.classId} ${k.level}`).join(' / ')].join(' · ');
	const all = listParty(me.campaignId);

	const party = all
		.filter((c) => !c.draft)
		.map(({ character: c, owner, imported }) => {
			if (!c.build) return { id: c.id, name: c.name, isSample: c.isSample, owner, pending: true as const };
			const { sheet, problems, toSettle } = reviewBuild(c.build, lookup, imported, c.items);
			return { id: c.id, name: c.name, isSample: c.isSample, owner, pending: false as const, line: line(c.build), hp: sheet.hp, ac: sheet.ac, passivePerception: sheet.passive.perception, problems: problems.length, toSettle: toSettle.length };
		});

	// Drafts are for the DM and the player who has to fill them in. Those waiting for the reader come first.
	const drafts = all.flatMap((item) => {
		const { character: c, draft, imported, owner, state, holder } = item;
		if (!draft || !canSee(me, item)) return [];
		const r = reviewBuild(draft, lookup, imported, c.items);
		return [{ yours: dm ? holder === 'dm' : holder === 'player', owner, state, holder, id: c.id, name: c.name, line: line(draft), differences: r.differences.length, toSettle: r.toSettle.length, problems: r.problems.length }];
	}).sort((a, b) => Number(b.yours) - Number(a.yours) || Number(b.state === 'submitted') - Number(a.state === 'submitted'));

	const mine = dm ? [] : all.filter((c) => c.character.ownerId === me.id).map(({ character: c, draft, state, holder, imported }) => {
		const r = draft && reviewBuild(draft, lookup, imported, c.items);
		return { id: c.id, name: c.name, accepted: !!c.build, state, holder, open: r ? r.toSettle.length + r.problems.length : 0 };
	});
	const promised = new Set(dm ? openInvites(me.campaignId).map((i) => i.characterId) : []);
	return {
		party,
		requests: homeRequests(me, all, lookup),
		drafts,
		dm,
		name: me.name,
		waiting: !dm && !mine.length,
		steps: hiddenHelp(me.id).includes('checklist') ? null : checklist(mine),
		without: dm ? playersWithout(me.campaignId).map(({ id, name }) => ({ id, name })) : [],
		unclaimed: dm ? unclaimed(me.campaignId).map((c) => ({ ...c, promised: promised.has(c.id) })) : []
	};
}) satisfies PageServerLoad;

export const actions = {
	hide: ({ locals }) => {
		setHidden(requireUser(locals).id, 'checklist', true);
	},
	give: async ({ locals, request }) => {
		const me = requireUser(locals);
		if (me.role !== 'dm') return fail(403, { problem: 'Only the DM can do this.' });
		const form = await request.formData();
		const result = giveCharacter(me.campaignId, String(form.get('character') ?? ''), String(form.get('player') ?? ''));
		if (result === 'gone') return fail(400, { problem: 'Pick a character that nobody plays yet.' });
		if (result === 'no-such-player') return fail(400, { problem: 'That player is no longer in the campaign.' });
	}
} satisfies Actions;
