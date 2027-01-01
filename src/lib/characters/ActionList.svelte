<script lang="ts">
	// What a character can do on a turn: attacks with their numbers, then the rest by the kind of action it takes. Spells open
	// in the side window, features and traits fold out.
	import EntryBody from '#lib/library/EntryBody.svelte';
	import SpellLink from '#lib/library/SpellLink.svelte';
	import { ACTION_KINDS } from '#lib/library/fields.ts';
	import { ABILITY_NAMES, EVERYONE, type Attack } from '#lib/rules/index.ts';
	import { conditionNotes } from '#lib/rules/conditions.ts';
	import type { Resource } from '#lib/rules/resources.ts';
	import type { ActionKind } from '#lib/rules/types.ts';
	import type { ShownActions } from '#lib/server/describe-build.ts';
	import Uses from './play/Uses.svelte';
	import type { LivePlay } from './play/live.svelte.ts';

	/** `live` and `uses` are there once the character is accepted. `uses` has a key such as 'bonus.2' for each action with uses. */
	let { actions, live, uses = {} }: { actions: ShownActions; live?: LivePlay; uses?: Record<string, Resource[]> } = $props();

	const kinds = $derived((Object.keys(ACTION_KINDS) as ActionKind[]).filter((k) => actions[k].length));
	/** What has uses comes first, each on a line of its own. */
	const listed = (kind: ActionKind) => {
		const all = actions[kind].map((a, i) => ({ a, own: uses[`${kind}.${i}`] ?? [] }));
		return [...all.filter((x) => x.own.length), ...all.filter((x) => !x.own.length)];
	};
	const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
	const more = (a: Attack) => [a.range, a.mastery && `${a.mastery} mastery`, ...a.notes].filter(Boolean).join(' · ');
</script>

<section id="actions" aria-labelledby="actions-title">
	<h2 id="actions-title">Actions</h2>

	{#each live ? conditionNotes(live.play, 'attacks') : [] as note (note)}<p class="warn">{note}</p>{/each}
	<h3 id="attacks">Attacks{#if actions.times > 1}<span class="times">, {actions.times} with one Attack action</span>{/if}</h3>
	<ul class="attacks" aria-labelledby="attacks">
		{#each actions.attacks as a, i (i)}
			<li>
				<b class="what">{#if a.spellId}<SpellLink id={a.spellId} name={a.name} />{:else}{a.name}{/if}</b>
				<span>
					{#if a.save}<span class="mut small">DC</span> <b class="number">{a.save.dc}</b> <span class="mut small">{ABILITY_NAMES[a.save.ability]} save</span>
					{:else}<b class="number">{sign(a.hit!)}</b> <span class="mut small">to hit</span>{/if}
				</span>
				<span>{a.damage} {#if a.twoHands}<span class="mut small">({a.twoHands} with two hands)</span>{/if}</span>
				<span class="more mut small">{more(a)}</span>
			</li>
		{/each}
	</ul>

	<div class="kinds">
		{#each kinds as kind (kind)}
			<h3 id="acts-{kind}">{ACTION_KINDS[kind]}</h3>
			<ul class="acts" aria-labelledby="acts-{kind}">
				{#each listed(kind) as { a, own }, i (i)}
					<li class={{ item: a.item, counted: own.length }}>
						{#if a.spellId}
							<SpellLink id={a.spellId} name={a.name} />
						{:else if a.about}
							<details>
								<summary>{a.name}{#if a.item}<span class="mut small">{a.item}</span>{/if}</summary>
								<div class="card">
									<p class="mut small">{a.from}{#if a.entryId}{' · '}<a href="/library/{a.entryId}">Open in the library</a>{/if}</p>
									<EntryBody entry={a.about} narrow />
								</div>
							</details>
							{#if a.text}<p class="mut small line">{a.text}</p>{/if}
						{/if}
						{#if live}
							{#each own as r (r.id)}
								<span class="uses">{#if r.name !== a.name || r.spellId}<span class="mut small">{r.spellId && !r.entryId ? 'without a slot' : r.name}</span>{/if}<Uses {live} what={r.id} name={r.name} max={r.max} pool={r.pool} /></span>
							{/each}
						{/if}
					</li>
				{/each}
			</ul>
		{/each}
	</div>

	<details class="everyone">
		<summary>Actions everyone has</summary>
		<dl class="card">
			{#each EVERYONE as a (a.name)}<div><dt>{a.name}</dt><dd>{a.text}</dd></div>{/each}
		</dl>
	</details>
</section>

<style>
	section { margin-top: 32px; }
	h2 { margin: 0 0 8px; }
	h3 { margin: 0; }
	.times { font-weight: 400; }
	ul { list-style: none; margin: 0; padding: 0; }

	.attacks { border-top: 1px solid var(--line); }
	.attacks li { display: grid; grid-template-columns: 5fr 4fr 6fr 7fr; gap: 0 16px; align-items: center; min-height: 52px; padding: 4px 0; border-bottom: 1px solid var(--line); }
	.what { overflow-wrap: anywhere; }
	.number { font-family: var(--serif); font-size: 20px; }

	.kinds { display: grid; grid-template-columns: max-content 1fr; gap: 0 24px; margin-top: 12px; }
	.kinds h3 { display: flex; align-items: center; height: 44px; }
	.acts { display: flex; flex-wrap: wrap; gap: 0 20px; }
	.acts .item { flex: 0 1 calc(50% - 10px); }
	.acts li:has(details[open]) { flex-basis: 100%; }
	.acts .counted { flex: 1 0 100%; display: flex; flex-wrap: wrap; gap: 0 16px; align-items: center; }
	.acts .counted > :global(:first-child) { flex: 0 0 260px; }
	.acts .counted > details[open] { flex-basis: 100%; }
	.uses { flex: none; display: flex; gap: 12px; align-items: center; min-height: 44px; }
	.warn { color: var(--warn); }
	.line { margin: -8px 0 8px 14px; }
	/* Easy to hit with a thumb. */
	li > :global(a), .what > :global(a), summary { display: inline-flex; align-items: center; min-height: 44px; }
	summary { gap: 8px; cursor: pointer; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	summary::before { content: ''; width: 6px; height: 6px; border: solid var(--mut); border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg); transition: transform var(--ease); }
	details[open] > summary::before { transform: rotate(45deg); }
	details > .card { margin: 4px 0 12px; padding: 12px 16px; }

	dl { display: grid; gap: 8px 32px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); }
	dt { font-weight: 500; }
	dd { margin: 0; color: var(--mut); }

	@media (max-width: 700px) {
		.attacks li { grid-template-columns: auto 1fr; padding: 8px 0; }
		.attacks .what, .attacks .more { grid-column: 1 / -1; }
		.attacks .more:empty { display: none; }
		.kinds { grid-template-columns: 1fr; }
		.kinds h3 { height: auto; margin-top: 12px; }
		.acts .item { flex-basis: 100%; }
		.acts .counted { justify-content: space-between; }
		.acts .counted > :global(:first-child) { flex: 0 1 auto; }
	}
</style>
