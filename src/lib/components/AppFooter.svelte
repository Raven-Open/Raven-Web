<script lang="ts">
	import type { PageFooter } from '$lib/stores/ui.svelte';
	import type { SyncSnapshot } from '$lib/sync/status';
	import SyncStatus from './SyncStatus.svelte';

	interface Props {
		controlShown: boolean;
		snapshot: SyncSnapshot;
		now: number;
		own?: PageFooter | null;
		onSync?: () => void;
	}

	let { controlShown, snapshot, now, own = null, onSync }: Props = $props();
	const note = $derived(own?.note ?? '');
</script>

<footer class="app-footer" class:has-note={Boolean(note)}>
	{#if note}
		<p class="footer-note tabular-nums">{note}</p>
	{:else}
		<span class="footer-spacer" aria-hidden="true"></span>
	{/if}
	{#if controlShown}
		<SyncStatus variant="control" placement="footer" {snapshot} {now} {own} {onSync} />
	{/if}
</footer>

<style>
	.app-footer {
		display: none;
	}

	/* On phones only a page's note shows down here: its sync button is in the top bar. */
	.app-footer.has-note {
		display: block;
		padding: 0 var(--space-md) var(--space-sm);
		color: var(--color-on-surface-variant);
	}

	.footer-note {
		min-width: 0;
		margin: 0;
		font-size: 12px;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}

	.footer-spacer {
		display: block;
		min-width: 0;
	}

	@media (min-width: 1024px) {
		.app-footer,
		.app-footer.has-note {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-md);
			min-height: 41px;
			padding: 8px var(--space-lg);
			border-top: 1px solid var(--color-outline-variant);
			background-color: var(--color-background);
			color: var(--color-on-surface-variant);
		}
	}
</style>
