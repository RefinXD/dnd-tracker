<script lang="ts">
	// The side window for a spell: beside the page, or from the bottom on a small screen. The page stays usable.
	// SpellLink opens it. Which spell it shows is in the history state, so Back closes it.
	import { preloadData } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageData } from '../../routes/library/[id]/$types';
	import EntryBody from './EntryBody.svelte';

	const spell = $derived(page.state.spell);
	const id = $derived(spell?.id);
	const entry = $derived(id ? load(id) : undefined);

	/** The same data as the entry's own page. */
	async function load(id: string): Promise<PageData> {
		const r = await preloadData(`/library/${id}`);
		if (r.type !== 'loaded' || r.status !== 200) throw new Error('not loaded');
		return r.data as PageData;
	}

	const close = () => history.back();

	/** Moves the keyboard into the window, and back to where it was when the window closes. */
	function focus(title: HTMLElement) {
		const before = document.activeElement;
		title.focus({ preventScroll: true });
		return () => {
			if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
		};
	}
</script>

<svelte:window onkeydown={(e) => { if (spell && e.key === 'Escape' && !e.defaultPrevented) close(); }} />

{#if spell}
	<aside class="spell-panel" aria-label="Spell">
		<div class="top">
			<h2 class="name" tabindex="-1" {@attach focus}>{spell.name}</h2>
			<button type="button" class="compact" onclick={close}>Close</button>
		</div>
		{#key id}
			<div class="scroll">
				{#await entry}
					<p class="mut" role="status">Loading…</p>
				{:then e}
					{#if e}
						<EntryBody entry={e} narrow />
						<p class="mut small more"><a href="/library/{e.id}">Open in the library</a></p>
					{/if}
				{:catch}
					<p class="bad" role="alert">The description didn't load. Check your connection and click the spell again, or <a href="/library/{spell.id}" target="_blank">open it in the library</a>.</p>
				{/await}
			</div>
		{/key}
	</aside>
{/if}

<style>
	aside {
		position: fixed; z-index: 1; inset: 0 0 0 auto; width: 400px; display: grid; grid-template-rows: auto minmax(0, 1fr);
		background: var(--bg); border-left: 1px solid var(--rule); animation: in 200ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.top { display: flex; gap: 12px; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid var(--line); }
	.top h2:focus { outline: none; }
	.scroll { overflow-y: auto; overscroll-behavior: contain; padding: 0 20px 24px; }
	.scroll > p { margin-top: 16px; }
	@keyframes in { from { transform: translateX(24px); } }

	/* Room beside the page, so the window never covers the list. */
	:global(body:has(.spell-panel)) { padding-right: 400px; }

	@media (max-width: 999px) {
		aside { inset: auto 0 0; width: auto; height: 55dvh; border-left: 0; border-top: 1px solid var(--rule); border-radius: 12px 12px 0 0; box-shadow: 0 -8px 24px rgb(0 0 0 / 0.18); animation-name: up; }
		.top { padding: 12px 16px; }
		.scroll { padding: 0 16px 24px; }
		:global(body:has(.spell-panel)) { padding: 0 0 55dvh; }
		@keyframes up { from { transform: translateY(24px); } }
	}
	@media print { aside { display: none; } }
</style>
