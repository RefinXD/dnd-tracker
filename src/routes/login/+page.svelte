<script lang="ts">
	let { data } = $props();
</script>

<section class="card box">
	<h1>Sign in</h1>
	<p class="mut">The party ledger is invite-only. Sign in with the Discord account the DM invited.</p>

	{#if data.message}<p class="msg" role="alert">{data.message}</p>{/if}

	{#if data.missing.length}
		<p class="msg" role="alert">
			Discord login isn't set up yet. Fill in these values in <code>.env</code> and restart the app:
			{data.missing.join(', ')}. The README explains each one.
		</p>
	{:else}
		<a class="discord" href="/auth/discord">Sign in with Discord</a>
	{/if}
</section>

<style>
	.box { max-width: 460px; margin: 6vh auto 0; display: grid; gap: 14px; padding: 28px; }
	h1 { font-size: 30px; }
	p { margin: 0; }
	.msg { color: var(--bad); }
	.discord { justify-self: start; background: #5865f2; color: #fff; text-decoration: none; font-weight: 700; padding: 10px 18px; border-radius: 10px; }
	.discord:hover, .discord:focus-visible { background: #4752c4; outline: none; }
</style>
