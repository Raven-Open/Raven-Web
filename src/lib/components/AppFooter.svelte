<script lang="ts">
	import type { PageFooter } from '$lib/stores/ui.svelte';
	import type { SyncSnapshot } from '$lib/sync/status';
	import { emailBreakSegments } from '$lib/flextime/helpers';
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

	/** Break after @ and . so an email wraps there instead of mid-character. */
	const pieces = $derived(emailBreakSegments(note));
</script>

<footer class="app-footer">
	{#if note}
		<p class="footer-note tabular-nums">
			{#each pieces as piece, i (i)}
				{piece}{#if i < pieces.length - 1}<wbr />{/if}
			{/each}
		</p>
	{:else}
		<span class="footer-spacer" aria-hidden="true"></span>
	{/if}
	{#if controlShown}
		<SyncStatus variant="control" placement="footer" {snapshot} {now} {own} {onSync} />
	{/if}
</footer>

<style>
	/* Phones keep the sync control in the top bar. A note here sat alone above the bottom nav. */
	.app-footer {
		display: none;
	}

	.footer-note {
		min-width: 0;
		margin: 0;
		font-size: 12px;
		line-height: 1.4;
		overflow-wrap: break-word;
	}

	.footer-spacer {
		display: block;
		min-width: 0;
	}

	@media (min-width: 1024px) {
		.app-footer {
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
