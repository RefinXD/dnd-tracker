<script lang="ts">
	// Spell slots, uses that no action on the sheet belongs to, and what the player counts themselves.
	import SpellLink from '#lib/library/SpellLink.svelte';
	import { MAX_OWN_COUNT, MAX_OWN_NAME, ownKey, type Counter } from '#lib/rules/play.ts';
	import type { Resource } from '#lib/rules/resources.ts';
	import type { Slots } from '#lib/rules/calc.ts';
	import Uses from './Uses.svelte';
	import type { LivePlay } from './live.svelte.ts';

	let { live, slots, rest }: { live: LivePlay; slots: Slots; rest: Resource[] } = $props();

	const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'} level`;
	const own = $derived(live.play.own);
	const BACK: Record<Counter['back'], string> = { short: 'comes back on a short or long rest', long: 'comes back on a long rest', never: "doesn't come back by itself" };

	let name = $state('');
	let max = $state(1);
	let back = $state<Counter['back']>('long');
	let busy = $state(false);

	async function track(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		busy = true;
		if (await live.take({ kind: 'track', name, max, back })) name = '';
		busy = false;
	}
	function untrack(c: Counter) {
		if (confirm(`Stop tracking ${c.name}?`)) void live.take({ kind: 'untrack', id: c.id });
	}
</script>

{#if slots.slots.length || slots.pact}
	<section aria-labelledby="slots">
		<h2 id="slots">Spell slots</h2>
		<ul class="slots">
			{#each slots.slots as max, i (i)}
				<li><span>{ordinal(i + 1)}</span><Uses {live} what="slot:{i + 1}" name="{ordinal(i + 1)} slot" {max} /></li>
			{/each}
			{#if slots.pact}
				<li><span>Pact, {ordinal(slots.pact.level)}</span><Uses {live} what="pact" name="Pact slot" max={slots.pact.count} /></li>
			{/if}
		</ul>
	</section>
{/if}

{#if rest.length || own.length || live.canEdit}
	<section aria-labelledby="uses">
		<h2 id="uses">Other uses</h2>
		{#if rest.length || own.length}<ul>
			{#each rest as r (r.id)}
				<li>
					<span class="name">
						{#if r.spellId && !r.entryId}<SpellLink id={r.spellId} name={r.name} />{:else if r.entryId}<a href="/library/{r.entryId}">{r.name}</a>{:else}{r.name}{/if}
						{#if r.spellId}<span class="mut small">without a slot{r.from ? `, ${r.from}` : ''}</span>{/if}
					</span>
					<Uses {live} what={r.id} name={r.name} max={r.max} pool={r.pool} />
				</li>
			{/each}
			{#each own as c (c.id)}
				<li>
					<span class="name">{c.name}<span class="mut small">{BACK[c.back]}</span></span>
					<Uses {live} what={ownKey(c.id)} name={c.name} max={c.max} />
					{#if live.canEdit}<button type="button" class="remove" aria-label="Stop tracking {c.name}" onclick={() => untrack(c)}>Remove</button>{/if}
				</li>
			{/each}
		</ul>{/if}
		{#if live.canEdit}
			<details>
				<summary>Something else to track</summary>
				<form onsubmit={track}>
					<label class="wide">Name<input bind:value={name} maxlength={MAX_OWN_NAME} placeholder="Charges of a staff, a blessing…" required /></label>
					<label>How many<input type="number" bind:value={max} min="1" max={MAX_OWN_COUNT} required /></label>
					<label>Comes back on<select bind:value={back}><option value="short">A short or long rest</option><option value="long">A long rest</option><option value="never">Nothing, I'll do it</option></select></label>
					<button disabled={busy}>Add</button>
				</form>
			</details>
		{/if}
	</section>
{/if}

<style>
	section { margin-top: 24px; }
	h2 { margin: 0 0 8px; }
	ul { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
	li { display: flex; flex-wrap: wrap; gap: 0 20px; align-items: center; min-height: 52px; padding: 4px 0; border-bottom: 1px solid var(--line); }
	.slots { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 0 48px; }
	li > span:first-child { flex: 0 1 280px; overflow-wrap: anywhere; }
	.slots li > span:first-child { flex-basis: 112px; }
	.name { display: grid; line-height: 1.3; }
	.name > :global(a) { justify-self: start; display: inline-flex; align-items: end; min-height: 28px; }
	.remove { margin-left: auto; }
	button, input, select { height: 44px; }
	summary { display: inline-flex; align-items: center; min-height: 44px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	form { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; padding: 4px 0 8px; }
	.wide { flex: 1 1 240px; max-width: 340px; }
	label:not(.wide) input { width: 104px; }
	@media (max-width: 700px) { li { justify-content: space-between; } li > span:first-child { flex: 1 1 150px; } .slots li > span:first-child { flex-basis: 90px; } }
</style>
