<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * The card on a connection's own Settings page (Minga, StudentVUE): the connection's status,
	 * what it's connected as, then that connection's actions. The page puts the service name in its
	 * visible `<h1>` above the card; `name` labels the card for screen readers.
	 */
	let {
		name,
		title,
		detail,
		ok = true,
		children
	}: { name: string; title: string; detail?: string | null; ok?: boolean; children?: Snippet } = $props();
</script>

<section class="card manage stack" aria-label={name}>
	<span class="icon" class:off={!ok} aria-hidden="true">
		{#if ok}
			<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="m8 12.5 2.8 2.8L16 9.5" /></svg>
		{:else}
			<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>
		{/if}
	</span>
	<div class="text">
		<p class="type-title">{title}</p>
		{#if detail}<p class="type-body muted" role="status">{detail}</p>{/if}
	</div>
	{#if children}{@render children()}{/if}
</section>

<style>
	.manage {
		align-items: flex-start;
		width: 100%;
	}

	.icon {
		color: var(--color-primary);
		display: inline-flex;
	}

	.icon.off {
		color: var(--color-on-surface-variant);
	}

	.text {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.text :global(p) {
		margin: 0;
	}
</style>
