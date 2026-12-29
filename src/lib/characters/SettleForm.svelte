<script lang="ts">
	// A player's form for the open points of their draft. The fields come from openPoints() on the server, which also
	// checks what is sent back.
	import { enhance } from '$app/forms';
	import SpellPicker from './SpellPicker.svelte';
	import type { Field, Section } from '#lib/server/party/settle.ts';

	interface Result {
		confirm?: number; // saved, but this many things are open: ask before sending
		problem?: string;
		done?: string;
	}
	let { sections, note, result }: { sections: Section[]; note: string; result: Result | null } = $props();
	const confirm = $derived(result?.confirm ?? 0);

	// svelte-ignore state_referenced_locally (the page makes a new form after each save)
	let picked = $state(Object.fromEntries(sections.flatMap((s) => s.fields).flatMap((f) => (f.kind === 'checks' ? [[f.name, [...f.picked]]] : f.kind === 'select' && isSpell(f) ? [[f.name, [f.value].filter(Boolean)]] : []))));

	/** One spell from a list, such as the level 1 spell of Magic Initiate. */
	function isSpell(f: Extract<Field, { kind: 'select' }>): boolean {
		return f.options.some((o) => o.level !== undefined);
	}
</script>

<!-- What the player typed stays when something is wrong, so the form isn't reset. -->
<form method="POST" action="?/save" {@attach enhance(() => async ({ update, result }) => {
	await update({ reset: false });
	if (result.type === 'success' && result.data?.sent) scrollTo(0, 0); // the form is gone, so show what happened
})}>
	{#each sections as s (s.title)}
		<section class="card">
			<h2>{s.title}</h2>
			{#if s.help}<p class="mut small">{s.help}</p>{/if}
			<div class="fields">
				{#each s.fields as f (f.name)}
					<input type="hidden" name="field" value={f.name} />
					{#if f.kind === 'select' && isSpell(f)}
						<SpellPicker name={f.name} label={f.label} options={f.options} count={1} none={f.none} bind:picked={picked[f.name]} />
					{:else if f.kind === 'select'}
						<label>{f.label}
							<select name={f.name}>
								<option value="">{f.none}</option>
								{#each f.options as o (o.id)}<option value={o.id} selected={o.id === f.value}>{o.name}</option>{/each}
							</select>
						</label>
					{:else if f.kind === 'number'}
						<label class="num">{f.label}<input type="number" name={f.name} value={f.value} min={f.min} max={f.max} required /></label>
					{:else}
						<SpellPicker name={f.name} label={f.label} options={f.options} count={f.count} bind:picked={picked[f.name]} />
					{/if}
				{/each}
			</div>
			{#if s.suggest}<p class="mut small">Not listed? <a href="/library/new" target="_blank">Suggest it for the library</a>. Once the DM approves it, you can pick it here.</p>{/if}
		</section>
	{/each}

	<label class="note">Note for the DM (optional)<textarea name="note" rows="3" maxlength="1000">{note}</textarea></label>

	{#if result?.problem}<p class="bad" role="alert">{result.problem}</p>{/if}
	{#if result?.done}<p role="status">{result.done}</p>{/if}
	{#if confirm}
		<div class="card confirm" role="alert">
			<p>Your answers are saved, but {confirm === 1 ? 'one thing is' : `${confirm} things are`} still open or against the rules. They are listed above.</p>
			<button name="anyway" value="1" formaction="?/submit">Send it anyway</button>
		</div>
	{/if}
	<div class="acts">
		<button>Save</button>
		<button class="primary" formaction="?/submit">Send to the DM</button>
	</div>
</form>

<style>
	form, .card, .fields { display: grid; gap: 16px; }
	form { margin: 16px 0 32px; }
	.card { gap: 12px; }
	.fields { grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
	.confirm { border-color: var(--warn); }
	.confirm button { justify-self: start; }
	.acts { display: flex; flex-wrap: wrap; gap: 12px; }
</style>
