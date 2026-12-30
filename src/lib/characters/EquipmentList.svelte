<script lang="ts">
	// What a character carries, as a list its player and the DM can change. Every button is a small form of its own, so it
	// all works without JavaScript. The server checks each change in src/lib/server/party/equipment.ts.
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import type { ShownItem } from '#lib/server/describe-build.ts';

	interface Props {
		equipment: {
			text: string; // money and other notes; everything while `items` is null
			items: ShownItem[] | null;
			canEdit: boolean;
			search: string;
			found: { id: string; name: string; type: string }[];
			gear: { id: string; name: string; weapon: boolean }[];
			acBonus: number | null; // only for the DM
			training: { has: { id: string; name: string }[]; more: { id: string; name: string }[] } | null; // only for the DM
			acChange: { on: string; text: string } | null;
			reminders: string[];
		};
		draft: boolean;
		problem: string;
		done: string;
	}
	let { equipment: e, draft, problem, done }: Props = $props();

	let messages = $state<HTMLElement>();
	/**
	 * Stays on the page as it is, with the search results open and the focus on the button that was used. A removed item
	 * takes its button along, so then the message gets the focus.
	 */
	const saves = enhance(({ submitter }) => async ({ update, result }) => {
		await update({ reset: false, navigate: false });
		if (result.type === 'success') (submitter?.isConnected ? submitter : messages)?.focus({ preventScroll: true });
	});
	const word = (i: ShownItem) => (i.kind === 'weapon' ? 'in use' : 'worn');
	const act = '?/item#equipment'; // without JavaScript the page loads again, and should show the list
</script>

