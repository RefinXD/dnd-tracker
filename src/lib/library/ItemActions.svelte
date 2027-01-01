<script lang="ts">
	// The rows of the entry form that say what an item does on a turn. Rows are numbered by their place: `action.0.kind`.
	// Make this anew when `values` changes, with {#key}: the rows are the person's to change from then on.
	import { tick } from 'svelte';
	import { ACTION_KINDS, MAX_ACTIONS, type FormValues } from './fields.ts';

	let { values }: { values: FormValues } = $props();

	interface Row {
		kind: string;
		name: string;
		text: string;
	}
	const EMPTY: Row = { kind: '', name: '', text: '' };
	const all = Array.from({ length: MAX_ACTIONS }, (_, i): Row => {
		// svelte-ignore state_referenced_locally
		const v = (field: string) => values[`action.${i}.${field}`]?.[0] ?? '';
		return { kind: v('kind'), name: v('name'), text: v('text') };
	});
	let rows = $state(all.slice(0, all.findLastIndex((r) => r.kind || r.name || r.text) + 1));

	let box = $state<HTMLElement>();
	async function add() {
		rows.push({ ...EMPTY });
		await tick();
		[...(box?.querySelectorAll('select') ?? [])].at(-1)?.focus();
	}
	async function remove(i: number) {
		rows.splice(i, 1);
		await tick();
		box?.querySelector<HTMLElement>('.add')?.focus();
	}
</script>

{#snippet kinds(picked: string)}
	<option value="">Pick one</option>
	{#each Object.entries(ACTION_KINDS) as [id, name] (id)}<option value={id} selected={id === picked}>{name}</option>{/each}
{/snippet}

<fieldset bind:this={box}>
	<legend>What it does on a turn</legend>
	<input type="hidden" name="itemActions" value="on" />
	<p class="mut small">Characters who carry it see this under Actions on their sheet.</p>
	{#each rows as row, i (row)}
		<div class="row" role="group" aria-label="Action {i + 1}">
			<label>Takes<select name="action.{i}.kind" bind:value={row.kind}>{@render kinds(row.kind)}</select></label>
			<label>Name<input name="action.{i}.name" bind:value={row.name} maxlength="60" placeholder="Throw the staff" /></label>
			<label class="text">What happens, in one line<input name="action.{i}.text" bind:value={row.text} maxlength="200" placeholder="It becomes a snake within 10 feet" /></label>
			<button type="button" onclick={() => remove(i)} aria-label="Remove action {i + 1}">Remove</button>
		</div>
	{/each}
	{#if rows.length < MAX_ACTIONS}<button type="button" class="add" onclick={add}>Add an action</button>{/if}
	<noscript>
		{#each { length: MAX_ACTIONS - rows.length } as _, n (n)}
			{const i = rows.length + n}
			<div class="row">
				<label>Takes<select name="action.{i}.kind">{@render kinds('')}</select></label>
				<label>Name<input name="action.{i}.name" maxlength="60" /></label>
				<label class="text">What happens, in one line<input name="action.{i}.text" maxlength="200" /></label>
			</div>
		{/each}
	</noscript>
</fieldset>

<style>
	fieldset { border: 1px solid var(--line); border-radius: 8px; padding: 12px 16px 16px; margin: 0; display: grid; gap: 16px; min-width: 0; }
	legend { font-weight: 500; padding: 0 4px; }
	.row { display: grid; gap: 12px; grid-template-columns: 160px minmax(140px, 1fr) minmax(200px, 2fr) auto; align-items: end; }
	.add { justify-self: start; }
	@media (max-width: 800px) {
		.row { grid-template-columns: 1fr; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
		.row button { justify-self: start; }
	}
</style>
