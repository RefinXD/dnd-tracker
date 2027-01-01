// What a character has spent, for a page that stays up to date while it's open: GET reads it, POST takes one step.
import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth/guard.ts';
import { readPlay, takeStep } from '#lib/server/party/play.ts';
import type { Step } from '#lib/rules/play.ts';
import type { RequestHandler } from './$types';

const fresh = { headers: { 'cache-control': 'no-store' } };

export const GET: RequestHandler = ({ locals, params }) => {
	const now = readPlay(requireUser(locals), params.id);
	if (!now) error(404, 'Character not found');
	return json(now, fresh);
};

export const POST: RequestHandler = async ({ locals, params, request }) => {
	const me = requireUser(locals);
	// Another site can't send this type without asking first, so it can't take steps for someone who is signed in here.
	if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') error(415, 'Send JSON.');
	const body = (await request.json().catch(() => null)) as { step?: Step; seen?: unknown } | null;
	const kind = body?.step?.kind;
	if (!body?.step || ((kind === 'rest' || kind === 'undo') && typeof body.seen !== 'string')) error(400, "That didn't work. Reload the page and try again.");
	const taken = takeStep(me, params.id, body.step, typeof body.seen === 'string' ? body.seen : undefined);
	if (!taken.ok) error(taken.status, taken.message);
	return json(taken, fresh);
};
