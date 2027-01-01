<script lang="ts">
	// A request to change an accepted character: the DM decides on it here, and its player sees how it stands.
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import type { ShownRequest } from '#lib/server/party/request-view.ts';
	import ChangesTable from './builder/ChangesTable.svelte';
	import ReviewLists from './ReviewLists.svelte';

	interface Props {
		request: ShownRequest;
		name: string; // the character's
		level: number; // on the sheet now
		dm: boolean;
		problem: string;
		ondone: () => void; // shows what happened, since most answers take this part off the page
	}
	let { request: r, name, level, dm, problem, ondone }: Props = $props();

	const player = $derived(r.owner ?? 'the player');
	const title = $derived(r.title.charAt(0).toUpperCase() + r.title.slice(1));
	const fix = $derived(r.review && `${r.review.problems.length === 1 ? 'Allow the rule problem' : 'Allow the rule problems'} first, or ${r.owner ? 'return' : 'discard'} it.`);
	const answers = enhance(() => async ({ update, result }) => {
		await update();
		if (result.type === 'success') ondone();
	});
</script>

{#snippet version()}<input type="hidden" name="version" value={r.version} />{/snippet}
{#snippet oops()}{#if problem}<p class="bad" role="alert">{problem}</p>{/if}{/snippet}
{#snippet discard(what: string)}
	<details>
		<summary class="button">Discard…</summary>
		<form method="POST" action="?/discardRequest" class="row" {@attach answers}>
			{@render version()}
			<p>{what} This can't be undone.</p>
			<button>Yes, discard it</button>
		</form>
	</details>
{/snippet}

<section class="card" aria-labelledby="request">
	{#if r.review}
		<h2 id="request">{title}, sent by {r.owner ?? 'a player who was removed'} {r.sent}</h2>
		{#if r.playerNote}<p class="pre"><b>{r.owner ? `${r.owner}'s note:` : "Player's note:"}</b> {r.playerNote}</p>{/if}
		{#if r.dmNote && !r.bySwap}<p class="pre"><b>You returned it before:</b> {r.dmNote}</p>{/if}
		<p class="mut small">{r.level ? `The sheet below still shows ${name} at level ${level}.` : 'The sheet below stays as it is until you accept.'}</p>
	{:else if dm}
		<h2 id="request">An unfinished change</h2>
		{#if !r.owner}
			<p>The player who made this was removed, so nobody can finish it. Discard it, and you can give {name} to someone else.</p>
		{:else if r.state === 'returned' && r.bySwap}
			<p>A spell or mastery swap changed it, so it went back to {r.owner} to check. You see it again once they send it.</p>
		{:else if r.state === 'returned'}
			<p>You returned it to {r.owner}. You see it again once they send it.</p>
			<p class="pre"><b>Your note:</b> {r.dmNote}</p>
		{:else}
			<p>{r.owner} is changing {name}. You see what changes once they send it.</p>
		{/if}
		{@render oops()}
		{@render discard(`What ${player} chose will be lost.`)}
	{:else}
		<h2 id="request">{title}</h2>
		{#if r.state === 'submitted'}
			<p>You sent it {r.sent}, and the DM is looking at it. Until they accept it, the sheet below stays as it is.</p>
		{:else if r.state === 'returned'}
			<p class="pre">{#if !r.bySwap}<b>The DM returned it:</b>{' '}{/if}{r.dmNote}</p>
		{:else}
			<p>You haven't sent this to the DM yet.</p>
		{/if}
		{#if r.playerNote}<p class="pre"><b>Your note:</b> {r.playerNote}</p>{/if}
		{@render oops()}
		{#if r.state === 'submitted'}
			<form method="POST" action="?/takeBackRequest" {@attach answers}><button>Take it back</button></form>
		{:else}
			<a class="button primary go" href="/characters/{page.params.id}/change">Continue your changes</a>
			{@render discard('What you chose will be lost.')}
		{/if}
	{/if}
</section>

{#if r.changes}
	<section class="card" aria-labelledby="request-changes">
		<h2 id="request-changes">{dm ? 'What changes' : 'What you changed'}</h2>
		{#if r.changes.choices.length || r.changes.numbers.length}<ChangesTable changes={r.changes} before="Now" />{:else}<p>Nothing.</p>{/if}
	</section>
{/if}

{#if r.review}
	<ReviewLists review={r.review} canAllow request={{ openNote: `This doesn't stop you from accepting. ${r.owner ?? 'Its player'} can fill it in later.` }} />

	<section class="card" aria-labelledby="answer">
		<h2 id="answer">Your answer</h2>
		{@render oops()}
		<form method="POST" action="?/acceptRequest" class="row middle" {@attach answers}>
			{@render version()}
			<button class="primary" disabled={!r.review.canAccept} aria-describedby="accept-help">{r.level ? `Accept level ${r.level}` : 'Accept the changes'}</button>
			<span id="accept-help" class="mut small">{r.review.canAccept ? 'The sheet changes right away.' : fix}</span>
		</form>
		{#if r.owner}
			<form method="POST" action="?/returnRequest" class="row part" {@attach answers}>
				{@render version()}
				<label>Return it, with a note<textarea name="note" rows="2" maxlength="1000" required></textarea></label>
				<button>Return to {r.owner}</button>
			</form>
		{/if}
		<div class="part">{@render discard(`What ${player} chose will be lost, and ${name} stays as they are.`)}</div>
	</section>
{/if}

<style>
	section { display: grid; gap: 12px; margin-top: 16px; }
	h2 { margin: 0; overflow-wrap: anywhere; }
	.pre { white-space: pre-wrap; overflow-wrap: anywhere; }
	.row { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
	.middle { align-items: center; }
	.go { justify-self: start; height: 44px; }
	.row label { flex: 0 1 460px; min-width: 0; }
	.part { border-top: 1px solid var(--line); padding-top: 16px; }
	button { flex: none; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
	.primary:disabled { color: var(--mut); background: var(--card); border-color: var(--line); cursor: default; }
	summary { width: fit-content; }
	details[open] form { margin-top: 12px; align-items: center; }
</style>
