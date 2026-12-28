<script lang="ts">
	let { data } = $props();
	const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
</script>

{#if data.drafts.length}
	<section aria-labelledby="drafts">
		<h2 id="drafts">{data.dm ? 'Drafts to review' : 'Your character'}</h2>
		<p class="mut">{data.dm ? 'Imported characters. Only you, and the player you send one to, can see them until you accept them.' : 'Only you and the DM can see this until the DM accepts it.'}</p>
		<ul class="grid">
			{#each data.drafts as c (c.id)}
				<li>
					<a class="card pc" href="/characters/{c.id}">
						<span class="top"><strong>{c.name}</strong><span class="tag">Draft</span></span>
						<span class="mut">{c.line}</span>
						{#if c.holder === 'player'}<span class="mut">{data.dm ? `${c.state === 'returned' ? 'Returned to' : 'With'} ${c.owner}` : c.state === 'returned' ? 'The DM returned it with a note' : 'Fill in what is open, then send it to the DM'}</span>{:else if c.state === 'submitted'}<span class="good">{data.dm ? `${c.owner ?? 'A removed player'} sent it to you` : 'The DM is reviewing it'}</span>{/if}
						{#if c.differences}<span class="bad">{count(c.differences, 'number')} different</span>{/if}
						{#if c.problems}<span class="bad">{count(c.problems, 'rule problem')}</span>{/if}
						{#if c.toSettle}<span class="warn">{c.toSettle} to settle</span>{/if}
						{#if !c.differences && !c.problems && !c.toSettle && c.yours}<span class="good">{data.dm ? 'Ready to accept' : 'Ready to send'}</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<h1>The party</h1>

{#if data.party.length === 0}
	<p class="card mut empty">No characters yet. Run <code>npm run seed</code> to load the SRD and a sample character.</p>
{:else}
	<ul class="grid">
		{#each data.party as c (c.id)}
			<li>
				<a class="card pc" href="/characters/{c.id}">
					<span class="top">
						<strong>{c.name}</strong>
						{#if c.isSample}<span class="tag">Sample</span>{/if}
					</span>
					{#if c.pending}
						<span class="mut">Waiting for level 1 approval</span>
					{:else}
						<span class="mut">{c.line}</span>
						{#if !c.isSample}<span class="mut">{c.owner ? `Played by ${c.owner}` : 'No player yet'}</span>{/if}
						<span class="stats">
							<span><b>{c.hp}</b> HP</span>
							<span><b>{c.ac}</b> AC</span>
							<span><b>{c.passivePerception}</b> passive Perception</span>
						</span>
						{#if c.problems}<span class="bad">{count(c.problems, 'rule problem')}</span>{/if}
						{#if c.toSettle}<span class="warn">{c.toSettle} to settle</span>{/if}
					{/if}
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	h1 { font-size: clamp(30px, 5vw, 44px); margin-bottom: 20px; }
	h2 { font-size: 26px; }
	section { margin-bottom: 40px; }
	.grid { list-style: none; padding: 0; margin: 0; display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); }
	.pc { display: grid; gap: 6px; align-content: start; text-decoration: none; height: 100%; }
	.pc:hover, .pc:focus-visible { border-color: var(--acc); outline: none; }
	.top { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
	.top strong { font-family: Cinzel, Georgia, serif; font-size: 20px; }
	.stats { display: flex; flex-wrap: wrap; gap: 4px 16px; }
	.stats b { font-size: 20px; }
	.bad { color: var(--bad); font-weight: 700; }
	.warn { color: var(--warn); font-weight: 700; }
	.good { color: var(--acc); font-weight: 700; }
	.empty { padding: 28px; }
</style>
