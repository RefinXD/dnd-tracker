<script lang="ts">
	import '../app.css';
	let { children } = $props();
</script>

<svelte:head><title>Party ledger</title></svelte:head>

<header>
	<div class="wrap">
		<a href="/" class="brand">Party ledger</a>
	</div>
</header>
<main class="wrap">
	{@render children()}
</main>

<style>
	header { background: var(--red); color: #fbeee9; padding: 14px 0; }
	.brand { font-family: Cinzel, Georgia, serif; font-size: 22px; text-decoration: none; color: #fff; }
	main { padding-top: 28px; padding-bottom: 48px; }
</style>
