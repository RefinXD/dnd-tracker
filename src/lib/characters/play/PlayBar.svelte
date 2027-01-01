<script lang="ts">
	// What a character has to deal with right now: conditions, concentration, and the two rests.
	import { tick } from 'svelte';
	import SpellLink from '#lib/library/SpellLink.svelte';
	import { CONDITIONS } from '#lib/rules/conditions.ts';
	import { MAX_EXHAUSTION } from '#lib/rules/play.ts';
	import type { Step } from '#lib/rules/play.ts';
	import type { LivePlay } from './live.svelte.ts';

	let { live }: { live: LivePlay } = $props();

	const p = $derived(live.play);
	const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
	const spell = $derived(live.limits.concentration.find((s) => s.id === p.concentration));
	const addable = $derived(Object.entries(CONDITIONS).filter(([id]) => (id === 'exhaustion' ? !p.exhaustion : !p.conditions.includes(id))));
	const nothing = $derived(!p.conditions.length && !p.exhaustion && !p.concentration);

	let bar = $state<HTMLElement>();
	/** Takes a step. Some buttons go away with it, and then the keyboard goes on from here instead of the top of the page. */
	async function take(s: Step) {
		void live.take(s);
		await tick();
		if (document.activeElement === document.body) bar?.focus({ preventScroll: true });
	}

	let condition = $state('');
	let next = $state('');

	function add(e: SubmitEvent) {
		e.preventDefault();
		if (!condition) return;
		void take(condition === 'exhaustion' ? { kind: 'exhaustion', from: 0, to: 1 } : { kind: 'condition', name: condition, on: true });
		condition = '';
	}
	function concentrate(e: SubmitEvent) {
		e.preventDefault();
		if (next) void take({ kind: 'concentrate', spellId: next });
		next = '';
	}
	function rest(long: boolean) {
		if (long && !confirm('Take a long rest? It gives back all spell slots and uses, and ends concentration.')) return;
		void take({ kind: 'rest', long });
	}
</script>

{#if live.canEdit || !nothing}
	<section class="card" aria-labelledby="play-title" bind:this={bar} tabindex="-1">
		<h2 id="play-title">Right now</h2>

		<div class="line">
			<h3 id="conditions">Conditions</h3>
			<div class="what">
				{#if nothing || (!p.conditions.length && !p.exhaustion)}<span class="none mut">None</span>{/if}
				<ul aria-labelledby="conditions">
					{#each p.conditions as id (id)}
						<li>
							<details><summary>{CONDITIONS[id].name}</summary><p>{CONDITIONS[id].text}</p></details>
							{#if live.canEdit}<button type="button" class="icon" aria-label="Remove {CONDITIONS[id].name}" onclick={() => take({ kind: 'condition', name: id, on: false })}>×</button>{/if}
						</li>
					{/each}
					{#if p.exhaustion}
						<li>
							<details><summary>Exhaustion {p.exhaustion}</summary><p>{CONDITIONS.exhaustion.text}</p></details>
							{#if live.canEdit}
								<button type="button" class="icon" aria-label="One level of exhaustion less" onclick={() => take({ kind: 'exhaustion', from: p.exhaustion, to: p.exhaustion - 1 })}>−</button>
								<button type="button" class="icon" aria-label="One level of exhaustion more" disabled={p.exhaustion >= MAX_EXHAUSTION} onclick={() => take({ kind: 'exhaustion', from: p.exhaustion, to: p.exhaustion + 1 })}>+</button>
							{/if}
						</li>
					{/if}
				</ul>
				{#if live.canEdit}
					<form onsubmit={add}>
						<select bind:value={condition} aria-label="Condition to add">
							<option value="">Add a condition</option>
							{#each addable as [id, c] (id)}<option value={id}>{c.name}</option>{/each}
						</select>
						<button disabled={!condition}>Add</button>
					</form>
				{/if}
			</div>
		</div>

		{#if live.limits.concentration.length}
			<div class="line">
				<h3>Concentration</h3>
				<div class="what">
					{#if spell}
						<span class="spell"><SpellLink id={spell.id} name={spell.name} /></span>
						{#if live.canEdit}<button type="button" onclick={() => take({ kind: 'concentrate', spellId: null })}>End</button>{/if}
						<p class="mut small">When you take damage: Constitution save {sign(live.save.bonus)}{live.save.advantage ? ' with advantage' : ''}, DC 10 or half the damage, 30 at most.</p>
					{:else if live.canEdit}
						<form onsubmit={concentrate}>
							<select bind:value={next} aria-label="Spell to concentrate on">
								<option value="">Not concentrating</option>
								{#each live.limits.concentration as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
							</select>
							<button disabled={!next}>Start</button>
						</form>
					{:else}
						<span class="none mut">None</span>
					{/if}
				</div>
			</div>
		{/if}

		{#if live.canEdit}
			<div class="rests">
				<button type="button" onclick={() => rest(false)}>Short rest</button>
				<button type="button" onclick={() => rest(true)}>Long rest</button>
				{#if p.undo}<button type="button" onclick={() => take({ kind: 'undo' })}>Undo the rest</button>{/if}
			</div>
		{/if}
	</section>
{/if}
<!-- Always there, or a screen reader misses the first message. In view wherever the tap was. -->
<div class="messages" role="status">
	{#if live.problem}<p class="bad">{live.problem} {#if live.ended}<a href="/login">Sign in again</a>{/if}</p>{:else if live.message}<p>{live.message}</p>{/if}
</div>

<style>
	section { display: grid; gap: 4px; margin-top: 16px; }
	h2 { margin: 0; }
	h3 { margin: 0; flex: 0 0 104px; line-height: 44px; }
	.line { display: flex; flex-wrap: wrap; gap: 0 16px; }
	.what { flex: 1 1 260px; display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; }
	.none { line-height: 44px; }
	ul { display: contents; list-style: none; }
	li { display: flex; align-items: start; }
	li:has(details[open]) { flex-basis: 100%; }
	li details[open] { flex: 1; }
	summary { display: inline-flex; align-items: center; min-height: 44px; font-weight: 500; cursor: pointer; text-decoration: underline dotted; text-underline-offset: 3px; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	details p { padding-bottom: 8px; }
	.icon { justify-content: center; width: 44px; height: 44px; padding: 0; border: 0; background: none; font-size: 20px; }
	form { display: flex; gap: 8px; }
	select { width: auto; max-width: 220px; }
	select, button { height: 44px; }
	button:disabled { color: var(--mut); cursor: default; }
	.spell > :global(a) { display: inline-flex; align-items: center; min-height: 44px; font-weight: 500; }
	.what p.small { flex-basis: 100%; }
	.rests { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
	.messages { position: fixed; inset: auto 16px 16px; z-index: 2; display: grid; justify-items: center; pointer-events: none; }
	.messages p { pointer-events: auto; padding: 8px 16px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 2px 12px rgb(0 0 0 / 0.15); }
	@media (max-width: 600px) { .what { flex-basis: 100%; } h3 { flex-basis: 100%; line-height: 1.4; margin-top: 8px; } }
</style>
