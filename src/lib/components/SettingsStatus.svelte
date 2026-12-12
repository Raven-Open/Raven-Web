<script lang="ts">
	import type { Snippet } from 'svelte';

	/** The status line under a connection's name in Settings; `warn` adds the yellow warning sign. */
	let { warn = false, children }: { warn?: boolean; children: Snippet } = $props();
</script>

<p class="field-hint status" role="status">
	{#if warn}
		<svg class="warn" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
			<path d="M12 9v4M12 17h.01" />
		</svg>
	{/if}
	{@render children()}
</p>

<style>
	.status {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.warn {
		flex-shrink: 0;
		color: var(--color-warning);
	}
</style>
