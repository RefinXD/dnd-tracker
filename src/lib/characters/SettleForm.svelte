<script lang="ts">
	// A player's form for the open points of their draft. The fields come from openPoints() on the server, which also
	// checks what is sent back.
	import { enhance } from '$app/forms';
	import type { Field, Section } from '#lib/server/party/settle.ts';

	interface Result {
		confirm?: number; // saved, but this many things are open: ask before sending
		problem?: string;
		done?: string;
	}
	let { sections, note, result }: { sections: Section[]; note: string; result: Result | null } = $props();
	const confirm = $derived(result?.confirm ?? 0);

	// svelte-ignore state_referenced_locally (the page makes a new form after each save)
	let picked = $state(Object.fromEntries(sections.flatMap((s) => s.fields).flatMap((f) => (f.kind === 'checks' ? [[f.name, [...f.picked]]] : []))));

	const levelName = (n: number) => (n === 0 ? 'Cantrips' : `Level ${n}`);
	function levels(f: Extract<Field, { kind: 'checks' }>) {
		return [...new Set(f.options.map((o) => o.level ?? 0))].map((level) => ({ level, options: f.options.filter((o) => (o.level ?? 0) === level) }));
	}
</script>

<!-- What the player typed stays when something is wrong, so the form isn't reset. -->
<form method="POST" action="?/save" {@attach enhance(() => async ({ update, result }) => {
	await update({ reset: false });
	if (result.type === 'success' && result.data?.sent) scrollTo(0, 0); // the form is gone, so show what happened
})}>
	{#each sections as s (s.title)}
		<section class="card">
			<h3>{s.title}</h3>
			{#if s.help}<p class="mut small">{s.help}</p>{/if}
			<div class="fields">
				{#each s.fields as f (f.name)}
					<input type="hidden" name="field" value={f.name} />
					{#if f.kind === 'select'}
						<label>{f.label}
							<select name={f.name}>
								<option value="">{f.none}</option>
								{#each f.options as o (o.id)}<option value={o.id} selected={o.id === f.value}>{o.name}</option>{/each}
							</select>
						</label>
					{:else if f.kind === 'number'}
						<label class="num">{f.label}<input type="number" name={f.name} value={f.value} min={f.min} max={f.max} required /></label>
					{:else}
						{const n = $derived(picked[f.name].length)}
						<fieldset>
							<legend>{f.label}: <span aria-live="polite">{n} of {f.count} chosen</span></legend>
							{#if !f.options.length}<p class="mut small">Nothing to choose from yet.</p>{/if}
							{#each levels(f) as group (group.level)}
								{#if levels(f).length > 1}<p class="level">{levelName(group.level)}</p>{/if}
								<div class="ticks">
									{#each group.options as o (o.id)}
										<label class="tick">
											<input type="checkbox" name={f.name} value={o.id} bind:group={picked[f.name]} disabled={n >= f.count && !picked[f.name].includes(o.id)} />
											{o.name}
										</label>
									{/each}
								</div>
							{/each}
						</fieldset>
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
	form, .card, .fields { display: grid; gap: 12px; }
	form { margin-top: 18px; }
	h3 { font-size: 18px; }
	p { margin: 0; }
	.small { font-size: 15px; }
	.fields { grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
	label { display: grid; gap: 4px; }
	fieldset { grid-column: 1 / -1; margin: 0; border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; }
	.level { margin: 8px 0 4px; color: var(--mut); font-weight: 700; font-size: 15px; }
	.ticks { display: grid; gap: 2px 14px; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); }
	.tick { display: flex; gap: 8px; align-items: center; padding: 3px 0; }
	.tick:has(:disabled) { color: var(--mut); }
	input:not([type='checkbox']), select, textarea { font: inherit; width: 100%; padding: 8px 10px; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 10px; }
	button { font: inherit; cursor: pointer; border-radius: 10px; padding: 7px 16px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); width: fit-content; }
	.primary { background: var(--acc); border-color: var(--acc); color: var(--bg); font-weight: 700; }
	.bad { color: var(--bad); font-weight: 700; }
	.confirm { border-color: var(--warn); }
	.acts { display: flex; flex-wrap: wrap; gap: 10px; }
</style>
