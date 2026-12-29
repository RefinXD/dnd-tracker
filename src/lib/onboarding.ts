// A new player's way to an accepted character, as steps that follow the real state. Tested in ./onboarding.test.ts.

/** One of the player's characters. */
export interface Mine {
	id: string;
	name: string;
	accepted: boolean;
	state: string | null; // of the draft
	holder: 'dm' | 'player';
	open: number; // things to settle, and broken rules
}

export interface Step {
	label: string;
	state: 'done' | 'now' | 'later';
	link?: { href: string; text: string };
}

/** Returned drafts first, then ones the player still has, then ones the DM is looking at. */
const urgency = (c: Mine) => (c.holder !== 'player' ? 2 : c.state === 'returned' ? 0 : 1);

/** Null without a character, and once any is accepted: by then they know how it works. */
export function checklist(characters: Mine[]): Step[] | null {
	if (!characters.length || characters.some((c) => c.accepted)) return null;
	const c = [...characters].sort((a, b) => urgency(a) - urgency(b))[0];
	const href = `/characters/${c.id}`;
	const joined: Step = { label: 'Join the party', state: 'done' };
	const accepts: Step = { label: 'The DM accepts it', state: 'later' };

	if (c.holder !== 'player')
		return [joined, { label: `Finish ${c.name}`, state: 'done' }, { label: 'Send it to the DM', state: 'done' }, { label: 'The DM is reviewing it. Nothing for you to do', state: 'now' }];
	if (c.state === 'returned')
		return [joined, { label: `The DM returned ${c.name} with a note`, state: 'now', link: { href, text: 'Read it' } }, { label: 'Send it to the DM again', state: 'later' }, accepts];
	if (c.open)
		return [joined, { label: `Finish ${c.name}: ${c.open} ${c.open === 1 ? 'thing' : 'things'} to settle`, state: 'now', link: { href, text: 'Continue' } }, { label: 'Send it to the DM', state: 'later' }, accepts];
	return [joined, { label: `Finish ${c.name}`, state: 'done' }, { label: 'Send it to the DM', state: 'now', link: { href, text: 'Check and send' } }, accepts];
}

/** What a player can hide for good, stored with their account. */
export const HIDEABLE = ['checklist', 'tips'] as const;
export type Hideable = (typeof HIDEABLE)[number];
