<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	let { data, children } = $props();
	const here = (path: string) => (page.url.pathname.startsWith(path) ? 'page' : undefined);
</script>

<svelte:head><title>Party ledger</title></svelte:head>

<header>
	<div class="wrap bar">
		<a href="/" class="brand">Party ledger</a>
		{#if data.user}
			<nav>
				<a href="/library" aria-current={here('/library')}>Library</a>
				{#if data.user.role === 'dm'}<a href="/admin" aria-current={here('/admin')}>Players</a>{/if}
				<span class="who">{data.user.name}{data.user.role === 'dm' ? ' (DM)' : ''}</span>
				<form method="POST" action="/logout"><button class="compact">Sign out</button></form>
			</nav>
		{/if}
	</div>
</header>
<main class="wrap">
	{@render children()}
</main>

<style>
	header { background: var(--red); color: #fbeee9; padding: 12px 0; }
	.bar { display: flex; align-items: center; justify-content: space-between; gap: 4px 16px; flex-wrap: wrap; }
	.brand { font-family: var(--serif); font-weight: 500; font-size: 24px; line-height: 1.2; text-decoration: none; }
	nav { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 20px; }
	nav a { line-height: 32px; text-decoration: none; }
	nav a:hover, nav a[aria-current] { text-decoration: underline; text-decoration-color: currentColor; text-underline-offset: 6px; }
	.who { color: #e3c4bf; }
	nav button { color: inherit; background: transparent; border-color: rgb(255 255 255 / 0.3); }
	nav button:hover { border-color: rgb(255 255 255 / 0.7); }
	header :focus-visible { outline-color: #fff; }
	main { padding-top: 32px; padding-bottom: 64px; }
</style>
