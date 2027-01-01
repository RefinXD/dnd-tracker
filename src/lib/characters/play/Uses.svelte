<script lang="ts">
	// How many uses are left: a box for each, or a number with minus and plus for points and long rows. People who may only
	// look get the same without buttons.
	import type { LivePlay } from './live.svelte.ts';

	let { live, what, name, max, pool = false }: { live: LivePlay; what: string; name: string; max: number; pool?: boolean } = $props();

	const MOST_BOXES = 6;
	const spent = $derived(live.spent(what));
	const left = $derived(max - spent);
	const spend = (to: number) => live.take({ kind: 'spend', what, from: spent, to });

	function type(e: Event & { currentTarget: HTMLInputElement }) {
		const field = e.currentTarget;
		const n = field.valueAsNumber;
		if (Number.isInteger(n) && n >= 0 && n <= max && n !== left) void spend(max - n);
		field.value = String(max - live.spent(what));
	}
</script>

{#if pool || max > MOST_BOXES}
	<span class="counter" role="group" aria-label="{name}: {left} of {max} left">
		{#if live.canEdit}
			<button type="button" aria-label="Use 1 of {name}" disabled={!left} onclick={() => spend(spent + 1)}>−</button>
			<input type="number" min="0" {max} value={left} aria-label="{name} left" onchange={type} />
			<span class="mut small">of {max}</span>
			<button type="button" aria-label="Get 1 of {name} back" disabled={!spent} onclick={() => spend(spent - 1)}>+</button>
		{:else}
			<span><b>{left}</b> <span class="mut small">of {max}</span></span>
		{/if}
	</span>
{:else}
	<span class="boxes" role="group" aria-label="{name}: {left} of {max} left">
		{#each { length: max }, i (i)}
			{const used = $derived(i < spent)}
			{#if live.canEdit}
				<button type="button" class="one" aria-label="{name} {i + 1}, {used ? 'spent' : 'not spent'}" onclick={() => spend(spent + (used ? -1 : 1))}><span class={['square', { used }]} aria-hidden="true">{used ? '✕' : ''}</span></button>
			{:else}
				<span class="one"><span class={['square', { used }]} aria-hidden="true">{used ? '✕' : ''}</span></span>
			{/if}
		{/each}
	</span>
{/if}

<style>
	.boxes, .counter { display: inline-flex; flex: none; align-items: center; }
	.counter { gap: 8px; }
	.counter button { justify-content: center; width: 44px; height: 44px; padding: 0; }
	.counter input { width: 56px; height: 44px; padding: 0 4px; text-align: center; appearance: textfield; }
	.counter input::-webkit-inner-spin-button { display: none; }
	button:disabled { color: var(--mut); cursor: default; }
	.one { display: grid; place-content: center; width: 36px; height: 44px; padding: 0; border: 0; background: none; }
	.square { display: grid; place-content: center; width: 20px; height: 20px; border: 1.5px solid var(--acc); border-radius: 4px; font-size: 12px; line-height: 1; }
	.square.used { color: var(--bg); background: var(--mut); border-color: var(--mut); }
	@media (pointer: coarse), (max-width: 700px) { .one { width: 44px; } }
</style>
