<script lang="ts">
	let { data } = $props();
</script>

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
						<span class="mut">{c.race} · {c.classes}</span>
						<span class="stats">
							<span><b>{c.hp}</b> HP</span>
							<span><b>{c.ac}</b> AC</span>
							<span><b>{c.passivePerception}</b> passive Perception</span>
						</span>
						{#if c.problems}<span class="bad">{c.problems} rule problem{c.problems > 1 ? 's' : ''}</span>{/if}
					{/if}
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	h1 { font-size: clamp(30px, 5vw, 44px); margin-bottom: 20px; }
	.grid { list-style: none; padding: 0; margin: 0; display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); }
	.pc { display: grid; gap: 6px; text-decoration: none; height: 100%; }
	.pc:hover, .pc:focus-visible { border-color: var(--acc); outline: none; }
	.top { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
	.top strong { font-family: Cinzel, Georgia, serif; font-size: 20px; }
	.stats { display: flex; flex-wrap: wrap; gap: 4px 16px; }
	.stats b { font-size: 20px; }
	.bad { color: var(--bad); font-weight: 700; }
	.empty { padding: 28px; }
</style>
