import { CLASSES } from '#lib/rules/index.ts';
import type { Build } from '#lib/rules/types.ts';
import { requireUser } from '#lib/server/auth/guard.ts';
import { loadContent } from '#lib/server/content.ts';
import { reviewBuild } from '#lib/server/party/core.ts';
import { listParty } from '#lib/server/party/store.ts';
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

	// Drafts are for the DM only.
	const drafts = all.flatMap(({ character: c, draft, imported }) => {
		if (!dm || !draft) return [];
		const r = reviewBuild(draft, lookup, imported);
		return [{ id: c.id, name: c.name, line: line(draft), differences: r.differences.length, toSettle: r.toSettle.length, problems: r.problems.length }];
	});
	return { party, drafts, dm };
}) satisfies PageServerLoad;
