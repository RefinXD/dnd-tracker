<script lang="ts">
	let { data } = $props();
	const send = (e: Event & { currentTarget: HTMLSelectElement }) => e.currentTarget.form?.requestSubmit();
</script>

<svelte:head><title>Library · Party ledger</title></svelte:head>

{#snippet filter(name: 'type' | 'class' | 'level' | 'source', label: string, options: { id: string; name: string }[])}
	<label>{label}
		<select {name} value={data.filters[name]} onchange={send}>
			<option value="">Any</option>
			{#each options as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
		</select>
	</label>
{/snippet}

<div class="head">
	<h1>Library</h1>
	<a class="button" href="/library/new">{data.dm ? 'Add an entry' : 'Suggest an entry'}</a>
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
	<button>Search</button>
	{#if data.filtered}<a href="/library">Clear</a>{/if}
</form>

<p class="mut" role="status">{data.total} {data.total === 1 ? 'entry' : 'entries'}</p>

{#if data.entries.length}
	<ul class="list">
		{#each data.entries as e (e.id)}
			<li>
				<a href="/library/{e.id}"><strong>{e.name}</strong></a>
				<span class="mut src">{e.source}</span>
				<span class="mut line">{e.line}</span>
				{#if e.summary}<span class="line">{e.summary}</span>{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p class="card">{data.filtered ? 'Nothing matches. Try fewer filters or a shorter search.' : 'The library is empty. Run npm run seed to load the SRD.'}</p>
{/if}

{#if data.pages > 1}
	<nav aria-label="Pages">
		{#if data.previous}<a href={data.previous}>← Previous</a>{/if}
		<span class="mut">Page {data.page} of {data.pages}</span>
		{#if data.next}<a href={data.next}>Next →</a>{/if}
	</nav>
{/if}

<style>
	h1 { font-size: clamp(30px, 5vw, 44px); }
	h2 { font-size: 20px; margin-bottom: 8px; }
	.head { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; margin-bottom: 20px; }
	.button, button { font: inherit; font-weight: 700; padding: 8px 16px; border-radius: 10px; border: 1px solid var(--acc); text-decoration: none; cursor: pointer; }
	.button { background: var(--acc); color: var(--bg); }
	button { background: transparent; color: var(--ink); }
	.waiting { margin-bottom: 20px; }
	ul { list-style: none; margin: 0; padding: 0; }
	.waiting li { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; padding: 6px 0; }
	.filters { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
	.filters label { display: grid; gap: 2px; font-size: 15px; flex: 1 1 130px; }
	.filters .q { flex: 3 1 240px; }
	input, select { font: inherit; width: 100%; padding: 8px 10px; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 10px; }
	.filters a { padding: 8px 0; }
	.list li { display: grid; grid-template-columns: 1fr auto; gap: 0 14px; padding: 9px 0; border-top: 1px solid var(--line); }
	.line { grid-column: 1 / -1; }
	.src { font-size: 15px; }
	nav { display: flex; gap: 18px; justify-content: center; margin-top: 20px; }
</style>