{#snippet change(kind: string, id: string)}
	<input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
{/snippet}
{#snippet what(i: ShownItem)}
	<span class="what">
		<span>{i.name}{i.bonus ? `, +${i.bonus}` : ''}{i.count > 1 ? ` × ${i.count}` : ''}</span>
		{#if i.inUse || i.actsAs}<span class="mut small">{[i.inUse && word(i), i.actsAs && `counts as ${i.actsAs.name}`].filter(Boolean).join(' · ')}</span>{/if}
	</span>
	{#if i.gives}<span class="gives"><span class="hear">Armor class </span>{i.gives}</span>{/if}
{/snippet}

<section id="equipment" aria-labelledby="equipment-title">
	<h2 id="equipment-title">Equipment</h2>
	<div class="messages" bind:this={messages} tabindex="-1">
		{#if problem}<p class="bad" role="alert">{problem}</p>{/if}
		{#if done}<p role="status">{done}</p>{/if}
	</div>

	{#if !e.items}
		<p class="pre">{e.text || 'Nothing yet.'}</p>
	{:else}
		{#each e.reminders as r (r)}<p class="warn">{r}</p>{/each}
		{#if !e.items.length}<p class="mut">Nothing yet.</p>{/if}
		<ul>
			{#each e.items as i (i.id)}
				<li>
					{#if i.kind && e.canEdit}
						<form method="POST" action={act} {@attach saves}>
							{@render change('use', i.id)}<input type="hidden" name="on" value={i.inUse ? '' : 'yes'} />
							<button class="tick" aria-pressed={i.inUse} aria-label="{i.name}, {word(i)}"><span class={['square', { on: i.inUse }]} aria-hidden="true">{i.inUse ? '✓' : ''}</span></button>
						</form>
					{:else if i.kind}
						<span class="tick"><span class={['square', { on: i.inUse }]} aria-hidden="true">{i.inUse ? '✓' : ''}</span></span>
					{:else}
						<span></span>
					{/if}

					{#if e.canEdit}
						<details>
							<summary>{@render what(i)}<span class="more mut small">Change</span></summary>
							<div class="edit" role="group" aria-label="Change {i.name}">
								<form method="POST" action={act} {@attach saves}>
									{@render change('count', i.id)}
									<label>Number<input type="number" name="count" value={i.count} min="1" max="999" required /></label>
									<button>Save</button>
								</form>
								{#if i.kind}
									<form method="POST" action={act} {@attach saves}>
										{@render change('bonus', i.id)}
										<label>Bonus
											<select name="bonus">{#each [0, 1, 2, 3] as n (n)}<option value={n} selected={n === i.bonus}>{n ? `+${n}` : 'None'}</option>{/each}</select>
										</label>
										<button>Save</button>
									</form>
								{/if}
								{#if i.magic}
									<form method="POST" action={act} {@attach saves}>
										{@render change('actsAs', i.id)}
										<label>Counts as
											<select name="entryId">
												<option value="">Only itself</option>
												{#each [['Weapons', true], ['Armor', false]] as const as [label, weapon] (label)}
													<optgroup {label}>{#each e.gear.filter((g) => g.weapon === weapon) as g (g.id)}<option value={g.id} selected={g.id === i.actsAs?.id}>{g.name}</option>{/each}</optgroup>
												{/each}
											</select>
										</label>
										<button>Save</button>
									</form>
								{/if}
								<form method="POST" action={act} {@attach saves}>{@render change('remove', i.id)}<button>Remove</button></form>
								{#if i.entryId}<a href="/library/{i.entryId}">Read about it</a>{/if}
							</div>
						</details>
					{:else}
						<div class="plain">{@render what(i)}</div>
					{/if}
				</li>
			{/each}
		</ul>

		{#if e.canEdit}
			<form class="search" role="search" action="{page.url.pathname}#equipment" data-sveltekit-keepfocus data-sveltekit-noscroll>
				<label>Add something<input type="search" name="find" value={e.search} maxlength="100" placeholder="Longsword, rope, potion…" required /></label>
				<button>Search</button>
			</form>
			{#if e.search}
				<ul class="found" aria-label="Search results">
					{#each e.found as f (f.id)}
						<li>
							<span class="what">{f.name}<span class="mut small">{f.type === 'magic-item' ? 'Magic item' : 'Equipment'}</span></span>
							<form method="POST" action={act} {@attach saves}><input type="hidden" name="kind" value="add" /><input type="hidden" name="entryId" value={f.id} /><button aria-label="Add {f.name}">Add</button></form>
						</li>
					{/each}
					<li>
						<span class="what">{e.search}<span class="mut small">{e.found.length ? 'Something else with this name' : 'Not in the library. You can add it by name'}</span></span>
						<form method="POST" action={act} {@attach saves}><input type="hidden" name="kind" value="add" /><input type="hidden" name="name" value={e.search} /><button aria-label="Add {e.search} by name only">Add</button></form>
					</li>
				</ul>
				<a class="close" href="{page.url.pathname}#equipment" data-sveltekit-noscroll>Close the search</a>
			{/if}
		{:else if draft}
			<p class="mut small">This list can be changed once the DM accepts the character.</p>
		{/if}

		{#if e.text}<p class="pre">{e.text}</p>{/if}
		{#if e.acBonus !== null}
			<form method="POST" action="?/acBonus#equipment" class="search" {@attach saves}>
				<label>Other armor class bonus<input type="number" name="bonus" value={e.acBonus} min="-10" max="10" required aria-describedby="ac-bonus" /></label>
				<button>Save</button>
			</form>
			<p id="ac-bonus" class="mut small">For what the app can't know, such as a Ring of Protection. Only you see this field.</p>
		{/if}
		{#if e.training}
			<div class="training" role="group" aria-labelledby="training">
				<h3 id="training">Also trained with</h3>
				{#if e.training.has.length}
					<ul class="found">
						{#each e.training.has as w (w.id)}
							<li>
								<span class="what">{w.name}</span>
								<form method="POST" action="?/training#equipment" {@attach saves}><input type="hidden" name="weapon" value={w.id} /><button aria-label="Remove training with {w.name}">Remove</button></form>
							</li>
						{/each}
					</ul>
				{/if}
				{#if e.training.more.length}
					<form method="POST" action="?/training#equipment" class="search" {@attach saves}>
						<input type="hidden" name="on" value="yes" />
						<label>Weapon
							<select name="weapon" required aria-describedby="training-help">
								<option value="">Choose a weapon</option>
								{#each e.training.more as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
							</select>
						</label>
						<button>Add</button>
					</form>
				{/if}
				<p id="training-help" class="mut small">For weapons you allow and the class doesn't give. Only you see this.</p>
			</div>
		{/if}
		{#if e.acChange}<p class="mut">{e.acChange.on}: {e.acChange.text}</p>{/if}
	{/if}
</section>

<style>
	section { display: grid; gap: 12px; margin-top: 32px; }
	/* Stays in view, since the button may be far down the list. */
	.messages { position: sticky; top: 0; z-index: 1; padding: 8px 0; background: var(--bg); }
	.messages:not(:has(p)) { display: none; }
	h2, h3 { margin: 0; }
	.training { display: grid; gap: 12px; }
	ul { list-style: none; margin: 0; padding: 0; }
	li { display: grid; grid-template-columns: 44px 1fr; align-items: start; border-bottom: 1px solid var(--line); }
	.warn { color: var(--warn); }
	.pre { white-space: pre-wrap; overflow-wrap: anywhere; }
	button, input, select { height: 44px; }
	button { flex: none; }

	.tick { display: grid; place-content: center; width: 44px; height: 44px; padding: 0; border: 0; background: none; }
	.square { display: grid; place-content: center; width: 20px; height: 20px; border: 1px solid var(--mut); border-radius: 4px; font-size: var(--small); line-height: 1; }
	.square.on { color: var(--on-acc); background: var(--acc); border-color: var(--acc); }

	summary, .plain { display: flex; gap: 12px; align-items: center; min-height: 44px; padding: 4px 0; }
	summary { cursor: pointer; }
	.what { flex: 1; display: grid; line-height: 1.3; overflow-wrap: anywhere; }
	.gives { font-family: var(--serif); font-weight: 500; font-size: 20px; }
	.more { text-decoration: underline; text-underline-offset: 3px; }
	.edit { display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: end; padding: 4px 0 16px; }
	.edit form, .search { display: flex; gap: 8px; align-items: end; }
	.edit input { width: 88px; }
	.edit select { width: auto; max-width: 100%; }
	.edit a { display: inline-flex; align-items: center; min-height: 44px; }
	.search label { flex: 0 1 340px; }
	.found { border-top: 1px solid var(--line); }
	.found li { grid-template-columns: 1fr auto; gap: 12px; align-items: center; padding: 4px 0; }
	.close { justify-self: start; display: inline-flex; align-items: center; min-height: 44px; }
	.hear { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
