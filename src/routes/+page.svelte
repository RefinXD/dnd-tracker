<script lang="ts">
	let { data } = $props();
	const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
</script>

{#if data.drafts.length}
	<section aria-labelledby="drafts">
		<h2 id="drafts" class="title">{data.dm ? 'Drafts to review' : data.drafts.length > 1 ? 'Your characters' : 'Your character'}</h2>
		<p class="mut">{data.dm ? 'Imported characters. Only you, and the player you send one to, can see them until you accept them.' : 'Only you and the DM can see this until the DM accepts it.'}</p>
		<ul class="grid">
			{#each data.drafts as c (c.id)}
				<li>
					<a class="card pc" href="/characters/{c.id}">
						<span class="name">{c.name}</span>
						<span class="mut">{c.line}</span>
						<span class="status">
						{#if c.holder === 'player'}<span class="mut">{data.dm ? `${c.state === 'returned' ? 'Returned to' : 'With'} ${c.owner}` : c.state === 'returned' ? 'The DM returned it with a note' : 'Fill in what is open, then send it to the DM'}</span>{:else if c.state === 'submitted'}<span class="good">{data.dm ? `${c.owner ?? 'A removed player'} sent it to you` : 'The DM is reviewing it'}</span>{/if}
						{#if c.differences}<span class="bad">{count(c.differences, 'number')} different</span>{/if}
						{#if c.problems}<span class="bad">{count(c.problems, 'rule problem')}</span>{/if}
						{#if c.toSettle}<span class="warn">{c.toSettle} to settle</span>{/if}
						{#if !c.differences && !c.problems && !c.toSettle && c.yours}<span class="good">{data.dm ? 'Ready to accept' : 'Ready to send'}</span>{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<h1>The party</h1>

{#if data.party.length === 0}
	<p class="card mut empty">{!data.dm ? "The DM hasn't added any characters yet." : data.drafts.length ? 'No characters yet. Accept a draft and it appears here.' : 'No characters yet. The README explains how to import them.'}</p>
{:else}
	<ul class="grid">
		{#each data.party as c (c.id)}
			<li>
				<a class="card pc" href="/characters/{c.id}">
					<span class="name">{c.name}{#if c.isSample}{' '}<span class="tag">Sample</span>{/if}</span>
					{#if c.pending}
						<span class="mut">Waiting for level 1 approval</span>
					{:else}
						<span class="mut">{c.line}</span>
						{#if !c.isSample}<span class="mut">{c.owner ? `Played by ${c.owner}` : 'No player yet'}</span>{/if}
						<span class="stats">
							<span><b>{c.hp}</b>Hit points</span>
							<span><b>{c.ac}</b>Armor class</span>
							<span><b>{c.passivePerception}</b>Passive Perception</span>
						</span>
						{#if c.problems || c.toSettle}
							<span class="status">
								{#if c.problems}<span class="bad">{count(c.problems, 'rule problem')}</span>{/if}
								{#if c.toSettle}<span class="warn">{c.toSettle} to settle</span>{/if}
							</span>
						{/if}
					{/if}
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	section { margin-bottom: 48px; }
	section p { margin-top: 4px; }
	h1 { font-size: 32px; }
	.grid { list-style: none; padding: 0; margin: 16px 0 0; display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); }
	.pc { display: grid; gap: 4px; align-content: start; height: 100%; text-decoration: none; transition: border-color var(--ease); }
	.pc:hover { border-color: var(--mut); }
	.status { margin-top: 8px; font-weight: 500; }
	.status span { display: block; }
	.warn { color: var(--warn); }
	.good { color: var(--acc); }
	.stats { display: flex; gap: 24px; margin-top: 12px; }
	.stats span { display: grid; font-size: var(--small); color: var(--mut); }
	.stats b { font-family: var(--serif); font-weight: 500; font-size: 24px; line-height: 1.2; color: var(--ink); }
	.empty { margin-top: 16px; }
</style>
