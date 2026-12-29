<script lang="ts">
	import EntryForm from '#lib/library/EntryForm.svelte';
	let { data, form } = $props();
	const verb = $derived(data.dm ? 'Add' : 'Suggest');
</script>

<svelte:head><title>{verb} an entry · Party ledger</title></svelte:head>

<a href="/library" class="back">← Library</a>
{#if data.type}
	<h1>{verb}: {data.label}</h1>
	{#if !data.dm}<p class="mut">The DM checks it before anyone else sees it.</p>{/if}
	<EntryForm type={data.type} values={form?.values ?? {}} problems={form?.problems} species={data.species} originFeats={data.originFeats} subclasses={data.subclasses} classOptions={data.classOptions} sources={data.sources} dm={data.dm} submit={data.dm ? 'Add to the library' : 'Send to the DM'} cancel="/library/new" />
{:else}
	<h1>{verb} an entry</h1>
	<p>What is it?</p>
	<ul>{#each data.types as t (t.id)}<li><a class="card" href="/library/new?type={t.id}">{t.name}</a></li>{/each}</ul>
{/if}

<style>
	h1 { margin-bottom: 16px; }
	p { margin-bottom: 16px; }
	ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); }
	li a { display: block; padding: 16px; text-decoration: none; font-weight: 500; transition: border-color var(--ease); }
	li a:hover { border-color: var(--mut); }
</style>
