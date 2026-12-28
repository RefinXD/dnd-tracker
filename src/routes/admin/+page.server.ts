import { error, fail } from '@sveltejs/kit';
import { requireConfig } from '#lib/server/auth/config.ts';
import { createInvite, createReset, listUsers, openInvites, removePlayer, revokeInvite } from '#lib/server/auth/store.ts';
import type { Actions, PageServerLoad } from './$types';

// The DM's page: invite players, revoke unused links, make password reset links, remove players. src/hooks.server.ts already keeps others out.
function dm(locals: App.Locals) {
	if (locals.user?.role !== 'dm') error(403, 'Only the DM can do this.');
	return locals.user;
}

export const load = (({ locals }) => {
	const me = dm(locals);
	const users = listUsers(me.campaignId).sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'dm' ? -1 : 1));
	const invites = openInvites(me.campaignId).sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
	return { users, invites };
}) satisfies PageServerLoad;

export const actions = {
	invite: ({ locals, url }) => {
		const me = dm(locals);
		const { token, expiresAt } = createInvite(me.campaignId, me.id, requireConfig().sessionSecret);
		return { inviteUrl: `${url.origin}/invite/${token}`, expiresAt };
	},
	revoke: async ({ locals, request }) => {
		const me = dm(locals);
		const id = (await request.formData()).get('id');
		if (typeof id !== 'string' || !id) return fail(400, { problem: 'Missing invite.' });
		revokeInvite(me.campaignId, id);
		return { revoked: true };
	},
	reset: async ({ locals, request, url }) => {
		const me = dm(locals);
		const id = (await request.formData()).get('userId');
		if (typeof id !== 'string' || !id) return fail(400, { problem: 'Missing player.' });
		const link = createReset(me.campaignId, id, requireConfig().sessionSecret);
		if (!link) return fail(400, { problem: "That player couldn't be found." });
		return { resetUrl: `${url.origin}/reset/${link.token}`, resetFor: link.name, expiresAt: link.expiresAt };
	},
	remove: async ({ locals, request }) => {
		const me = dm(locals);
		const id = (await request.formData()).get('userId');
		if (typeof id !== 'string' || !id) return fail(400, { problem: 'Missing player.' });
		if (!removePlayer(me.campaignId, id)) return fail(400, { problem: "That player couldn't be removed." });
		return { removed: true };
	}
} satisfies Actions;
