<script lang="ts">
	// One choice, with what is wrong with it. What it offers comes from src/lib/builder/choices.ts.
	import { tick } from 'svelte';
	import type { Field } from '#lib/builder/choices.ts';
	import type { Option } from '#lib/builder/options.ts';
	import SpellPicker from '../SpellPicker.svelte';
	import { emptyRoll, fieldId } from './work.svelte.ts';

	let { field: f, mark, set }: { field: Field; mark: boolean; set: (values: string[]) => void } = $props();
	const uid = $props.id();

	const spells = $derived('options' in f && f.options.some((o) => o.level !== undefined));
	const issues = $derived(f.issues.map((i) => ({ text: i.message, kind: i.allowed || i.severity === 'warning' ? 'mut' : i.missing ? 'open' : 'bad' })));
	const described = $derived([f.help && `${uid}-help`, issues.length && `${uid}-issues`].filter(Boolean).join(' ') || undefined);
	/** What is wrong with the picked one is said below the field. */
	const words = (o: Option) => (o.blocked && !('value' in f && o.id === f.value) ? `${o.name}: ${o.blocked}` : o.name);
	let refused = $state(''); // about a number that isn't possible

	/** Takes the answer. One that isn't possible changes nothing, so then the field shows the old one again. */
	async function answer(e: Event & { currentTarget: HTMLInputElement | HTMLSelectElement }) {
		const input = e.currentTarget;
		const given = input.value.trim();
		set([given].filter(Boolean));
		await tick();
		const now = 'value' in f ? String(f.value ?? '') : '';
		refused = f.kind === 'number' && (!given !== !now || Number(given) !== Number(now)) ? `${given || 'Empty'} isn't possible here. It has to be from ${f.min} to ${f.max}.` : '';
		input.value = now;
	}
	const times = (id: string) => (f.kind === 'checks' ? f.picked.filter((x) => x === id).length : 0);
	const toggle = (id: string) => f.kind === 'checks' && set(times(id) ? f.picked.filter((x) => x !== id) : [...f.picked, id]);
</script>

{#snippet badge()}{#if mark && f.fresh}<span class="new">New</span>{/if}{/snippet}
{#snippet ways(list: Option[], shut: boolean)}
	{#each list as o (o.id)}<option value={o.id} disabled={shut}>{words(o)}</option>{/each}
{/snippet}

<div class={['field', { wide: f.kind === 'checks' || spells }]} id={fieldId(f.name)} tabindex="-1">
	{#if f.kind === 'select' && spells}
		<SpellPicker fresh={mark && f.fresh} name="{uid}-pick" label={f.label} options={f.options} count={1} none={f.none} bind:picked={() => (f.value ? [f.value as string] : []), set} />
	{:else if f.kind === 'select'}
		{const fine = $derived(f.options.filter((o) => !o.blocked || o.id === f.value))}
		{const against = $derived(f.options.filter((o) => o.blocked && o.id !== f.value))}
		<label>
			<span>{f.label} {@render badge()}</span>
			<select value={f.value} onchange={answer} aria-describedby={described} aria-invalid={issues.some((i) => i.kind === 'bad')}>
				{#if f.none}<option value="">{f.none}</option>{/if}
				{@render ways(fine, false)}
				<!-- A background waits for the split of the old one's bonuses. Anything else the DM can still allow. -->
				{#if against.length}<optgroup label={f.name === 'background' ? 'Not yet' : 'Against the rules, unless the DM allows it'}>{@render ways(against, f.name === 'background')}</optgroup>{/if}
			</select>
		</label>
	{:else if f.kind === 'number'}
		<label>
			<span>{f.label} {@render badge()}</span>
			<input type="number" value={f.value} min={f.min} max={f.max} onchange={answer} aria-describedby={described} aria-invalid={issues.some((i) => i.kind === 'bad')} />
		</label>
	{:else if f.kind === 'text'}
		<label>
			<span>{f.label} {@render badge()}</span>
			<input value={f.value} maxlength={f.max} oninput={(e) => set([e.currentTarget.value].filter(Boolean))} aria-describedby={described} />
		</label>
	{:else if spells}
		<SpellPicker fresh={mark && f.fresh} name="{uid}-pick" label={f.label} options={f.options} count={f.count} atLeast={f.atLeast} bind:picked={() => (f.kind === 'checks' ? f.picked : []), set} />
	{:else}
		{const full = $derived(f.picked.length >= f.count)}
		<fieldset aria-describedby={described}>
			<legend>{f.label}: <span aria-live="polite">{f.picked.length} of {f.count} chosen</span> {@render badge()}</legend>
			{#if !f.options.length}<p class="mut small">Nothing to choose from yet.</p>{/if}
			<ul>
				{#each f.options as o (o.id)}
					{const n = $derived(times(o.id))}
					<li>
						<label class={['tick', { shut: full && !n }]}>
							<input type="checkbox" checked={n > 0} disabled={full && !n} onchange={() => toggle(o.id)} />
							<span>{o.name}{n > 1 ? ` × ${n}` : ''}{#if o.blocked}<span class="bad small">{o.blocked}</span>{/if}</span>
						</label>
						{#if o.repeatable && n && !full}<button type="button" class="compact" onclick={() => f.kind === 'checks' && set([...f.picked, o.id])}>Take it again</button>{/if}
					</li>
				{/each}
			</ul>
		</fieldset>
	{/if}

	{#if f.help}<p class="mut small" id="{uid}-help">{f.help}</p>{/if}
	{#if refused}<p class="bad small" role="alert">{refused}</p>{/if}
	{#if issues.length || emptyRoll(f)}
		<ul class="issues" id="{uid}-issues">
			{#each issues as i, n (n)}<li class="{i.kind} small">{i.text}</li>{/each}
			{#if emptyRoll(f)}<li class="open small">Not filled in yet.</li>{/if}
		</ul>
	{/if}
</div>

<style>
	.field { display: grid; gap: 4px; align-content: start; scroll-margin: 80px 0 160px; }
	.field:focus { outline: none; }
	.wide { grid-column: 1 / -1; }
	select, input:not([type='checkbox']) { height: 44px; }
	[aria-invalid='true'] { border-color: var(--bad); }
	.new { justify-self: start; display: inline-block; padding: 0 8px; border: 1px solid var(--acc); border-radius: 999px; color: var(--acc); font-size: 12px; line-height: 18px; font-weight: 500; }
	fieldset { margin: 0; border: 1px solid var(--line); border-radius: 8px; padding: 8px 16px; }
	legend { padding: 0 4px; font-weight: 500; }
	ul { list-style: none; margin: 0; padding: 0; }
	fieldset ul { display: grid; gap: 0 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr)); }
	li { display: flex; flex-wrap: wrap; gap: 0 8px; align-items: center; }
	.tick { display: flex; gap: 10px; align-items: center; min-height: 44px; font-weight: 400; cursor: pointer; }
	.tick > span { display: grid; line-height: 1.3; }
	.tick:has(:checked) { font-weight: 500; }
	.shut { color: var(--mut); cursor: default; }
	.open { color: var(--warn); }
</style>
