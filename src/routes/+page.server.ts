import { CLASSES } from '#lib/rules/index.ts';
import type { Build } from '#lib/rules/types.ts';
import { requireUser } from '#lib/server/auth/guard.ts';
import { loadContent } from '#lib/server/content.ts';
import { reviewBuild } from '#lib/server/party/core.ts';
import { canSee, listParty } from '#lib/server/party/store.ts';
import type { PageServerLoad } from './$types';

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
			const { sheet, problems, toSettle } = reviewBuild(c.build, lookup, imported);
			return { id: c.id, name: c.name, isSample: c.isSample, owner, pending: false as const, line: line(c.build), hp: sheet.hp, ac: sheet.ac, passivePerception: sheet.passive.perception, problems: problems.length, toSettle: toSettle.length };
		});

	// Drafts are for the DM and the player who has to fill them in. Those waiting for the reader come first.
	const drafts = all.flatMap((item) => {
		const { character: c, draft, imported, owner, state, holder } = item;
		if (!draft || !canSee(me, item)) return [];
		const r = reviewBuild(draft, lookup, imported);
		return [{ yours: dm ? holder === 'dm' : holder === 'player', owner, state, holder, id: c.id, name: c.name, line: line(draft), differences: r.differences.length, toSettle: r.toSettle.length, problems: r.problems.length }];
	}).sort((a, b) => Number(b.yours) - Number(a.yours) || Number(b.state === 'submitted') - Number(a.state === 'submitted'));
	return { party, drafts, dm };
}) satisfies PageServerLoad;
