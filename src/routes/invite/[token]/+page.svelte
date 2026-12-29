<script lang="ts">
	let { data, form } = $props();
</script>

<svelte:head><meta name="referrer" content="same-origin" /></svelte:head>

<section class="card box">
	{#if data.state === 'ok'}
		<h1>You're invited</h1>
		<p>The DM has invited you to the party ledger. Choose how you'll sign in; this link then stops working.</p>
		{#if data.character}<p><strong>{data.character}</strong> is ready for you. Next, you check the character and fill in what's open.</p>{/if}
		<form method="POST">
			<label>Username <input name="name" autocomplete="username" autocapitalize="none" required maxlength="64" value={form?.name ?? ''} /></label>
			<p class="mut small">The name you sign in with. The rest of the party sees it too.</p>
			<label>Password <input name="password" type="password" autocomplete="new-password" required minlength="10" /></label>
			<label>Password again <input name="confirm" type="password" autocomplete="new-password" required minlength="10" /></label>
			<p class="mut small">At least 10 characters. A short phrase is easier to remember than a jumble.</p>
			{#if form?.problem}<p class="bad" role="alert">{form.problem}</p>{/if}
			<button class="primary">Join the party</button>
		</form>
	{:else if data.state === 'signed-in'}
		<h1>Already signed in</h1>
		<p>You're already signed in, so this invite isn't needed. <a href="/">Go to the party</a>.</p>
	{:else}
		<h1>Invite not valid</h1>
		<p class="bad">{data.message}</p>
	{/if}
</section>
