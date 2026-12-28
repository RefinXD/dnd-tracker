<script lang="ts">
	import { ABILITIES, ABILITY_NAMES } from '#lib/rules/data.ts';
	let { data } = $props();

	const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
	const ordinal = (n: number) => (n === 0 ? 'Cantrips' : `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'} level`);
	const skillName = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
	const methodName: Record<string, string> = { 'point-buy': 'point buy', 'standard-array': 'standard array', rolled: 'rolled', manual: 'set by DM' };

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
	<section class="head">
		<div>
			<h1>{data.name} {#if data.isSample}<span class="tag">Sample</span>{/if}</h1>
			<p class="mut">
				{data.subrace ?? data.race} · {data.background} ·
				{#each data.classes as c, i}{i ? ' / ' : ''}{c.name} {c.level}{c.subclass ? ` (${c.subclass})` : ''}{/each}
			</p>
		</div>
		<div class="lvl"><span>Level</span><b>{s.level}</b></div>
	</section>

	{#if data.issues.length}
		<section class="card issues" aria-label="Rule problems">
			<h2>Rule problems</h2>
			<ul>
				{#each data.issues as i}
					<li class={{ warn: i.severity === 'warning' }}>{i.message}</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section class="top">
		<div class="card big">
			<span class="mut">Armor class</span><b>{s.ac}</b>
			<small class="mut">{s.acConfirmed ? 'confirmed by DM' : `calculated hint, DM to confirm`}</small>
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
			<p class="mut small">Scores by {methodName[data.abilityMethod]}{data.customOrigin ? ', custom origin' : ''}.</p>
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
						<span class="dot" aria-label={k.expertise ? 'expertise' : k.proficient ? 'proficient' : 'not proficient'}>{k.expertise ? '◆' : k.proficient ? '●' : '○'}</span>
						<span>{skillName(name)} <small class="mut">{k.ability}</small></span>
						<b>{sign(k.bonus)}</b>
					</li>
				{/each}
			</ul>
		</section>

		<section>
			<h2>Level choices</h2>
			{#if data.choices.length === 0}
				<p class="mut">None yet. The first ability score increase or feat comes at level 4.</p>
			{:else}
				<ul class="plain">
					{#each data.choices as ch}
						<li class="card">
							<small class="mut">{ch.at}</small>
							{#if ch.what}
								<div>
									<b>{ch.what.name}</b>
									{#if ch.what.wikidotUrl}<a href={ch.what.wikidotUrl} target="_blank" rel="noreferrer">rules ↗</a>{/if}
									{#if ch.increase}<span class="mut"> · {ch.increase}</span>{/if}
								</div>
								{#if ch.what.summary}<p class="mut small">{ch.what.summary}</p>{/if}
							{:else}
								<div><b>Ability score increase</b> <span class="mut">· {ch.increase}</span></div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			{#each data.spellsByClass as cast}
				<h2>{cast.className} spells</h2>
				<p class="mut small">
					{cast.abilityName} · save DC <b>{cast.saveDc}</b> · attack <b>{sign(cast.attack)}</b> · up to {ordinal(cast.maxSpellLevel).toLowerCase()}
				</p>
				{#each byLevel(cast.spells) as [lvl, list]}
					<h3>{ordinal(lvl)}</h3>
					<ul class="spells">
						{#each list as sp}
							<li>
								<span>
									{#if sp.wikidotUrl}<a href={sp.wikidotUrl} target="_blank" rel="noreferrer">{sp.name}</a>{:else}{sp.name}{/if}
									{#if sp.concentration}<span class="tag">C</span>{/if}
									{#if sp.ritual}<span class="tag">R</span>{/if}
								</span>
								<small class="mut">{sp.school ?? ''}{lvl > 0 && !sp.prepared ? ' · not prepared' : ''}</small>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="mut">No spells chosen yet.</p>
				{/each}
			{/each}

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
{/if}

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
	.issues { margin-top: 18px; border-color: var(--bad); }
	.issues h2 { margin: 0 0 6px; font-size: 18px; color: var(--bad); }
	.issues ul { margin: 0; padding-left: 20px; }
	.issues li.warn { color: var(--warn); }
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
