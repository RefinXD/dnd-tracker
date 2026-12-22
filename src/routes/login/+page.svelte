<script lang="ts">
	let { data, form } = $props();
</script>

<section class="card box">
	<h1>Sign in</h1>
	<p class="mut">The party ledger is invite-only. New players join with the invite link the DM sends them.</p>

	{#if data.missing.length}
		<p class="msg" role="alert">
			Login isn't set up yet. Fill in these values in <code>.env</code> and restart the app:
			{data.missing.join(', ')}. The README explains each one.
		</p>
	{:else}
		<form method="POST">
			<label>Email <input name="email" type="email" autocomplete="username" required value={form?.email ?? ''} /></label>
			<label>Password <input name="password" type="password" autocomplete="current-password" required /></label>
			{#if form?.message}<p class="msg" role="alert">{form.message}</p>{/if}
			<button>Sign in</button>
		</form>
		<p class="mut small">Forgot your password? Ask the DM for a reset link.</p>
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
