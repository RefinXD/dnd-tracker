<script lang="ts">
	// Picking spells from a list: search, filter by what they're good for, read them, tick them. Used inside a form.
	// Picked spells are always in the list, or a filter would drop them from what the form sends.
	import type { Option } from '#lib/builder/options.ts';
	import SpellLink from '#lib/library/SpellLink.svelte';
	import { DAMAGE_TYPES, TRAITS, TRAIT_IDS, matchesSpell, traitLine, type Trait } from '#lib/library/spells.ts';

	interface Props {
		name: string; // of the form field
		label: string;
		options: Option[];
		count: number;
		/** For exactly one spell: the words for not having picked. Shows round buttons instead of tick boxes. */
		none?: string;
		picked: string[];
		fresh?: boolean; // marks it as new in a level-up
		atLeast?: boolean; // more than `count` is fine, as in a spellbook
	}
	let { name, label, options, count, none, atLeast = false, fresh = false, picked = $bindable() }: Props = $props();
	const uid = $props.id();
	const UNKNOWN = 99; // nobody knows how many there should be
	const full = $derived(none === undefined && !atLeast && picked.length >= count);

	let q = $state('');
	let traits = $state<Trait[]>([]);
	let damage = $state('');
	/** What was picked when the filter last changed: unticking a spell doesn't make it vanish under the pointer. */
	let kept = $state<string[]>([]);
	const keep = () => (kept = [...picked]);

	const filtering = $derived(!!q.trim() || traits.length > 0);
	const shown = $derived(options.filter((o) => picked.includes(o.id) || (filtering && kept.includes(o.id)) || matchesSpell(o, { q, traits, damage })));
	const found = $derived(options.filter((o) => matchesSpell(o, { q, traits, damage })).length);
	const levels = $derived([...new Set(shown.map((o) => o.level ?? 0))].map((level) => ({ level, options: shown.filter((o) => (o.level ?? 0) === level) })));
	const manyLevels = $derived(new Set(options.map((o) => o.level ?? 0)).size > 1);

	// Only what this list has.
	const offered = $derived(TRAIT_IDS.filter((t) => options.some((o) => o.traits?.includes(t))));
	const damages = $derived(DAMAGE_TYPES.filter((t) => options.some((o) => o.damageTypes?.includes(t))));

	function flip(t: Trait) {
		keep();
		traits = traits.includes(t) ? traits.filter((x) => x !== t) : [...traits, t];
		if (!traits.includes('damage')) damage = '';
	}
	function clear() {
		keep();
		[q, traits, damage] = ['', [], ''];
	}
	const pick = (id: string) => (picked = none !== undefined ? [id].filter(Boolean) : picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
</script>

<fieldset>
	<legend>{label}: <span aria-live="polite">{picked.length}{count < UNKNOWN ? ` of ${atLeast ? 'at least ' : ''}${count}` : ''} chosen</span>{#if fresh} <span class="new">New</span>{/if}</legend>
	{#if !options.length}<p class="mut small">Nothing to choose from yet.</p>{/if}

	{#if options.length > 6}
		<div class="filter" role="group" aria-label="Filter {label.toLowerCase()}">
			<!-- Enter would send the whole form. -->
			<input type="search" placeholder="Search by name" aria-label="Search by name" maxlength="60" bind:value={q} oninput={keep} onkeydown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
			{#each offered as t (t)}<button type="button" class="compact" aria-pressed={traits.includes(t)} onclick={() => flip(t)}>{TRAITS[t]}</button>{/each}
			{#if traits.includes('damage') && damages.length > 1}
				<select aria-label="Damage type" bind:value={damage} onchange={keep}>
					<option value="">Any damage type</option>
					{#each damages as t (t)}<option value={t}>{t}</option>{/each}
				</select>
			{/if}
		</div>
		{#if filtering}
			<p class="mut small" role="status">
				{found ? `${found} of ${options.length} spells match.` : 'No spell matches.'}
				{#if picked.length}What you picked stays listed.{/if}
				<button type="button" class="link" onclick={clear}>Clear the filter</button>
			</p>
		{/if}
	{/if}

	{#if none !== undefined}
		<label class="none"><input type="radio" {name} value="" checked={!picked.length} onchange={() => pick('')} />{none}</label>
	{/if}
	{#each levels as group (group.level)}
		{#if manyLevels}<p class="level">{group.level ? `Level ${group.level}` : 'Cantrips'}</p>{/if}
		<ul>
			{#each group.options as o (o.id)}
				{const on = $derived(picked.includes(o.id))}
				<li class={{ on }}>
					<label class={['tick', { full: full && !on }]}>
						<input
							type={none === undefined ? 'checkbox' : 'radio'} {name} value={o.id} checked={on} aria-labelledby="{uid}-{o.id}"
							disabled={full && !on} onchange={() => pick(o.id)}
						/>
					</label>
					<span class="what"><span id="{uid}-{o.id}"><SpellLink id={o.id} name={o.name} /></span>{#if o.traits}<span class="mut small">{traitLine(o)}</span>{/if}{#if o.blocked}<span class="bad small">{o.blocked}</span>{/if}</span>
				</li>
			{/each}
		</ul>
	{/each}
</fieldset>

<style>
	fieldset { grid-column: 1 / -1; margin: 0; border: 1px solid var(--line); border-radius: 8px; padding: 12px 16px; }
	legend { padding: 0 4px; font-weight: 500; }
	.new { padding: 0 8px; border: 1px solid var(--acc); border-radius: 999px; color: var(--acc); font-size: 12px; }
	.filter { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }
	.filter input { flex: 1 1 200px; width: auto; height: 32px; }
	.filter select { width: auto; height: 32px; }
	[aria-pressed='true'], [aria-pressed='true']:hover { color: var(--on-acc); background: var(--acc); border-color: var(--acc); }
	.link, .link:hover { display: inline; height: auto; border: 0; padding: 0; background: none; color: inherit; font-weight: 400; text-decoration: underline; }
	.level { margin: 12px 0 4px; font-size: var(--small); font-weight: 500; color: var(--mut); }
	ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr)); }
	li { display: flex; align-items: start; padding: 4px 0; }
	/* The box alone is small for a finger, so the label around it takes the clicks. */
	.tick { display: grid; place-content: center; width: 32px; height: 32px; margin: -3px 0 -3px -8px; flex: none; cursor: pointer; }
	.full { cursor: default; }
	.what { display: grid; line-height: 1.5; }
	.on .what { font-weight: 500; }
	.on .small { font-weight: 400; }
	.none { display: flex; gap: 8px; align-items: center; min-height: 32px; font-weight: 400; }
</style>
