<script lang="ts">
	import { isItem } from '#lib/library/fields.ts';
	import EntryForm from '#lib/library/EntryForm.svelte';
	let { data, form } = $props();
</script>

<svelte:head><title>Edit {data.name} · Party ledger</title></svelte:head>

<a href="/library/{data.id}" class="back">← {data.name}</a>
<h1>Edit {data.name}</h1>
{#if data.srd}<p class="mut">The rules of SRD entries come from the seed and can't be changed here. You can add your own summary and link{isItem(data.type) ? ', and change what it does on a turn' : ''}.</p>{/if}
<EntryForm type={data.type} values={form?.values ?? data.values} problems={form?.problems} species={data.species} originFeats={data.originFeats} subclasses={data.subclasses} classOptions={data.classOptions} sources={data.sources} dm={data.dm} locked={data.srd} changed={data.changed} submit={data.dm ? 'Save' : 'Send to the DM'} cancel="/library/{data.id}" />

<style>
	h1, p { margin-bottom: 16px; }
</style>
