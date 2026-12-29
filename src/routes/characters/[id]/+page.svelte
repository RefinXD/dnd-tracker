<script lang="ts">
	import { ABILITIES, ABILITY_NAMES } from '#lib/rules/data.ts';
	import { enhance } from '$app/forms';
	import Mark, { PROFICIENCY, type Proficiency } from '#lib/characters/Mark.svelte';
	import DraftTips from '#lib/characters/DraftTips.svelte';
	import SettleForm from '#lib/characters/SettleForm.svelte';
	import SpellLink from '#lib/library/SpellLink.svelte';
	import SpellPanel from '#lib/library/SpellPanel.svelte';
	let { data, form } = $props();

	const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
	const ordinal = (n: number) => (n === 0 ? 'Cantrips' : `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'} level`);
	const skillName = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
	const methodName: Record<string, string> = { 'point-buy': 'point buy', 'standard-array': 'standard array', rolled: 'rolled', manual: 'set by DM' };

	const players = $derived(data.pending ? [] : data.people.filter((p) => p.role === 'player'));
	/** The player's form shows its own messages, next to its buttons. */
	const filling = $derived(!data.pending && !data.dm && data.draft?.holder === 'player');
	const skillMark = (k: { proficient: boolean; expertise: boolean; half: boolean }): Proficiency => (k.expertise ? 'expert' : k.proficient ? 'full' : k.half ? 'half' : 'none');
	/** The marks this sheet uses, for the key above the skills. */
	const marks = $derived.by(() => {
		const used = data.pending ? [] : Object.values(data.sheet.skills).map(skillMark);
		return (['none', 'half', 'full', 'expert'] as const).filter((m) => used.includes(m));
	});
	const acSource = $derived.by(() => {
		if (data.pending) return '';
		if (!data.sheet.acConfirmed) return 'Armor class is calculated. The DM still has to confirm it.';
		if (!data.draft) return 'Armor class is confirmed by the DM.';
		return data.draft.changes?.numbers.some((n) => n.label === 'Armor class') ? 'Armor class is calculated from the new choices.' : `Armor class is from ${data.importedFrom}.`;
	});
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
		<div class="lvl"><span class="mut small">Level</span><b class="figure">{s.level}</b></div>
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
		{#if data.draft.sections.length}<DraftTips hidden={data.tipsHidden} spells={data.draft.sections.some((x) => x.fields.some((f) => f.kind !== 'number' && f.options.some((o) => o.level !== undefined)))} />{/if}
		{#key data.draft.version}
			<SettleForm sections={data.draft.sections} note={data.draft.playerNote} result={form} />
		{/key}
	{/if}

	<section class="scores" aria-labelledby="abilities">
		<h2 id="abilities">Abilities</h2>
		<p class="mut small">Scores by {methodName[data.abilityMethod]}{data.bonusesIncluded ? ', background bonuses included' : ''}</p>
		<ul class="abil">
			{#each ABILITIES as a (a)}
				<li>
					<h3>{ABILITY_NAMES[a]}</h3>
					<b class="mod">{sign(s.mods[a])}</b>
					<span class="mut">Score <b>{s.scores[a]}</b></span>
					<span class={['save', { on: s.saves[a].proficient }]}><Mark is={s.saves[a].proficient ? 'full' : 'none'} />Save {sign(s.saves[a].bonus)}</span>
				</li>
			{/each}
		</ul>
	</section>

	<section class="card vitals" aria-label="Main numbers">
		<dl class="main">
			<div><dt>Armor class</dt><dd class="figure">{s.ac}</dd></div>
			<div><dt>Hit points</dt><dd class="figure">{s.hp}</dd></div>
			<div><dt>Initiative</dt><dd class="figure">{sign(s.initiative)}</dd></div>
			{#if s.speed !== undefined}<div><dt>Speed in feet</dt><dd class="figure">{s.speed}</dd></div>{/if}
			<div><dt>Proficiency</dt><dd class="figure">{sign(s.proficiency)}</dd></div>
		</dl>
		<dl class="passive">
			<div><dt>Passive Perception</dt><dd>{s.passive.perception}</dd></div>
			<div><dt>Passive Insight</dt><dd>{s.passive.insight}</dd></div>
			<div><dt>Passive Investigation</dt><dd>{s.passive.investigation}</dd></div>
		</dl>
		<p class="mut small">{acSource}</p>
	</section>

	<div class="cols">
		<section>
			<h2>Skills</h2>
			<p class="key mut small">{#each marks as m (m)}<span><Mark is={m} label={false} />{PROFICIENCY[m]}</span>{/each}</p>
			<ul class="skills">
				{#each Object.entries(s.skills) as [name, k] (name)}
					<li><Mark is={skillMark(k)} /><span>{skillName(name)} <span class="mut small">{k.ability}</span></span><b>{sign(k.bonus)}</b></li>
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
							<span class="mut small">{ch.from}</span>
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
				<dl class="options">{#each data.options as o (o.label)}<dt>{o.label}</dt><dd>{o.names.join(', ')}</dd>{/each}</dl>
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
				<dl class="card slots">
					{#each s.slots.slots as n, i}
						<div><dt>{ordinal(i + 1)}</dt><dd class="figure">{n}</dd></div>
					{/each}
					{#if s.slots.pact}
						<div><dt>Pact, {ordinal(s.slots.pact.level).toLowerCase()}</dt><dd class="figure">{s.slots.pact.count}</dd></div>
					{/if}
				</dl>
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

<SpellPanel />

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

{#snippet spells(all: { id: string; name: string; level: number; note: string; school?: string; concentration: boolean; ritual: boolean }[])}
	{#each byLevel(all) as [lvl, list]}
		<h3>{ordinal(lvl)}</h3>
		<ul class="spells">
			{#each list as sp}
				<li>
					<SpellLink id={sp.id} name={sp.name} />
					<span class="mut small">{[sp.school, sp.concentration && 'concentration', sp.ritual && 'ritual', sp.note].filter(Boolean).join(' · ')}</span>
				</li>
			{/each}
		</ul>
	{/each}
{/snippet}

<style>
	h2 { margin: 32px 0 4px; }
	h3 { margin: 16px 0 4px; }
	.head { display: flex; gap: 16px; justify-content: space-between; align-items: center; }
	.head p { margin-top: 4px; }
	.lvl { flex: none; display: grid; justify-items: center; padding: 8px 20px; border: 1px solid var(--rule); border-radius: 12px; }

	[role='status'], [role='alert'] { margin-top: 16px; }
	.review { display: grid; gap: 12px; margin-top: 16px; }
	.review h2 { margin: 0; }
	.review ul { margin: 0; padding-left: 20px; display: grid; gap: 8px; }
	.issues { border-color: var(--bad); }
	.issues h2 { color: var(--bad); }
	.settle { border-color: var(--warn); }
	.settle h2 { color: var(--warn); }
	table { border-collapse: collapse; width: 100%; }
	th, td { text-align: left; vertical-align: top; padding: 8px 16px 8px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
	thead th { color: var(--mut); font-size: var(--small); font-weight: 500; }
	tbody th { width: 34%; font-weight: 400; }
	tbody td { width: 33%; }
	tbody tr:last-child > * { border-bottom: 0; }
	.row { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
	.row label { flex: 0 1 340px; }
	.inline { display: inline; }
	summary { cursor: pointer; color: var(--mut); width: fit-content; }
	details[open] form { margin-top: 8px; }
	.link, .link:hover { display: inline; height: auto; border: 0; padding: 0; background: none; color: var(--mut); text-decoration: underline; }

	/* A double rule, as at the top of a ledger page */
	.abil { list-style: none; margin: 12px 0 0; padding: 0; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); border-top: 4px double var(--rule); border-bottom: 1px solid var(--line); }
	.abil li { display: grid; justify-items: center; gap: 4px; padding: 16px 8px; border-left: 1px solid var(--line); }
	.abil li:first-child { border-left: 0; }
	.abil h3 { margin: 0; }
	.mod { font-family: var(--serif); font-weight: 500; font-size: 40px; line-height: 1.1; }
	.abil span b { color: var(--ink); }
	.save { display: flex; gap: 8px; align-items: center; font-size: var(--small); color: var(--mut); }
	.save.on { color: var(--acc); }

	.vitals { display: grid; gap: 16px; margin-top: 16px; }
	dl { margin: 0; }
	dt { color: var(--mut); font-size: var(--small); }
	dd { margin: 0; }
	.main { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(88px, 1fr)); }
	.passive { display: flex; flex-wrap: wrap; gap: 4px 32px; padding-top: 16px; border-top: 1px solid var(--line); }
	.passive div { display: flex; gap: 8px; align-items: baseline; }
	.passive dd { font-weight: 500; }

	.cols { display: grid; gap: 0 48px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); }
	.key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-bottom: 8px; }
	.key span { display: flex; gap: 8px; align-items: center; }
	.skills, .plain, .spells { list-style: none; padding: 0; margin: 0; }
	.skills li { display: grid; grid-template-columns: 12px 1fr auto; gap: 12px; align-items: center; min-height: 36px; border-bottom: 1px solid var(--line); }
	.plain { display: grid; gap: 8px; margin-top: 8px; }
	.plain li { padding: 12px 16px; }
	.options { margin-top: 8px; }
	.options dd { margin-bottom: 12px; }
	.spells li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; align-items: baseline; padding: 4px 0; border-bottom: 1px solid var(--line); }
	.slots { display: flex; flex-wrap: wrap; gap: 16px 40px; margin-top: 8px; }
	.pre { white-space: pre-wrap; }
	.pre + .pre { margin-top: 16px; }

	@media (max-width: 700px) {
		.abil { grid-template-columns: repeat(3, minmax(0, 1fr)); }
		.abil li:nth-child(4) { border-left: 0; }
		.abil li:nth-child(n + 4) { border-top: 1px solid var(--line); }
	}
</style>
