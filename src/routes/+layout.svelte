<script lang="ts">
	import '../app.css';
	let { data, children } = $props();
</script>

<svelte:head><title>Party ledger</title></svelte:head>

<header>
	<div class="wrap bar">
		<a href="/" class="brand">Party ledger</a>
		{#if data.user}
			<nav>
				<a href="/library">Library</a>
				{#if data.user.role === 'dm'}<a href="/admin">Players</a>{/if}
				<span class="who">{data.user.name}{data.user.role === 'dm' ? ' (DM)' : ''}</span>
				<form method="POST" action="/logout"><button>Sign out</button></form>
			</nav>
		{/if}
	</div>
</header>
<main class="wrap">
	{@render children()}
</main>

<style>
	header { background: var(--red); color: #fbeee9; padding: 14px 0; }
	.bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
	.brand { font-family: Cinzel, Georgia, serif; font-size: 22px; text-decoration: none; color: #fff; }
	nav { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
	nav a { color: #fff; }
	.who { opacity: 0.85; }
	nav button { font: inherit; color: #fff; background: transparent; border: 1px solid rgb(255 255 255 / 0.5); border-radius: 8px; padding: 2px 10px; cursor: pointer; }
	nav button:hover, nav button:focus-visible { border-color: #fff; }
	main { padding-top: 28px; padding-bottom: 48px; }
</style>
