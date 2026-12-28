<script lang="ts">
	import EntryForm from '#lib/library/EntryForm.svelte';
	let { data, form } = $props();
</script>

<svelte:head><title>Edit {data.name} · Party ledger</title></svelte:head>

<a href="/library/{data.id}" class="back">← {data.name}</a>
<h1>Edit {data.name}</h1>
{#if data.srd}<p class="mut">The rules of SRD entries come from the seed and can't be changed here. You can add your own summary and link.</p>{/if}
<EntryForm type={data.type} values={form?.values ?? data.values} problems={form?.problems} species={data.species} originFeats={data.originFeats} subclasses={data.subclasses} sources={data.sources} dm={data.dm} locked={data.srd} submit={data.dm ? 'Save' : 'Send to the DM'} cancel="/library/{data.id}" />

<style>
	.back { display: inline-block; margin-bottom: 14px; color: var(--mut); text-decoration: none; }
	h1 { font-size: clamp(28px, 5vw, 40px); margin-bottom: 14px; }
</style>
