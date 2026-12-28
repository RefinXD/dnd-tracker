<script lang="ts">
	import { ABILITIES, ABILITY_NAMES } from '#lib/rules/data.ts';
	import { enhance } from '$app/forms';
	import SettleForm from '#lib/characters/SettleForm.svelte';
	let { data, form } = $props();

	const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
	const ordinal = (n: number) => (n === 0 ? 'Cantrips' : `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'} level`);
	const skillName = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
	const methodName: Record<string, string> = { 'point-buy': 'point buy', 'standard-array': 'standard array', rolled: 'rolled', manual: 'set by DM' };

	const players = $derived(data.pending ? [] : data.people.filter((p) => p.role === 'player'));
	/** The player's form shows its own messages, next to its buttons. */
	const filling = $derived(!data.pending && !data.dm && data.draft?.holder === 'player');
	const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

	function byLevel<T extends { level: number }>(list: T[]) {
		const m = new Map<number, T[]>();
		for (const s of list) m.set(s.level, [...(m.get(s.level) ?? []), s]);
		return [...m.entries()].sort((a, b) => a[0] - b[0]);
	}
</script>

<svelte:head><title>{data.name} · Party ledger</title></svelte:head>

<a href="/" class="back">← The party</a>

{#if data.pending}
	<h1>{data.name}</h1>
	<p class="card mut">This character is waiting for the DM to approve level 1.</p>
{:else}
	{const s = $derived(data.sheet)}
	{const r = $derived(data.review)}
	<section class="head">
		<div>
			<h1>{data.name} {#if data.isSample}<span class="tag">Sample</span>{/if}</h1>
			<p class="mut">
				{data.species} · {data.background} ·
				{#each data.classes as c, i}{i ? ' / ' : ''}{c.name} {c.level}{c.subclass ? ` (${c.subclass})` : ''}{/each}
			</p>
			{#if !data.isSample && !data.draft}<p class="mut">{data.owner ? `Played by ${data.owner}` : 'No player yet'}</p>{/if}
		</div>
		<div class="lvl"><span>Level</span><b>{s.level}</b></div>
	</section>

	{#if !filling && form && 'problem' in form}<p class="bad" role="alert">{form.problem}</p>{/if}
	{#if !filling && form && 'done' in form}<p class="card" role="status">{form.done}</p>{/if}

	{#if data.draft}
		{const d = $derived(data.draft)}
		<section class="card review" aria-labelledby="draft">
			<h2 id="draft">Draft from {data.importedFrom}</h2>
			{#if data.dm && d.holder === 'player'}
				<p>{d.state === 'returned' ? `You returned it to ${data.owner}.` : `${data.owner} is filling in what's open.`} You can accept it once they send it back.</p>
				{#if d.dmNote}<p class="pre"><b>Your note:</b> {d.dmNote}</p>{/if}
				<form method="POST" action="?/takeBack" {@attach enhance()}><button>Take it back</button></form>
			{:else if data.dm}
				<p>{d.state === 'submitted' ? `${data.owner ?? 'A player who was removed'} sent it to you.` : 'Only you can see this character until you send it to a player or accept it.'}</p>
				{#if d.playerNote}<p class="pre"><b>Player's note:</b> {d.playerNote}</p>{/if}
				{#if d.state === 'submitted' && data.owner}
					<form method="POST" action="?/return" class="row" {@attach enhance()}>
						<label>Return it, with a note<input name="note" maxlength="1000" required /></label>
						<button>Return to {data.owner}</button>
					</form>
				{:else if players.length}
					<form method="POST" action="?/send" class="row" {@attach enhance()}>
						<label>Let the player fill in what's open
							<select name="owner" required>
								<option value="">Pick a player</option>
								{#each players as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
							</select>
						</label>
						<button class={{ primary: r.toSettle.length }}>Send to player</button>
					</form>
				{:else}
					<p><a href="/admin">Invite a player</a> to let them fill in what's open.</p>
				{/if}
				{#if r.canAccept}
					<form method="POST" action="?/accept" class="row" {@attach enhance()}>
						<input type="hidden" name="version" value={d.version} />
						{@render player(d.state === 'submitted' ? 'Accept it, played by' : 'Or accept it as it is, played by')}
						<button class={{ primary: d.state === 'submitted' || !r.toSettle.length }}>Accept</button>
					</form>
					{#if r.toSettle.length}<p class="mut small">If you accept it now, what's left to settle stays listed, and can only be filled in once the character builder is there.</p>{/if}
				{:else}
					<p>Before you accept it, resolve or allow {[r.differences.length && counted(r.differences.length, 'difference'), r.problems.length && counted(r.problems.length, 'rule problem')].filter(Boolean).join(' and ')}.</p>
				{/if}
			{:else if d.holder === 'player'}
				{#if d.dmNote}<p class="pre"><b>The DM returned it:</b> {d.dmNote}</p>{/if}
				<p>{d.sections.length ? "Fill in what's open below, then send it to the DM. You can save and come back later." : 'Nothing is open. Check the sheet, then send it to the DM.'}</p>
				<p class="mut small">Only you and the DM can see this character until it's accepted. If something else is wrong, say so in your note.</p>
			{:else}
				<p>The DM is reviewing it. You can change it again only if the DM returns it.</p>
				{#if d.playerNote}<p class="pre"><b>Your note:</b> {d.playerNote}</p>{/if}
			{/if}
		</section>

		{#if d.changes && (d.changes.choices.length || d.changes.numbers.length)}
			<section class="card review" aria-labelledby="changes">
				<h2 id="changes">{data.dm ? 'What the player changed' : 'What you changed'}</h2>
				{#each [['Choice', d.changes.choices], ['Number', d.changes.numbers]] as const as [title, list] (title)}
					{#if list.length}
						<table>
							<thead><tr><th>{title}</th><th>Before</th><th>After</th></tr></thead>
							<tbody>{#each list as c (c.label)}<tr><th scope="row">{c.label}</th><td>{c.before || '–'}</td><td>{c.after || '–'}</td></tr>{/each}</tbody>
						</table>
					{/if}
				{/each}
			</section>
		{/if}
	{/if}

	{@render issues('Different from ' + data.importedFrom, r.differences)}
	{@render issues('Rule problems', r.problems)}

	{#if r.toSettle.length}
		<section class="card review settle" aria-labelledby="settle">
			<h2 id="settle">To settle</h2>
			<ul>{#each r.toSettle as t}<li>{t}</li>{/each}</ul>
		</section>
	{/if}
	{#if r.warnings.length || r.allowed.length}
		<section class="card review" aria-labelledby="notes">
			<h2 id="notes">Notes on the rules</h2>
			<ul>
				{#each r.warnings as i}<li>{i.message}</li>{/each}
				{#each r.allowed as i (i.code + i.message)}
					<li>
						{i.message} <b>Allowed:</b> {i.allowed}
						{#if data.dm}
							<form method="POST" action="?/disallow" class="inline" {@attach enhance()}>
								<input type="hidden" name="code" value={i.code} /><input type="hidden" name="message" value={i.message} />
								<button class="link">Undo</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if data.draft && filling}
		{#key data.draft.version}
			<SettleForm sections={data.draft.sections} note={data.draft.playerNote} result={form} />
		{/key}
	{/if}

	<section class="top">
		<div class="card big">
			<span class="mut">Armor class</span><b>{s.ac}</b>
			<small class="mut">{s.acConfirmed ? (data.draft ? (data.draft.changes?.numbers.some((n) => n.label === 'Armor class') ? 'calculated' : `from ${data.importedFrom}`) : 'confirmed by DM') : `calculated hint, DM to confirm`}</small>
		</div>
		<div class="card big"><span class="mut">Hit points</span><b>{s.hp}</b><small class="mut">maximum</small></div>
		<div class="card big"><span class="mut">Initiative</span><b>{sign(s.initiative)}</b></div>
		{#if s.speed !== undefined}<div class="card big"><span class="mut">Speed</span><b>{s.speed}</b><small class="mut">feet</small></div>{/if}
		<div class="card big"><span class="mut">Proficiency</span><b>{sign(s.proficiency)}</b></div>
		<div class="card big"><span class="mut">Passive Perception</span><b>{s.passive.perception}</b></div>
		<div class="card big"><span class="mut">Passive Insight</span><b>{s.passive.insight}</b></div>
		<div class="card big"><span class="mut">Passive Investigation</span><b>{s.passive.investigation}</b></div>
	</section>

	<div class="cols">
		<section>
			<h2>Abilities</h2>
			<p class="mut small">Scores by {methodName[data.abilityMethod]}{data.bonusesIncluded ? ', background bonuses included' : ''}.</p>
			<div class="abil">
				{#each ABILITIES as a}
					<div class="card ab">
						<span class="mut">{ABILITY_NAMES[a]}</span>
						<b>{sign(s.mods[a])}</b>
						<span>{s.scores[a]}</span>
						<span class={['save', { prof: s.saves[a].proficient }]}>Save {sign(s.saves[a].bonus)}</span>
					</div>
				{/each}
			</div>

			<h2>Skills</h2>
			<ul class="skills">
				{#each Object.entries(s.skills) as [name, k]}
					<li class={{ prof: k.proficient }}>
						<span class="dot" aria-label={k.expertise ? 'expertise' : k.proficient ? 'proficient' : k.half ? 'half proficiency' : 'not proficient'}>{k.expertise ? '◆' : k.proficient ? '●' : k.half ? '◐' : '○'}</span>
						<span>{skillName(name)} <small class="mut">{k.ability}</small></span>
						<b>{sign(k.bonus)}</b>
					</li>
				{/each}
			</ul>
		</section>

		<section>
			<h2>Feats</h2>
			{#if data.feats.length === 0}
				<p class="mut">None yet.</p>
			{:else}
				<ul class="plain">
					{#each data.feats as ch}
						<li class="card">
							<small class="mut">{ch.from}</small>
							<div>
								<b>{ch.name}</b>
								{#if ch.wikidotUrl}<a href={ch.wikidotUrl} target="_blank" rel="noreferrer">rules ↗</a>{/if}
								{#if ch.increase}<span class="mut"> · {ch.increase}</span>{/if}
							</div>
							{#if ch.summary}<p class="mut small">{ch.summary}</p>{/if}
						</li>
					{/each}
				</ul>
			{/if}

			{#if data.options.length}
				<h2>Class options</h2>
				<dl>{#each data.options as o (o.label)}<dt>{o.label}</dt><dd>{o.names.join(', ')}</dd>{/each}</dl>
			{/if}

			{#each data.spellsByClass as cast}
				<h2>{cast.className} spells</h2>
				<p class="mut small">
					{cast.abilityName} · save DC <b>{cast.saveDc}</b> · attack <b>{sign(cast.attack)}</b> · up to {ordinal(cast.maxSpellLevel).toLowerCase()}
				</p>
				{#if cast.spells.length}{@render spells(cast.spells)}{:else}<p class="mut">No spells chosen yet.</p>{/if}
			{/each}

			{#if data.otherSpells.length}
				<h2>{data.spellsByClass.length ? 'Other spells' : 'Spells'}</h2>
				{@render spells(data.otherSpells)}
			{/if}

			{#if s.slots.slots.length || s.slots.pact}
				<h2>Spell slots</h2>
				<div class="slots">
					{#each s.slots.slots as n, i}
						<div class="card slot"><span class="mut">{ordinal(i + 1)}</span><b>{n}</b></div>
					{/each}
					{#if s.slots.pact}
						<div class="card slot"><span class="mut">Pact ({ordinal(s.slots.pact.level).toLowerCase()})</span><b>{s.slots.pact.count}</b></div>
					{/if}
				</div>
			{/if}

			{#if data.equipment || data.notes}
				<h2>Equipment and notes</h2>
				{#if data.equipment}<p class="pre">{data.equipment}</p>{/if}
				{#if data.notes}<p class="pre mut">{data.notes}</p>{/if}
			{/if}
		</section>
	</div>

	{#if data.dm && !data.draft && !data.isSample}
		<section>
			<h2>Player</h2>
			<form method="POST" action="?/owner" class="row" {@attach enhance()}>
				{@render player('Played by')}
				<button>Save</button>
			</form>
		</section>
	{/if}
{/if}

{#snippet player(label: string)}
	{#if !data.pending}
		<label>{label}
			<select name="owner">
				<option value="">No player yet</option>
				{#each data.people as p (p.id)}<option value={p.id} selected={p.id === data.ownerId}>{p.name}</option>{/each}
			</select>
		</label>
	{/if}
{/snippet}

{#snippet issues(title: string, list: { code: string; message: string }[])}
	{#if list.length}
		<section class="card review issues">
			<h2>{title}</h2>
			<ul>
				{#each list as i (i.code + i.message)}
					<li>
						{i.message}
						{#if !data.pending && data.dm}
							<details>
								<summary>Allow, because…</summary>
								<form method="POST" action="?/allow" class="row" {@attach enhance()}>
									<input type="hidden" name="code" value={i.code} /><input type="hidden" name="message" value={i.message} />
									<label>Reason<input name="reason" maxlength="300" required /></label>
									<button>Allow</button>
								</form>
							</details>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

{#snippet spells(all: { id: string; name: string; level: number; note: string; school?: string; concentration: boolean; ritual: boolean; wikidotUrl: string | null }[])}
	{#each byLevel(all) as [lvl, list]}
		<h3>{ordinal(lvl)}</h3>
		<ul class="spells">
			{#each list as sp}
				<li>
					<span>
						<a href={sp.wikidotUrl ?? `/library/${sp.id}`} target={sp.wikidotUrl ? '_blank' : undefined} rel="noreferrer">{sp.name}</a>
						{#if sp.concentration}<span class="tag" title="Concentration">C</span>{/if}
						{#if sp.ritual}<span class="tag" title="Ritual">R</span>{/if}
					</span>
					<small class="mut">{[sp.school, sp.note].filter(Boolean).join(' · ')}</small>
				</li>
			{/each}
		</ul>
	{/each}
{/snippet}

<style>
	.back { display: inline-block; margin-bottom: 14px; color: var(--mut); text-decoration: none; }
	h1 { font-size: clamp(30px, 5vw, 46px); }
	h2 { font-size: 22px; margin: 26px 0 8px; }
	h3 { font-family: inherit; font-size: 15px; color: var(--mut); margin: 12px 0 4px; }
	.small { font-size: 15px; margin: 0 0 10px; }
	.head { display: flex; gap: 16px; justify-content: space-between; align-items: end; }
	.head p { margin: 6px 0 0; }
	.lvl { text-align: center; border: 2px solid var(--red); border-radius: 14px; padding: 4px 18px; }
	.lvl span { display: block; font-size: 14px; color: var(--mut); }
	.lvl b { font-family: Cinzel, Georgia, serif; font-size: 36px; }
	.review { display: grid; gap: 10px; margin-top: 18px; }
	.review h2 { margin: 0; font-size: 18px; }
	.review p { margin: 0; }
	.review ul { margin: 0; padding-left: 20px; display: grid; gap: 6px; }
	.issues { border-color: var(--bad); }
	.issues h2, .bad { color: var(--bad); }
	.settle { border-color: var(--warn); }
	.settle h2 { color: var(--warn); }
	table { border-collapse: collapse; width: 100%; }
	th, td { text-align: left; vertical-align: top; padding: 5px 14px 5px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
	thead th { color: var(--mut); font-size: 15px; }
	tbody th { width: 34%; font-weight: 400; }
	tbody td { width: 33%; }
	.row { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
	.row label { display: grid; gap: 4px; flex: 0 1 340px; }
	.inline { display: inline; }
	summary { cursor: pointer; color: var(--mut); width: fit-content; }
	details[open] form { margin-top: 8px; }
	input, select { font: inherit; padding: 8px 10px; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 10px; }
	button { font: inherit; cursor: pointer; border-radius: 10px; padding: 7px 16px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); }
	.primary { background: var(--acc); border-color: var(--acc); color: var(--bg); font-weight: 700; }
	.link { border: 0; padding: 0; background: none; color: var(--mut); text-decoration: underline; }
	dl { display: grid; gap: 2px; margin: 0; }
	dt { color: var(--mut); font-size: 15px; }
	dd { margin: 0 0 8px; }
	.top { display: grid; gap: 10px; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); margin-top: 20px; }
	.big { display: grid; gap: 2px; padding: 12px 14px; }
	.big span { font-size: 14px; }
	.big b { font-family: Cinzel, Georgia, serif; font-size: 30px; line-height: 1.1; }
	.big small { font-size: 13px; }
	.cols { display: grid; gap: 8px 32px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); }
	.abil { display: grid; gap: 8px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
	.ab { display: grid; justify-items: center; gap: 0; padding: 10px; text-align: center; }
	.ab span:first-child { font-size: 13px; }
	.ab b { font-family: Cinzel, Georgia, serif; font-size: 26px; }
	.save { font-size: 14px; color: var(--mut); }
	.save.prof { color: var(--acc); font-weight: 700; }
	.skills, .plain, .spells { list-style: none; padding: 0; margin: 0; }
	.skills li { display: grid; grid-template-columns: 22px 1fr auto; gap: 6px; padding: 5px 0; border-bottom: 1px solid var(--line); }
	.skills li.prof .dot { color: var(--acc); }
	.plain { display: grid; gap: 8px; }
	.plain li { padding: 10px 14px; }
	.spells li { display: flex; justify-content: space-between; gap: 10px; padding: 5px 0; border-bottom: 1px solid var(--line); }
	.slots { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); }
	.slot { display: grid; padding: 8px 12px; }
	.slot span { font-size: 13px; }
	.slot b { font-size: 22px; }
	.pre { white-space: pre-wrap; }
	@media (max-width: 600px) { .head { flex-direction: column; align-items: start; } }
</style>
