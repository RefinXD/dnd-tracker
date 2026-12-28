<script lang="ts" module>
	export type Proficiency = 'none' | 'half' | 'full' | 'expert';
	export const PROFICIENCY: Record<Proficiency, string> = { none: 'Not proficient', half: 'Half proficiency', full: 'Proficient', expert: 'Expertise' };
</script>

<script lang="ts">
	// The ledger's own mark for how good a character is at something, the same on saves and skills.
	let { is, label = true }: { is: Proficiency; label?: boolean } = $props();
</script>

<svg viewBox="0 0 12 12" width="12" height="12" class={{ on: is !== 'none' }} role={label ? 'img' : undefined} aria-label={label ? PROFICIENCY[is] : undefined} aria-hidden={label ? undefined : 'true'}>
	{#if is === 'expert'}
		<path d="M6 0.5 11.5 6 6 11.5 0.5 6Z" fill="currentColor" />
	{:else}
		<circle cx="6" cy="6" r="4.25" fill={is === 'full' ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.5" />
		{#if is === 'half'}<path d="M6 1.75a4.25 4.25 0 0 0 0 8.5Z" fill="currentColor" />{/if}
	{/if}
</svg>

<style>
	svg { flex: none; color: var(--mut); }
	.on { color: var(--acc); }
</style>
