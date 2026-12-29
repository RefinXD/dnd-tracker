<script lang="ts">
	// How filling in a draft works, above the form. Hiding it doesn't reload the page, which could disturb the form below.
	import { enhance } from '$app/forms';

	let { hidden, spells }: { hidden: boolean; spells: boolean } = $props();
	// svelte-ignore state_referenced_locally (the page loads again only after the server knows)
	let away = $state(hidden);
</script>

<form method="POST" action="?/tips" {@attach enhance(() => async ({ result }) => { if (result.type === 'success') away = !away; })}>
	<input type="hidden" name="hide" value={away ? '' : '1'} />
	{#if away}
		<button class="link small">Show the tips</button>
	{:else}
		<section class="card" aria-labelledby="tips">
			<h2 id="tips">How this works</h2>
			<ul>
				{#if spells}<li>Click a spell's name to read it. The box in front of it picks it.</li>{/if}
				<li><b>Save</b> keeps your answers, and you can come back later. The DM gets nothing until you choose <b>Send to the DM</b>.</li>
				<li>Not sure about something? Leave it open and ask in your note.</li>
				<li>The DM then accepts it, or returns it to you with a note.</li>
			</ul>
			<button class="compact">Got it</button>
		</section>
	{/if}
</form>

<style>
	form { margin-top: 16px; }
	section { display: grid; gap: 12px; }
	ul { margin: 0; padding-left: 20px; display: grid; gap: 8px; }
	button { justify-self: start; }
	.link, .link:hover { height: auto; border: 0; padding: 0; background: none; color: var(--mut); font-weight: 400; text-decoration: underline; }
</style>
