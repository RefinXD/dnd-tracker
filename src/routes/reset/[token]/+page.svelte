<script lang="ts">
	let { data, form } = $props();
</script>

<svelte:head><meta name="referrer" content="no-referrer" /></svelte:head>

<section class="card box">
	{#if data.state === 'ok'}
		<h1>New password</h1>
		<p>Set a new password for <strong>{data.name}</strong>. You'll be signed out on every other device.</p>
		<form method="POST">
			<label>New password <input name="password" type="password" autocomplete="new-password" required minlength="10" /></label>
			<label>New password again <input name="confirm" type="password" autocomplete="new-password" required minlength="10" /></label>
			{#if form?.problem}<p class="msg" role="alert">{form.problem}</p>{/if}
			<button>Save and sign in</button>
		</form>
	{:else}
		<h1>Reset link not valid</h1>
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
</style>
