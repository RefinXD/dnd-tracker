<script lang="ts">
	let { data } = $props();
</script>

<svelte:head><meta name="referrer" content="no-referrer" /></svelte:head>

<section class="card box">
	{#if data.state === 'ok'}
		<h1>You're invited</h1>
		<p>The DM has invited you to the party ledger. Sign in with Discord to join; this link then belongs to your account.</p>
		<a class="discord" href="/auth/discord">Sign in with Discord</a>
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
	.msg { color: var(--bad); }
	.discord { justify-self: start; background: #5865f2; color: #fff; text-decoration: none; font-weight: 700; padding: 10px 18px; border-radius: 10px; }
	.discord:hover, .discord:focus-visible { background: #4752c4; outline: none; }
</style>
