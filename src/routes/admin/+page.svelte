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
	<form method="POST" action="?/invite" {@attach enhance(() => { copied = false; return async ({ update }) => update({ reset: false }); })}>
		<button class="primary">Create invite link</button>
	</form>
	{#if form && 'inviteUrl' in form && form.inviteUrl}
		{const link = $derived(form.inviteUrl)}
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
				<span><strong>{u.name}</strong> {#if u.role === 'dm'}<span class="tag">DM</span>{/if} <span class="mut">{u.email}</span></span>
				<span class="mut">joined {when(u.createdAt)}</span>
				{#if u.role === 'player'}
					<span class="acts">
					<form method="POST" action="?/reset" {@attach enhance(() => { copied = false; return async ({ update }) => update({ reset: false }); })}>
						<input type="hidden" name="userId" value={u.id} />
						<button class="quiet">Reset password</button>
					</form>
					<form method="POST" action="?/remove" {@attach enhance(({ cancel }) => { if (!confirm(`Remove ${u.name}? They're signed out, and their characters stay in the party without an owner.`)) cancel(); })}>
						<input type="hidden" name="userId" value={u.id} />
						<button class="quiet">Remove</button>
					</form>
					</span>
				{:else}
					<span class="mut small">password: <code>npm run create-dm</code></span>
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
					<span>Created {when(i.createdAt)}</span>
					<span class="mut">expires {when(i.expiresAt)}</span>
					<form method="POST" action="?/revoke" {@attach enhance()}>
						<input type="hidden" name="id" value={i.id} />
						<button class="quiet">Revoke</button>
					</form>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	h1 { font-size: clamp(30px, 5vw, 44px); margin-bottom: 20px; }
	h2 { font-size: 22px; }
	.block { display: grid; gap: 12px; margin-bottom: 18px; padding: 20px; }
	p { margin: 0; }
	button { font: inherit; cursor: pointer; border-radius: 10px; padding: 6px 14px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); }
	.primary { background: var(--acc); border-color: var(--acc); color: #fff; font-weight: 700; }
	.quiet { padding: 2px 10px; }
	.link { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
	.link code { overflow-wrap: anywhere; background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; }
	.rows { list-style: none; margin: 0; padding: 0; display: grid; }
	.rows li { display: grid; grid-template-columns: 1fr auto auto; gap: 12px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line); }
	.rows li:first-child { border-top: 0; }
	.acts { display: flex; gap: 8px; }
	.small { font-size: 14px; }
	.bad { color: var(--bad); }
</style>
