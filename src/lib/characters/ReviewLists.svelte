<script lang="ts">
	// What the rules say about a build: what the DM has to resolve or allow, what is still open, and notes.
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import type { Issue } from '#lib/rules/types.ts';

	interface Props {
		review: { differences?: Issue[]; problems: Issue[]; warnings: Issue[]; allowed: Issue[]; toSettle: string[] };
		from?: string; // where the character was imported from
		canAllow: boolean;
		request?: { openNote: string }; // for a request, the reason fields are in view and this goes under what's open
	}
	let { review: r, from = '', canAllow, request }: Props = $props();

	let lists = $state<HTMLElement>();
	/** A problem moves to the notes when it's allowed, and back when that is undone. The button goes along, so the focus goes to its new place. */
	const moves = (to: 'notes' | 'problems') =>
		enhance(() => async ({ update, result }) => {
			await update();
			await tick();
			if (result.type === 'success') lists?.querySelector<HTMLElement>(`[data-list=${to}]`)?.focus({ preventScroll: true });
		});
	const allows = moves('notes');
	const undoes = moves('problems');
</script>

{#snippet issues(title: string, list: Issue[])}
	{#if list.length}
		<section class="card bad-card">
			<h2 data-list="problems" tabindex="-1">{title}</h2>
			<ul>
				{#each list as i (i.code + i.message)}
					<li>
						{i.message}
						{#if canAllow && request}
							{@render allow(i, 'Allow, because…')}
						{:else if canAllow}
							<details>
								<summary>Allow, because…</summary>
								{@render allow(i, 'Reason')}
							</details>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}
{#snippet allow(i: Issue, label: string)}
	<form method="POST" action="?/allow" class="row" {@attach allows}>
		<input type="hidden" name="code" value={i.code} /><input type="hidden" name="message" value={i.message} />
		<label>{label}<input name="reason" maxlength="300" required /></label>
		<button>Allow</button>
	</form>
{/snippet}

<div bind:this={lists}>
	{@render issues('Different from ' + from, r.differences ?? [])}
	{@render issues('Rule problems', r.problems)}

	{#if r.toSettle.length}
		<section class="card open-card">
			<h2>{request ? 'Still open' : 'To settle'}</h2>
			<ul>{#each r.toSettle as t}<li>{t}</li>{/each}</ul>
			{#if request}<p class="mut small">{request.openNote}</p>{/if}
		</section>
	{/if}
	{#if r.warnings.length || r.allowed.length}
		<section class="card">
			<h2 data-list="notes" tabindex="-1">Notes on the rules</h2>
			<ul>
				{#each r.warnings as i}<li>{i.message}</li>{/each}
				{#each r.allowed as i (i.code + i.message)}
					<li>
						{i.message} <b>Allowed:</b> {i.allowed}
						{#if canAllow}
							<form method="POST" action="?/disallow" class="inline" {@attach undoes}>
								<input type="hidden" name="code" value={i.code} /><input type="hidden" name="message" value={i.message} /><input type="hidden" name="reason" value={i.allowed} />
								<button class="link">Undo</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	section { display: grid; gap: 12px; margin-top: 16px; }
	h2 { margin: 0; }
	ul { margin: 0; padding-left: 20px; display: grid; gap: 8px; }
	.bad-card { border-color: var(--bad); }
	.bad-card h2 { color: var(--bad); }
	.open-card { border-color: var(--warn); }
	.open-card h2 { color: var(--warn); }
	.row { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin-top: 8px; }
	.row label { flex: 0 1 340px; }
	.inline { display: inline; }
	summary { cursor: pointer; color: var(--mut); width: fit-content; }
	.link, .link:hover { display: inline; height: auto; border: 0; padding: 0; background: none; color: var(--mut); text-decoration: underline; }
</style>
