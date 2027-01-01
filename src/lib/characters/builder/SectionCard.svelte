<script lang="ts">
	// One part of a character with its choices. In a level-up, `first` has the ones that matter now, and the others fold away.
	import type { Snippet } from 'svelte';
	import type { Field, Section } from '#lib/builder/choices.ts';
	import FieldInput from './FieldInput.svelte';
	import { emptyRoll } from './work.svelte.ts';

	let { section: s, mark = false, first, set, children }: { section: Section; mark?: boolean; first?: (f: Field) => boolean; set: (name: string, values: string[]) => void; children?: Snippet } = $props();

	const shown = $derived(first ? s.fields.filter(first) : s.fields);
	const others = $derived(first ? s.fields.filter((f) => !first(f)) : []);
	const open = (f: Field) => f.issues.some((i) => i.missing && !i.allowed) || emptyRoll(f);
	const done = $derived(shown.filter((f) => !open(f)).length);
</script>

<section class="card" aria-labelledby="section-{s.id}" id={s.id}>
	<div class="top">
		<h2 id="section-{s.id}" tabindex="-1">{s.title}</h2>
		<span class={['small', done < shown.length ? 'open' : 'mut']}>{done} of {shown.length} chosen</span>
	</div>
	{#if s.help}<p class="mut small">{s.help}</p>{/if}
	<div class="fields">{#each shown as f (f.name)}<FieldInput field={f} {mark} set={(values) => set(f.name, values)} />{/each}</div>
	{@render children?.()}
	{#if others.length}
		<details>
			<summary>The rest of {s.title.toLowerCase()}</summary>
			<div class="fields">{#each others as f (f.name)}<FieldInput field={f} {mark} set={(values) => set(f.name, values)} />{/each}</div>
		</details>
	{/if}
	{#if s.suggest}<p class="mut small">Not listed? <a href="/library/new" target="_blank">Suggest it for the library</a>. Once the DM approves it, you can pick it here.</p>{/if}
</section>

<style>
	section { display: grid; gap: 12px; scroll-margin-top: 16px; }
	.top { display: flex; flex-wrap: wrap; gap: 0 16px; align-items: baseline; justify-content: space-between; }
	.open { color: var(--warn); }
	.fields { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
	summary { display: inline-flex; align-items: center; min-height: 44px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; list-style: none; }
	summary::-webkit-details-marker { display: none; }
</style>
