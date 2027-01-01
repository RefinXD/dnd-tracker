// What the pages show of an open request, and to whom. Tested in ./requests.test.ts.
import { buildChanges } from '../../builder/changes.ts';
import { wear } from '../../rules/index.ts';
import type { Build, Item, Lookup } from '../../rules/types.ts';
import { reviewBuild } from './core.ts';
import { SWAPPED, openRequest, waitingRequests, type OpenRequest } from './requests.ts';
import { canManage, type Listed, type Me } from './store.ts';

const levels = (b: Build) => b.classes.reduce((sum, c) => sum + c.level, 0);
const titleOf = (r: OpenRequest) => (r.kind === 'level-up' ? `level ${levels(r.base)} → ${levels(r.proposed)}` : 'changes');

/** "today", "yesterday" or "on 28 December", for the middle of a sentence. */
export function dayOf(date: Date, now = new Date()): string {
	const start = (d: Date, back = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
	if (start(date) === start(now)) return 'today';
	if (start(date) === start(now, 1)) return 'yesterday';
	return `on ${dateOf(date, now)}`;
}
/** "28 December", with the year when it isn't this one. */
export const dateOf = (date: Date, now = new Date()) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });

/** What the DM checks before accepting. Requests have no other sheet to differ from. */
function reviewOf(r: OpenRequest, items: Item[] | null, lookup: Lookup) {
	const { problems, warnings, allowed, toSettle, canAccept } = reviewBuild(r.proposed, lookup, null, items);
	return { problems, warnings, allowed, toSettle, canAccept };
}

/**
 * A character's open request, for its page. Null for everyone but its player and the DM. The DM gets the content once it's
 * sent: until then, and after returning it, it's the player's unfinished work.
 */
export function requestFor(me: Me, c: Listed, lookup: Lookup) {
	if (!canManage(me, c)) return null;
	const r = openRequest(me.campaignId, c.character.id);
	if (!r) return null;
	const dm = me.role === 'dm';
	const visible = !dm || r.state === 'submitted';
	const { items } = c.character;
	return {
		title: titleOf(r),
		level: r.kind === 'level-up' ? levels(r.proposed) : null,
		state: r.state,
		owner: c.owner,
		sent: r.submittedAt && dayOf(r.submittedAt),
		version: r.version,
		playerNote: visible ? r.playerNote : '',
		dmNote: r.dmNote,
		bySwap: r.dmNote === SWAPPED, // it went back by itself, without the DM
		changes: visible ? buildChanges(wear(r.base, items, lookup), wear(r.proposed, items, lookup), lookup) : null,
		review: dm && visible ? reviewOf(r, items, lookup) : null
	};
}
export type ShownRequest = NonNullable<ReturnType<typeof requestFor>>;

/** The requests on the home page: what waits for the DM, or a player's own. */
export function homeRequests(me: Me, party: Listed[], lookup: Lookup) {
	const card = (r: OpenRequest, { character: c, owner }: Listed) => ({ id: c.id, name: c.name, title: titleOf(r), owner, state: r.state, sent: r.submittedAt && dayOf(r.submittedAt), problems: 0, toSettle: 0 });
	if (me.role !== 'dm')
		return party
			.filter((c) => c.character.ownerId === me.id && canManage(me, c))
			.flatMap((c) => {
				const r = openRequest(me.campaignId, c.character.id);
				return r ? [card(r, c)] : [];
			});
	return waitingRequests(me.campaignId).flatMap((r) => {
		const c = party.find((x) => x.character.id === r.characterId);
		if (!c) return [];
		if (r.state !== 'submitted') return [card(r, c)];
		const { problems, toSettle } = reviewOf(r, c.character.items, lookup);
		return [{ ...card(r, c), problems: problems.length, toSettle: toSettle.length }];
	});
}
