<script lang="ts">
	// Stays at the bottom of the screen: the numbers that change, old and new, and whether the work is saved.
	import type { SaveState } from '#lib/builder/autosave.ts';
	import type { Change } from '#lib/builder/changes.ts';

	/** `text` takes the place of the numbers. `go` is the link to the end of the page. */
	let { numbers, save, text, go }: { numbers: Change[]; save: SaveState | null; text?: string; go: string } = $props();

	const MOST = 5;
	const time = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
</script>

<div class="bar">
	{#if text}<p>{text}</p>{:else}<dl aria-label="Numbers that change">
		{#each numbers.slice(0, MOST) as n (n.label)}<div><dt>{n.label}</dt><dd><span class="mut">{n.before || '–'} →</span> <b>{n.after || '–'}</b></dd></div>{/each}
		{#if !numbers.length}<div class="mut">No numbers change yet.</div>{/if}
	</dl>{/if}
	{#if numbers.length > MOST}<a class="more" href="#finish">and {numbers.length - MOST} more</a>{/if}
	<div class="save">
		<span role="status">
			{#if save?.kind === 'saving'}Saving…{:else if save?.kind === 'saved'}Saved {time(save.at)}{:else if save}<span class="bad">{save.message}</span>{/if}
		</span>
		{#if save?.kind === 'stopped'}<button type="button" onclick={() => location.reload()}>Reload</button>{/if}
		<a href="#finish">{go}</a>
	</div>
</div>

<style>
	.bar { position: sticky; bottom: 0; z-index: 1; display: flex; flex-wrap: wrap; gap: 4px 20px; align-items: center; margin: 0 -16px; padding: 8px 16px; background: var(--bg); border-top: 1px solid var(--rule); font-size: var(--small); }
	dl { display: flex; flex-wrap: wrap; gap: 0 20px; margin: 0; }
	dl div { display: flex; gap: 8px; align-items: baseline; }
	dt { color: var(--mut); }
	dd { margin: 0; }
	dd b { font-size: 17px; }
	.save { flex: 1; display: flex; flex-wrap: wrap; gap: 0 16px; align-items: center; justify-content: flex-end; }
	a { display: inline-flex; align-items: center; min-height: 44px; }
	@media (max-width: 600px) { dl div:nth-child(n + 4), .more { display: none; } .save { justify-content: space-between; flex-basis: 100%; } }
</style>
