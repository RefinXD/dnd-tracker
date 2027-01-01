// The page to level up or change an accepted character. A player's work is saved as a request, see
// src/lib/server/party/requests.ts. What the DM changes applies right away, and so does a swap of spells or masteries. Who may do what is checked again where it's saved.
import { error, fail, redirect } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth/guard.ts';
import { builderEntries } from '#lib/server/content.ts';
import { SWAPPED, discardRequest, openRequest, saveAsDm, saveRequest, saveSwap, sendRequest, type Refused } from '#lib/server/party/requests.ts';
import { canManage, getCharacter, versionOf } from '#lib/server/party/store.ts';
import { swapFields } from '#lib/builder/swaps.ts';
import type { Allowed } from '#lib/rules/types.ts';
import type { Actions, PageServerLoad } from './$types';

/** The accepted character, for its player and the DM. Anyone else gets a 404. */
function find(locals: App.Locals, id: string) {
	const me = requireUser(locals);
	const found = getCharacter(me.campaignId, id);
	const build = found?.character.build;
	if (!found || !build || found.character.isSample || !canManage(me, found)) error(404, 'Character not found');
	return { me, dm: me.role === 'dm', character: found.character, build };
}

export const load = (({ locals, params, url }) => {
	const { me, dm, character, build } = find(locals, params.id);
	const mode = url.searchParams.get('mode');
	const swapping = mode === 'swap';
	const open = openRequest(me.campaignId, params.id);
	// The sheet says how the request stands. A swap is about the approved character, whatever the request has.
	if (swapping ? !swapFields(build).length : open && (dm || open.state === 'submitted')) redirect(303, `/characters/${params.id}`);
	const request = swapping ? null : open;
	return {
		id: params.id,
		name: character.name,
		dm,
		level: mode === 'level',
		swapping,
		carried: swapping && !!open, // the open request gets the swap too
		base: request?.base ?? build,
		proposed: request?.proposed ?? null,
		version: request?.version ?? versionOf(build),
		playerNote: request?.playerNote ?? '',
		dmNote: request?.state === 'returned' ? request.dmNote : null,
		bySwap: request?.dmNote === SWAPPED,
		items: character.items,
		entries: builderEntries(me.campaignId)
	};
}) satisfies PageServerLoad;

const refused = ({ reason, message }: Refused) => fail(reason === 'stale' ? 409 : reason === 'not-yours' ? 403 : 400, { message });
const value = (form: FormData, name: string) => String(form.get(name) ?? '');
/** JSON from the page. What it holds is checked where it's used. */
function parsed(form: FormData, name: string): unknown {
	try {
		return JSON.parse(value(form, name));
	} catch {
		return null;
	}
}

export const actions = {
	save: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const form = await request.formData();
		const saved = saveRequest(me, params.id, { build: parsed(form, 'build'), note: value(form, 'note'), version: value(form, 'version') });
		return saved.ok ? { version: saved.version } : refused(saved);
	},
	send: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const sent = sendRequest(me, params.id, value(await request.formData(), 'version'));
		if (!sent.ok) return refused(sent);
		redirect(303, `/characters/${params.id}`);
	},
	discard: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const done = discardRequest(me, params.id, value(await request.formData(), 'version'));
		if (!done.ok) return refused(done);
		redirect(303, `/characters/${params.id}`);
	},
	swap: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const form = await request.formData();
		const saved = saveSwap(me, params.id, { build: parsed(form, 'build'), version: value(form, 'version') });
		if (!saved.ok) return refused(saved);
		redirect(303, `/characters/${params.id}`);
	},
	apply: async ({ locals, params, request }) => {
		const { me } = find(locals, params.id);
		const form = await request.formData();
		const allow = parsed(form, 'allow');
		const saved = saveAsDm(me, params.id, { build: parsed(form, 'build'), version: value(form, 'version'), allow: Array.isArray(allow) ? (allow.filter((a) => a && typeof a === 'object') as Allowed[]) : [] });
		if (!saved.ok) return refused(saved);
		redirect(303, `/characters/${params.id}`);
	}
} satisfies Actions;
