<script lang="ts">
	let { data, form } = $props();
</script>

<svelte:head><meta name="referrer" content="same-origin" /></svelte:head>

<section class="card box">
	{#if data.state === 'ok'}
		<h1>New password</h1>
		<p>Set a new password for <strong>{data.name}</strong>. You'll be signed out on every other device.</p>
		<form method="POST">
			<label>New password <input name="password" type="password" autocomplete="new-password" required minlength="10" /></label>
			<label>New password again <input name="confirm" type="password" autocomplete="new-password" required minlength="10" /></label>
			{#if form?.problem}<p class="bad" role="alert">{form.problem}</p>{/if}
			<button class="primary">Save and sign in</button>
		</form>
	{:else}
		<h1>Reset link not valid</h1>
		<p class="bad">{data.message}</p>
	{/if}
</section>
