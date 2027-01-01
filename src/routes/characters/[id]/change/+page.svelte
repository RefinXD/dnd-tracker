<script lang="ts">
	// Level up or change a character. Rules, options and numbers follow each choice right away, in the browser. A player's work
	// is saved by itself and then sent to the DM. The DM applies their own changes at once. Swapping spells or masteries, for
	// either of them, shows only those and has a button to save.
	import { onMount, tick } from 'svelte';
	import { deserialize } from '$app/forms';
	import { beforeNavigate, goto } from '$app/navigation';
	import { AutoSave, type Answer, type SaveState } from '#lib/builder/autosave.ts';
	import type { Field, Section } from '#lib/builder/choices.ts';
	import { addLevel } from '#lib/builder/edits.ts';
	import { makeContent } from '#lib/builder/options.ts';
	import { swapBetween, swapFields, swapText, swapTitle } from '#lib/builder/swaps.ts';
	import ChangesTable from '#lib/characters/builder/ChangesTable.svelte';
	import NumbersBar from '#lib/characters/builder/NumbersBar.svelte';
	import SectionCard from '#lib/characters/builder/SectionCard.svelte';
	import { Work, emptyRoll, fieldId, type Point } from '#lib/characters/builder/work.svelte.ts';
	import SpellPanel from '#lib/library/SpellPanel.svelte';
	import { CLASSES, totalLevel } from '#lib/rules/index.ts';
	import type { Build } from '#lib/rules/types.ts';

	let { data } = $props();

	// The page works on its own copy. What it starts from doesn't change while it's open.
	// svelte-ignore state_referenced_locally
	const start = data;
	const { base } = start;
	const before = totalLevel(base);
	/** A level-up, started now or earlier: what is new comes first, and the rest folds away. */
	const leveling = before < 20 && (start.proposed ? totalLevel(start.proposed) > before : start.level);
	const only = base.classes.length === 1 ? base.classes[0].classId : undefined;

	const auto = new AutoSave<{ build: Build; note: string }>({
		version: start.version,
		send: async ({ build, note }, version): Promise<Answer> => {
			const result = await post('save', { build: JSON.stringify(build), note, version });
			if (result.ok) return { ok: true, version: String(result.version) };
			return { ok: false, message: result.message, again: result.again };
		},
		show: (s) => (save = s)
	});
	let save = $state.raw<SaveState | null>(null);
	const changed = () => {
		asking = false;
		problem = '';
		if (!start.dm && !start.swapping) auto.change({ build: work.now, note: work.note });
	};
	const work = new Work({ base, now: start.proposed ?? (leveling && only ? addLevel(base, only) : base), content: makeContent(start.entries), items: start.items, changed });
	work.note = start.playerNote;

	/** When swapping, only the fields for that, and what is wrong in them. */
	const fields = start.swapping ? swapFields(base) : null;
	const sections = $derived(!fields ? work.view.sections : work.view.sections.map((s) => ({ ...s, help: undefined, fields: s.fields.filter((f) => fields.includes(f.name)) })).filter((s) => s.fields.length));
	const mine = (p: Point) => !fields || fields.includes(p.field ?? '');
	const open = $derived(work.points.open.filter(mine));
	const broken = $derived(work.points.broken.filter(mine));
	const changes = $derived(work.changes);
	const different = $derived(changes.choices.length > 0 || changes.numbers.length > 0);
	/** Set when this is all that changes. Then it's saved without the DM's approval. */
	const swap = $derived(leveling ? null : swapBetween(base, work.now, work.content.lookup));

	// ---- What comes first in a level-up

	/** Once a choice is among the first ones it stays there, so that nothing jumps away when it's filled in. */
	const important = new Set<string>();
	const isImportant = (f: Field) => {
		if (!f.name.startsWith('level.') && (f.fresh || emptyRoll(f))) important.add(f.name);
		if (f.issues.some((i) => !i.allowed && i.severity !== 'warning')) important.add(f.name);
		return important.has(f.name);
	};
	const groups = $derived.by((): { first: Section[]; rest: Section[] } => {
		if (!leveling) return { first: sections, rest: [] };
		const first = sections.filter((s) => s.fields.filter(isImportant).length);
		return { first, rest: sections.filter((s) => !first.includes(s)) };
	});
	const fresh = $derived(sections.flatMap((s) => s.fields).filter((f) => f.fresh && !f.name.startsWith('level.')));
	const chosen = $derived(fresh.filter((f) => !f.issues.some((i) => i.missing) && !emptyRoll(f)).length);

	/** The class that got the new level, as long as it is one level. */
	const grown = $derived(work.level === before + 1 ? work.now.classes.find((c) => c.level > (base.classes.find((x) => x.classId === c.classId)?.level ?? 0))?.classId : undefined);
	const picking = $derived(leveling && (work.level === before || !!grown));
	const others = $derived(Object.keys(CLASSES).filter((id) => !(leveling ? base : work.now).classes.some((c) => c.classId === id)));

	// ---- Saving and sending

	/** Whether the server has a request with this work. */
	const stored = () => !!start.proposed || auto.version !== start.version;

	const ENDED = 'Your session has ended. Sign in in another tab, then come back here.';
	type Result = { ok: true; version?: unknown; to?: string } | { ok: false; message: string; again?: boolean };
	/** Throws without a connection. */
	async function post(action: 'save' | 'send' | 'discard' | 'apply' | 'swap', values: Record<string, string>): Promise<Result> {
		const body = new FormData();
		for (const [name, value] of Object.entries(values)) body.append(name, value);
		const res = await fetch(`?/${action}`, { method: 'POST', body, redirect: 'manual', headers: { accept: 'application/json', 'x-sveltekit-action': 'true' } });
		if (res.type === 'opaqueredirect') return { ok: false, message: ENDED, again: true };
		if (res.status >= 500) throw new Error('the server has a problem');
		const result = deserialize(await res.text());
		if (result.type === 'redirect') return result.location.startsWith('/login') ? { ok: false, message: ENDED, again: true } : { ok: true, to: result.location };
		if (result.type === 'success') return { ok: true, version: result.data?.version };
		if (result.type === 'failure') return { ok: false, message: String(result.data?.message ?? 'That didn’t work. Reload the page.') };
		if ((result.status ?? 500) >= 500) throw new Error('the server has a problem');
		return { ok: false, message: 'This character can’t be changed here any more. Go back to the party.' };
	}

	let busy = $state(false);
	let problem = $state('');
	let asking = $state(false); // whether to send it with open points
	let leaving = false;

	/** Sends, discards, applies or swaps, and goes back to the sheet. */
	async function finish(action: 'send' | 'discard' | 'apply' | 'swap', values: () => Record<string, string>, ready: () => Promise<boolean>) {
		if (busy) return;
		busy = true;
		problem = '';
		try {
			if (!(await ready())) problem = 'Your changes aren’t saved yet, so they can’t be sent. Try again in a moment.';
			else {
				const result = await post(action, values());
				if (result.ok) {
					leaving = true;
					await goto(result.to ?? `/characters/${start.id}`, { invalidateAll: true });
				} else problem = result.message;
			}
		} catch {
			problem = 'That didn’t work. Check your connection and try again.';
		} finally {
			busy = false;
		}
	}
	function send(anyway: boolean) {
		if (!anyway && !swap && open.length + broken.length) return void (asking = true);
		if (!stored() && !auto.unsaved) changed(); // a level-up sent just as it opened
		void finish('send', () => ({ version: auto.version }), () => auto.flush());
	}
	async function discard() {
		await auto.stop();
		if (stored()) return finish('discard', () => ({ version: auto.version }), async () => true);
		leaving = true;
		await goto(`/characters/${start.id}`);
	}

	let reasons = $state<Record<string, string>>({});
	const reasonKey = (p: Point) => `${p.issue?.code} ${p.message}`;
	const unexplained = $derived(broken.filter((p) => !reasons[reasonKey(p)]?.trim()).length);
	const apply = () =>
		finish('apply', () => ({
			build: JSON.stringify(work.now), version: start.version,
			allow: JSON.stringify(swap ? [] : broken.map((p) => ({ code: p.issue!.code, message: p.message, reason: reasons[reasonKey(p)] ?? '' })))
		}), async () => true);

	const saveSwap = () => finish('swap', () => ({ build: JSON.stringify(work.now), version: start.version }), async () => true);

	const unsaved = () => !leaving && (start.dm || start.swapping ? work.now !== base && different : auto.unsaved);
	beforeNavigate((nav) => {
		if (!unsaved()) return;
		if (nav.willUnload) nav.cancel(); // the browser asks
		else if (!confirm(start.swapping ? 'Leave without saving your swap?' : start.dm ? 'Leave without applying your changes?' : 'Your last changes aren’t saved yet. Leave anyway?')) nav.cancel();
	});
	onMount(() => {
		const online = () => auto.retry();
		const back = () => { if (!document.hidden) auto.retry(); }; // from signing in again in another tab
		addEventListener('online', online);
		document.addEventListener('visibilitychange', back);
		return () => {
			removeEventListener('online', online);
			document.removeEventListener('visibilitychange', back);
		};
	});

	// ---- Going to a choice

	async function go(name?: string) {
		const at = name && document.getElementById(fieldId(name));
		if (!at) return;
		for (let d = at.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
		await tick();
		at.scrollIntoView({ block: 'center' });
		(at.querySelector<HTMLElement>('select, input') ?? at).focus({ preventScroll: true });
	}
	const title = $derived(fields ? `${swapTitle(fields)} for ${start.name}` : leveling ? `${start.name}: level ${before} → ${work.level}` : `Change ${start.name}`);
</script>

<svelte:head><title>{title} · Party ledger</title></svelte:head>

<a href="/characters/{start.id}" class="back">← {start.name}</a>
<h1>{title}</h1>
<p class="mut intro">
	{#if start.swapping}Untick one to make room for another. It counts as soon as you save it.{start.dm ? '' : ' The DM doesn’t have to approve it.'}{start.carried ? ' The open request gets the same swap.' : ''}
	{:else if start.dm}Your changes apply as soon as you confirm them at the bottom.{:else}The DM looks at it before anything changes on the sheet. You can leave and come back: your work is saved.{/if}
	{#if leveling && fresh.length}<b>{chosen} of {fresh.length} new choices made.</b>{/if}
</p>
<noscript><p class="bad">This page needs JavaScript.</p></noscript>
{#if start.dmNote}<p class="card pre">{#if !start.bySwap}<b>The DM returned it:</b>{/if} {start.dmNote}</p>{/if}

{#if picking}
	<label class="level">Take the level in
		<select value={grown ?? ''} onchange={(e) => e.currentTarget.value && work.levelIn(e.currentTarget.value)}>
			{#if !grown}<option value="">Choose a class</option>{/if}
			{#each base.classes as c (c.classId)}<option value={c.classId}>{CLASSES[c.classId]?.name ?? c.classId} {c.level + 1}</option>{/each}
			<optgroup label="A new class">{#each others as id (id)}<option value={id}>{CLASSES[id].name} 1</option>{/each}</optgroup>
		</select>
	</label>
{:else if !leveling && !start.swapping}
	<nav aria-label="Parts of the character">{#each sections as s (s.id)}<a href="#{s.id}">{s.title}</a>{/each}</nav>
{/if}

<!-- Always there, or a screen reader misses the first message. -->
<div class="removed" role="status">
	{#if work.removed.length}
		<div class="card">
			<ul>{#each work.removed as r, n (n)}<li>Removed: {r.what}, because {r.why}.</li>{/each}</ul>
			<button type="button" onclick={() => work.undo()}>Undo</button>
		</div>
	{/if}
</div>

{#snippet card(s: Section)}
	<SectionCard section={s} mark={leveling} first={leveling && groups.first.includes(s) ? isImportant : undefined} set={(name, values) => work.set(name, values)}>
		{#if s.id === 'classes' && !leveling}
			<div class="classes">
				{#if work.level < 20}
					<select aria-label="Class to add" value="" onchange={(e) => { const id = e.currentTarget.value; e.currentTarget.value = ''; if (id) work.addClass(id); }}>
						<option value="">Add a class</option>
						{#each others as id (id)}<option value={id}>{CLASSES[id].name}</option>{/each}
					</select>
				{/if}
				{#if work.now.classes.length > 1}
					{#each work.now.classes as c (c.classId)}<button type="button" onclick={() => work.removeClass(c.classId)}>Remove {CLASSES[c.classId]?.name ?? c.classId}</button>{/each}
				{/if}
			</div>
		{/if}
	</SectionCard>
{/snippet}

{#if !leveling || work.level > before}
	<div class="sections">
		{#each groups.first as s (s.id)}{@render card(s)}{/each}
		{#if groups.rest.length}
			<details class="everything">
				<summary>Everything else</summary>
				<div class="sections">{#each groups.rest as s (s.id)}{@render card(s)}{/each}</div>
			</details>
		{/if}
	</div>
{/if}

{#snippet points(list: Point[])}
	<ul>{#each list as p, n (n)}<li>{#if p.field}<button type="button" class="link" onclick={() => go(p.field)}>{p.message}</button>{:else}{p.message}{/if}</li>{/each}</ul>
{/snippet}

<section class="card finish" id="finish" aria-labelledby="finish-title">
	<h2 id="finish-title">What changes</h2>
	{#if different}<ChangesTable {changes} before="Now" />{:else}<p class="mut">Nothing yet.</p>{/if}

	{#if broken.length}
		<h3 class="bad">Against the rules</h3>
		{#if start.dm && !start.swapping && !swap}
			<p class="mut small">Fix these, or write why you allow them.</p>
			{#each broken as p (reasonKey(p))}<label class="reason"><span>{p.message}</span><input maxlength="300" placeholder="I allow this, because…" bind:value={reasons[reasonKey(p)]} /></label>{/each}
		{:else}{@render points(broken)}{/if}
	{/if}
	{#if open.length}
		<h3 class="warn">Still open</h3>
		{@render points(open)}
	{/if}

	{#if swap && !start.swapping}<p>{start.dm ? 'This is only a swap, so the sheet says what and when.' : 'This is only a swap, so the DM doesn’t have to approve it.'}</p>{/if}
	{#if !start.dm && !start.swapping && (!swap || work.note)}
		<label>Note for the DM (optional)<textarea rows="3" maxlength="1000" bind:value={work.note} oninput={changed}></textarea></label>
		{#if swap}<p class="mut small">The DM doesn't get this note, since there's nothing to approve.</p>{/if}
	{/if}

	{#if problem}<p class="bad" role="alert">{problem}</p>{/if}
	{#if asking}
		<div class="asking" role="alert">
			<p>{open.length + broken.length === 1 ? 'One thing is' : `${open.length + broken.length} things are`} still open or against the rules. Send it anyway?</p>
			<button type="button" disabled={busy} onclick={() => send(true)}>Send it anyway</button>
		</div>
	{/if}
	<div class="acts">
		{#if start.swapping}
			<button type="button" class="primary" disabled={busy || !swap} onclick={saveSwap}>Save</button>
			<a class="button" href="/characters/{start.id}">Cancel</a>
			{#if different && !swap}<span class="mut small">You can save once every place is filled by the rules.</span>{/if}
		{:else if start.dm}
			<button type="button" class="primary" disabled={busy || !different || (!swap && unexplained > 0)} onclick={apply}>{swap ? 'Save' : 'Apply the changes'}</button>
			<a class="button" href="/characters/{start.id}">Cancel</a>
			{#if unexplained && !swap}<span class="mut small">{unexplained === 1 ? 'One broken rule needs' : `${unexplained} broken rules need`} a reason first.</span>{/if}
		{:else}
			<button type="button" class="primary" disabled={busy || !different} onclick={() => send(false)}>{swap ? 'Save' : 'Send to the DM'}</button>
			<details>
				<summary class="button">Discard…</summary>
				<div class="asking"><p>Discard your changes? This can't be undone.</p><button type="button" disabled={busy} onclick={discard}>Yes, discard them</button></div>
			</details>
		{/if}
	</div>
</section>

<NumbersBar numbers={changes.numbers} {save} text={start.swapping ? (swap ? swapText(swap) : different ? 'Not every place is filled by the rules.' : 'Nothing swapped yet.') : undefined} go={start.swapping || swap ? 'Check and save' : start.dm ? 'Check and apply' : 'Check and send'} />
<SpellPanel />

<style>
	h1 { overflow-wrap: anywhere; }
	.intro { margin: 8px 0 16px; }
	.pre { white-space: pre-wrap; overflow-wrap: anywhere; margin-bottom: 16px; }
	.level { max-width: 340px; margin-bottom: 16px; }
	nav { display: flex; flex-wrap: wrap; gap: 0 20px; margin-bottom: 8px; }
	nav a { display: inline-flex; align-items: center; min-height: 44px; }
	.sections { display: grid; gap: 16px; }
	.removed { position: sticky; top: 8px; z-index: 1; }
	.removed .card { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; justify-content: space-between; margin-bottom: 16px; padding: 12px 16px; border-color: var(--warn); max-height: 40dvh; overflow-y: auto; }
	.removed ul { flex: 1 1 260px; list-style: none; margin: 0; padding: 0; }
	select, button, .button { height: 44px; }
	.classes { display: flex; flex-wrap: wrap; gap: 8px; }
	.classes select { width: auto; }
	summary { display: inline-flex; align-items: center; min-height: 44px; cursor: pointer; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	.everything > summary { font-size: 20px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; }
	.finish { display: grid; gap: 12px; margin: 16px 0; scroll-margin-top: 16px; }
	.finish ul { margin: 0; padding-left: 20px; }
	.finish h3 { color: var(--bad); }
	.finish .warn { color: var(--warn); }
	.link, .link:hover { display: inline; height: auto; min-height: 28px; border: 0; padding: 0; background: none; text-align: left; white-space: normal; font-weight: 400; text-decoration: underline; text-underline-offset: 3px; }
	.reason input { height: 44px; max-width: 560px; }
	.acts, .asking { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
	.acts { align-items: start; }
	button:disabled, .primary:disabled { color: var(--mut); background: var(--card); border-color: var(--line); cursor: default; }
</style>
