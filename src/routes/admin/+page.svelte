<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	let copied = $state(false);

	const when = (d: Date) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = true;
	}
</script>

<h1>Players</h1>

<section class="card block">
	<h2>Invite a player</h2>
	<p class="mut">Each link works once, for one player, and expires after 7 days. Send it to the player privately.</p>
	<form method="POST" action="?/invite" class="invite" {@attach enhance(() => { copied = false; return async ({ update }) => update({ reset: false }); })}>
		{#if data.characters.length}
			<label>For which character?
				<select name="character">
					<option value="">None yet</option>
					{#each data.characters as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
				</select>
			</label>
			<p class="mut small">The player gets it as soon as they join.</p>
		{/if}
		<button class="primary">Create invite link</button>
	</form>
	{#if form && 'inviteUrl' in form && form.inviteUrl}
		{const link = $derived(form.inviteUrl)}
		{#if form.inviteFor}<p>This link is for whoever plays <strong>{form.inviteFor}</strong>.</p>{/if}
		<div class="link">
			<code>{link}</code>
			<button type="button" onclick={() => copy(link)}>{copied ? 'Copied' : 'Copy'}</button>
		</div>
		<p class="mut">Copy it now: only a fingerprint of the link is stored, so it can't be shown again. Expires {when(form.expiresAt)}.</p>
	{/if}
	{#if form && 'problem' in form}<p class="bad" role="alert">{form.problem}</p>{/if}
</section>

<section class="card block">
	<h2>In the party</h2>
	{#if form && 'resetUrl' in form && form.resetUrl}
		{const link = $derived(form.resetUrl)}
		<p>Password reset link for <strong>{form.resetFor}</strong>. Send it to them privately; it works once, for 24 hours.</p>
		<div class="link">
			<code>{link}</code>
			<button type="button" onclick={() => copy(link)}>{copied ? 'Copied' : 'Copy'}</button>
		</div>
	{/if}
	<ul class="rows">
		{#each data.users as u (u.id)}
			<li>
				<span class="who"><span><strong>{u.name}</strong>{#if u.role === 'dm'}{' '}<span class="tag">DM</span>{/if}</span></span>
				<span class="mut small">Joined {when(u.createdAt)}</span>
				{#if u.role === 'player'}
					<span class="acts">
					<form method="POST" action="?/reset" {@attach enhance(() => { copied = false; return async ({ update }) => update({ reset: false }); })}>
						<input type="hidden" name="userId" value={u.id} />
						<button class="compact">Reset password</button>
					</form>
					<form method="POST" action="?/remove" {@attach enhance(({ cancel }) => { if (!confirm(`Remove ${u.name}? They're signed out, and their characters stay in the party without an owner.`)) cancel(); })}>
						<input type="hidden" name="userId" value={u.id} />
						<button class="compact">Remove</button>
					</form>
					</span>
				{:else}
					<span class="mut small">Change password: <code>npm run create-dm</code></span>
				{/if}
			</li>
		{/each}
	</ul>
</section>

{#if data.invites.length}
	<section class="card block">
		<h2>Unused invite links</h2>
		<ul class="rows">
			{#each data.invites as i (i.id)}
				<li>
					<span class="who">{i.character ? `For ${i.character}` : 'No character'}{#if i.taken}<span class="warn small">Someone else has this character now. Whoever joins gets none.</span>{/if}</span>
					<span class="mut small">Created {when(i.createdAt)}</span>
					<span class="mut small">Expires {when(i.expiresAt)}</span>
					<form method="POST" action="?/revoke" {@attach enhance()}>
						<input type="hidden" name="id" value={i.id} />
						<button class="compact">Revoke</button>
					</form>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	h1 { margin-bottom: 24px; }
	.invite { display: grid; gap: 12px; }
	.invite label { max-width: 340px; }
	.warn { color: var(--warn); }
	.block { display: grid; gap: 12px; margin-bottom: 16px; }
	.block button { justify-self: start; }
	.link { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
	.link code { overflow-wrap: anywhere; background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; font-size: var(--small); }
	.rows { list-style: none; margin: 0; padding: 0; }
	.rows li { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; padding: 12px 0; border-top: 1px solid var(--line); }
	.rows li:first-child { border-top: 0; padding-top: 0; }
	.rows li:last-child { padding-bottom: 0; }
	.who { flex: 1 1 240px; display: grid; overflow-wrap: anywhere; }
	.acts { display: flex; gap: 8px; }
</style>
