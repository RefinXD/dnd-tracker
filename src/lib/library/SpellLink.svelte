<script lang="ts">
	// A spell's name. A click opens the side window (SpellPanel, which the page has to include). It stays a real link, so
	// opening it in a new tab still works, and so does a page without JavaScript.
	import { tick } from 'svelte';
	import { pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';

	let { id, name }: { id: string; name: string } = $props();
	const open = $derived(page.state.spell?.id === id);

	async function show(e: MouseEvent & { currentTarget: HTMLAnchorElement }) {
		if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		const link = e.currentTarget;
		// The window takes one step in the history, however many spells are looked at, so Back closes it.
		(page.state.spell ? replaceState : pushState)('', { spell: { id, name } });
		await tick();
		link.scrollIntoView({ block: 'nearest' }); // the list gets narrower, which moves it
	}
</script>

<a href="/library/{id}" class={{ open }} onclick={show}>{name}</a>

<style>
	a { text-decoration-style: dotted; scroll-margin: 16px; }
	a:hover, .open { text-decoration-style: solid; }
	.open { color: var(--acc); }
	@media (max-width: 999px) { a { scroll-margin-bottom: calc(55dvh + 16px); } }
</style>
