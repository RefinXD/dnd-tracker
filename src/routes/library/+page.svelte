<script lang="ts">
	import SpellLink from '#lib/library/SpellLink.svelte';
	import SpellPanel from '#lib/library/SpellPanel.svelte';
	let { data } = $props();
	const send = (e: Event & { currentTarget: HTMLSelectElement }) => e.currentTarget.form?.requestSubmit();
</script>

<svelte:head><title>Library · Party ledger</title></svelte:head>

{#snippet filter(name: 'type' | 'class' | 'level' | 'source' | 'trait' | 'damage', label: string, options: { id: string; name: string }[])}
	<label>{label}
		<select {name} value={data.filters[name]} onchange={send}>
			<option value="">Any</option>
			{#each options as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
		</select>
	</label>
{/snippet}

<div class="head">
	<h1>Library</h1>
	<a class="button primary" href="/library/new">{data.dm ? 'Add an entry' : 'Suggest an entry'}</a>
</div>

{#if data.suggestions.length}
	<section class="card waiting">
		<h2>{data.dm ? 'Suggestions waiting for you' : 'Your suggestions'}</h2>
		<ul>
			{#each data.suggestions as s (s.id)}
				<li>
					<a href="/library/{s.id}"><strong>{s.name}</strong></a>
					<span class="mut">{s.line}</span>
					<span class="tag">{data.dm ? `from ${s.by ?? 'a removed player'}` : s.declined ? 'Declined' : 'Waiting for the DM'}</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<form class="filters" action="/library">
	<label class="q">Search<input type="search" name="q" value={data.filters.q} maxlength="100" placeholder="Name or summary" /></label>
	{@render filter('type', 'Type', data.types)}
	{@render filter('class', 'Class', data.classes)}
	{@render filter('level', 'Level', data.levels)}
	{@render filter('source', 'Source', data.sources)}
	{@render filter('trait', 'Spell good for', data.traits)}
	{@render filter('damage', 'Damage type', data.damages)}
	<button>Search</button>
	{#if data.filtered}<a href="/library">Clear</a>{/if}
</form>

<p class="mut" role="status">{data.total} {data.total === 1 ? 'entry' : 'entries'}</p>

{#if data.entries.length}
	<ul class="list">
		{#each data.entries as e (e.id)}
			<li>
				{#if e.type === 'spell'}<strong><SpellLink id={e.id} name={e.name} /></strong>{:else}<a href="/library/{e.id}"><strong>{e.name}</strong></a>{/if}
				<span class="mut small">{e.source}</span>
				<span class="mut line">{e.line}</span>
				{#if e.summary}<span class="line">{e.summary}</span>{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p class="card">{data.filtered ? 'Nothing matches. Try fewer filters or a shorter search.' : 'The library is empty. Run npm run seed to load the SRD.'}</p>
{/if}

<SpellPanel />

{#if data.pages > 1}
	<nav aria-label="Pages">
		{#if data.previous}<a href={data.previous}>← Previous</a>{/if}
		<span class="mut">Page {data.page} of {data.pages}</span>
		{#if data.next}<a href={data.next}>Next →</a>{/if}
	</nav>
{/if}

<style>
	.head { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; margin-bottom: 24px; }
	.waiting { display: grid; gap: 8px; margin-bottom: 24px; }
	ul { list-style: none; margin: 0; padding: 0; }
	.waiting li { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; padding: 4px 0; }
	.filters { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
	.filters label { flex: 1 1 128px; font-size: var(--small); font-weight: 400; color: var(--mut); }
	.filters input, .filters select { font-size: 17px; }
	.filters label:not(.q) { max-width: 200px; }
	.filters .q { flex: 3 1 240px; }
	.filters a { line-height: 40px; }
	[role='status'] { margin: 24px 0 8px; }
	.list li { display: grid; grid-template-columns: 1fr auto; gap: 0 16px; align-items: baseline; padding: 12px 0; border-top: 1px solid var(--line); }
	.list a, .waiting a { text-decoration: none; }
	.list a:hover, .waiting a:hover { text-decoration: underline; }
	.line { grid-column: 1 / -1; }
	nav { display: flex; gap: 20px; justify-content: center; margin-top: 24px; }
</style>
