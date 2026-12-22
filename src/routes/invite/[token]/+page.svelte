<script lang="ts">
	let { data, form } = $props();
</script>

<svelte:head><meta name="referrer" content="no-referrer" /></svelte:head>

<section class="card box">
	{#if data.state === 'ok'}
		<h1>You're invited</h1>
		<p>The DM has invited you to the party ledger. Choose how you'll sign in; this link then stops working.</p>
		<form method="POST">
			<label>Your name <input name="name" autocomplete="nickname" required maxlength="64" value={form?.name ?? ''} /></label>
			<label>Email <input name="email" type="email" autocomplete="username" required value={form?.email ?? ''} /></label>
			<label>Password <input name="password" type="password" autocomplete="new-password" required minlength="10" /></label>
			<label>Password again <input name="confirm" type="password" autocomplete="new-password" required minlength="10" /></label>
			<p class="mut small">At least 10 characters. A short phrase is easier to remember than a jumble.</p>
			{#if form?.problem}<p class="msg" role="alert">{form.problem}</p>{/if}
			<button>Join the party</button>
		</form>
	{:else if data.state === 'signed-in'}
		<h1>Already signed in</h1>
		<p>You're already signed in, so this invite isn't needed. <a href="/">Go to the party</a>.</p>
	{:else}
		<h1>Invite not valid</h1>
		<p class="msg">{data.message}</p>
	{/if}
</section>

<style>
	.box { max-width: 460px; margin: 6vh auto 0; display: grid; gap: 14px; padding: 28px; }
	h1 { font-size: 30px; }
	p { margin: 0; }
	form { display: grid; gap: 12px; }
	label { display: grid; gap: 4px; font-weight: 600; }
	input { font: inherit; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); }
	input:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }
	button { justify-self: start; font: inherit; font-weight: 700; cursor: pointer; background: var(--acc); color: #fff; border: 0; padding: 10px 18px; border-radius: 10px; }
	.msg { color: var(--bad); }
	.small { font-size: 15px; }
</style>
