<script lang="ts">
	// What is different between two builds: the choices, then the numbers that follow from them.
	import type { buildChanges } from '#lib/builder/changes.ts';

	let { changes, before = 'Before' }: { changes: ReturnType<typeof buildChanges>; before?: string } = $props();
</script>

{#each [['Choice', changes.choices], ['Number', changes.numbers]] as const as [title, list] (title)}
	{#if list.length}
		<table>
			<thead><tr><th>{title}</th><th>{before}</th><th>After</th></tr></thead>
			<tbody>{#each list as c (c.label)}<tr><th scope="row">{c.label}</th><td>{c.before || '–'}</td><td>{c.after || '–'}</td></tr>{/each}</tbody>
		</table>
	{/if}
{/each}

<style>
	table { border-collapse: collapse; width: 100%; }
	th, td { text-align: left; vertical-align: top; padding: 8px 16px 8px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
	thead th { color: var(--mut); font-size: var(--small); font-weight: 500; }
	tbody th { width: 34%; font-weight: 400; }
	tbody td { width: 33%; }
	tbody tr:last-child > * { border-bottom: 0; }
</style>
