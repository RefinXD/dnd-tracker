<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
</script>

<svelte:head><title>{data.name} · Party ledger</title></svelte:head>

<a href="/library" class="back">← Library</a>
<h1>{data.name}</h1>
<p class="mut">{data.line} · {data.source}</p>

{#if form && 'problem' in form}<p class="bad" role="alert">{form.problem}</p>{/if}
{#if form && 'done' in form}<p class="card" role="status">{form.done}</p>{/if}

{#if data.status === 'suggested'}
	<section class="card review">
		{#if data.dm}
			<h2>Suggested by {data.by ?? 'a removed player'}</h2>
			<form method="POST" action="?/approve" {@attach enhance()}><button class="primary">Approve</button></form>
			<form method="POST" action="?/decline" class="decline" {@attach enhance()}>
				<label>Or decline it, with a note for the player<input name="note" maxlength="500" /></label>
				<button>Decline</button>
			</form>
		{:else}
			<p>Waiting for the DM. Only you and the DM can see it.</p>
		{/if}
	</section>
{:else if data.status === 'declined'}
	<section class="card review">
		<h2>Declined</h2>
		<p>{data.dmNote}</p>
		{#if !data.dm}<p class="mut">Edit it to send it to the DM again.</p>{/if}
	</section>
{/if}

{#if data.summary}<p class="sum">{data.summary}</p>{/if}

{#if data.facts.length}
	<dl class="card">
		{#each data.facts as [label, value] (label)}<dt>{label}</dt><dd>{value}</dd>{/each}
	</dl>
{/if}

{#if data.description}<div class="text">{data.description}</div>{/if}
{#if data.srd}
	<p class="mut small credit">
		From the System Reference Document 5.2.1 by Wizards of the Coast LLC, under the
		<a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noreferrer">Creative Commons Attribution 4.0 licence ↗</a>.
	</p>
{/if}
{#if data.wikidotUrl}<p><a href={data.wikidotUrl} target="_blank" rel="noreferrer">Full rules on wikidot ↗</a></p>{/if}
{#if data.dm && !data.srd}<p class="mut">{data.inDdbHomebrew ? 'Made as homebrew in D&D Beyond.' : 'Not yet made as homebrew in D&D Beyond.'}</p>{/if}

{#if data.canEdit}
	<div class="acts">
		<a class="button" href="/library/{data.id}/edit">Edit</a>
		{#if data.canDelete}
			<form method="POST" action="?/remove" {@attach enhance(({ cancel }) => { if (!confirm(`${data.dm ? 'Delete' : 'Withdraw'} ${data.name}? This can't be undone.`)) cancel(); })}>
				<button>{data.dm ? 'Delete' : 'Withdraw'}</button>
			</form>
		{/if}
	</div>
{/if}

<style>
	h1 { margin-bottom: 4px; }
	.review { display: grid; gap: 12px; margin: 16px 0; }
	[role] { margin: 16px 0; }
	.decline { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
	.decline label { flex: 1 1 260px; }
	.sum { margin: 24px 0; font-size: 20px; line-height: 1.4; }
	dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 24px; margin: 24px 0; }
	dt { color: var(--mut); }
	dd { margin: 0; overflow-wrap: anywhere; }
	.text { white-space: pre-wrap; max-width: 70ch; }
	.credit { max-width: 70ch; }
	.text ~ p { margin-top: 24px; }
	.acts { display: flex; gap: 12px; margin-top: 24px; }
	@media (max-width: 600px) { dl { grid-template-columns: 1fr; gap: 0; } dd { margin-bottom: 12px; } dd:last-child { margin-bottom: 0; } }
</style>
