<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
</script>

{#if data.waiting}
	<section class="card start">
		<h2>You're in, {data.name}</h2>
		<p>The DM still has to give you a character. It will show up here, with what to do next.</p>
	</section>
{:else if data.steps}
	<section class="card start" aria-labelledby="start">
		<div class="top">
			<h2 id="start">Welcome, {data.name}</h2>
			<form method="POST" action="?/hide" {@attach enhance()}><button class="compact">Hide this</button></form>
		</div>
		<ol>
			{#each data.steps as s (s.label)}
				<li class={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
					<span class="dot" aria-hidden="true">{s.state === 'done' ? '✓' : ''}</span>
					<span>{s.label}{#if s.state === 'done'}<span class="hear"> (done)</span>{/if}</span>
					{#if s.link}<a class="button primary compact" href={s.link.href}>{s.link.text}</a>{/if}
				</li>
			{/each}
		</ol>
	</section>
{/if}

{#if data.without.length}
	<section class="card start" aria-labelledby="without">
		<h2 id="without">{data.without.length === 1 ? 'This player needs' : 'These players need'} a character</h2>
		{#if form?.problem}<p class="bad" role="alert">{form.problem}</p>{/if}
		<ul class="without">
			{#each data.without as p (p.id)}
				<li>
					<strong>{p.name}</strong>
					{#if data.unclaimed.length}
						<form method="POST" action="?/give" {@attach enhance()}>
							<input type="hidden" name="player" value={p.id} />
							<select name="character" aria-label="Character for {p.name}" required>
								<option value="">Pick a character</option>
								{#each data.unclaimed as c (c.id)}<option value={c.id}>{c.name}{c.promised ? ' (has an open invite)' : ''}</option>{/each}
							</select>
							<button>Give</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
		{#if !data.unclaimed.length}<p class="mut">Every character has a player. The README explains how to import more.</p>{/if}
	</section>
{/if}

{#if data.requests.length}
	<section aria-labelledby="requests">
		<h2 id="requests" class="title">{data.dm ? 'Waiting for you' : 'Your changes'}</h2>
		<p class="mut">{data.dm ? 'Changes your players sent. Their sheets stay as they are until you accept.' : 'Only you and the DM can see these. Your sheet stays as it is until the DM accepts.'}</p>
		<ul class="grid">
			{#each data.requests as r (r.id)}
				<li>
					<a class="card pc" href="/characters/{r.id}">
						<span class="name">{r.name}: {r.title}</span>
						{#if data.dm && r.state === 'submitted'}<span class="mut">{r.owner ?? 'A removed player'} sent it {r.sent}</span>{/if}
						<span class="status">
							{#if data.dm && r.state !== 'submitted'}
								<span class="warn">Its player was removed. Discard it to give the character to someone else</span>
							{:else if data.dm}
								{#if r.problems}<span class="bad">{count(r.problems, 'rule problem')}</span>{/if}
								{#if r.toSettle}<span class="warn">{r.toSettle} still open</span>{/if}
								{#if !r.problems && !r.toSettle}<span class="good">Ready to accept</span>{/if}
							{:else if r.state === 'submitted'}
								<span class="good">The DM is looking at it</span>
							{:else if r.state === 'returned'}
								<span class="warn">The DM returned it with a note</span>
							{:else}
								<span class="mut">Not sent yet</span>
							{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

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
	<p class="card mut empty">{!data.dm ? 'Nobody\'s character is accepted yet. Each one appears here once the DM accepts it.' : data.drafts.length ? 'No characters yet. Accept a draft and it appears here.' : 'No characters yet. The README explains how to import them.'}</p>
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

	.start { display: grid; gap: 12px; margin-bottom: 32px; }
	.start p { margin: 0; }
	.top { display: flex; gap: 12px; justify-content: space-between; align-items: center; }
	ol, .without { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
	ol li { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; min-height: 32px; color: var(--mut); }
	.now { color: var(--ink); font-weight: 500; }
	.dot { flex: none; display: grid; place-content: center; width: 24px; height: 24px; border: 1px solid var(--line); border-radius: 50%; font-size: var(--small); }
	.done .dot { color: var(--acc); border-color: var(--acc); }
	.now .dot { border: 7px solid var(--acc); }
	.hear { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	.without li, .without form { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
	.without strong { flex: 0 1 200px; overflow-wrap: anywhere; }
	.without select { width: auto; }
	@media (max-width: 600px) { ol li a { margin-left: 36px; } }
</style>
