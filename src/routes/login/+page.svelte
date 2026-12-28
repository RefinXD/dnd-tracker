<script lang="ts">
	let { data, form } = $props();
</script>

<section class="card box">
	<h1>Sign in</h1>
	<p class="mut">The party ledger is invite-only. New players join with the invite link the DM sends them.</p>

	{#if data.missing.length}
		<p class="bad" role="alert">
			Login isn't set up yet. Fill in these values in <code>.env</code> and restart the app:
			{data.missing.join(', ')}. The README explains each one.
		</p>
	{:else}
		<form method="POST">
			<label>Username <input name="username" autocomplete="username" autocapitalize="none" required maxlength="64" value={form?.username ?? ''} /></label>
			<label>Password <input name="password" type="password" autocomplete="current-password" required /></label>
			{#if form?.message}<p class="bad" role="alert">{form.message}</p>{/if}
			<button class="primary">Sign in</button>
		</form>
		<p class="mut small">Forgot your password? Ask the DM for a reset link.</p>
	{/if}
</section>
