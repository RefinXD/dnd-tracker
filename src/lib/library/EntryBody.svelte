<script lang="ts">
	// What an entry says: on its own page, and in the side window.
	interface Shown {
		summary: string | null;
		facts: [string, string][];
		description: string | null;
		srd: boolean;
		wikidotUrl: string | null;
	}
	let { entry, narrow = false }: { entry: Shown; narrow?: boolean } = $props();
</script>

<div class={['entry', { narrow }]}>
	{#if entry.summary}<p class="sum">{entry.summary}</p>{/if}

	{#if entry.facts.length}
		<dl class="card">
			{#each entry.facts as [label, value] (label)}<dt>{label}</dt><dd>{value}</dd>{/each}
		</dl>
	{/if}

	{#if entry.description}<div class="text">{entry.description}</div>{/if}
	{#if entry.srd}
		<p class="mut small credit">
			From the System Reference Document 5.2.1 by Wizards of the Coast LLC, under the
			<a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noreferrer">Creative Commons Attribution 4.0 licence ↗</a>.
		</p>
	{/if}
	{#if entry.wikidotUrl}<p><a href={entry.wikidotUrl} target="_blank" rel="noreferrer">Full rules on wikidot ↗</a></p>{/if}
</div>

<style>
	.entry { display: grid; gap: 24px; margin: 24px 0; }
	.sum { font-size: 20px; line-height: 1.4; }
	dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 24px; margin: 0; }
	dt { color: var(--mut); }
	dd { margin: 0; overflow-wrap: anywhere; white-space: pre-line; }
	.text { white-space: pre-wrap; max-width: 70ch; }
	.credit { max-width: 70ch; }

	.narrow { gap: 16px; margin: 16px 0 0; }
	.narrow .sum { font-size: 17px; line-height: 1.5; }
	.narrow dl { padding: 12px 16px; gap: 4px 16px; font-size: var(--small); }

	@media (max-width: 600px) {
		.entry:not(.narrow) dl { grid-template-columns: 1fr; gap: 0; }
		.entry:not(.narrow) dd { margin-bottom: 12px; }
		.entry:not(.narrow) dd:last-child { margin-bottom: 0; }
	}
</style>
