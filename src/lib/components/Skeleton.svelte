<script lang="ts">
	export type SkeletonVariant = 'card' | 'row' | 'table' | 'line' | 'detail';

	interface Props {
		variant?: SkeletonVariant;
		count?: number;
		label?: string;
	}

	let { variant = 'line', count = 1, label = 'Loading' }: Props = $props();

	const items = $derived(Array.from({ length: Math.max(1, Math.floor(count)) }, (_, i) => i));
</script>

<div class={['skeleton-group', `skeleton-${variant}`]} role="status" aria-busy="true">
	<span class="sr-only">{label}</span>

	{#if variant === 'card'}
		{#each items as i (i)}
			<div class="sk-card" aria-hidden="true">
				<span class="sk-bar sk-title"></span>
				<span class="sk-bar sk-metric"></span>
				<span class="sk-bar sk-sub"></span>
			</div>
		{/each}
	{:else if variant === 'row'}
		<div class="sk-list" aria-hidden="true">
			{#each items as i (i)}
				<div class="sk-row">
					<div class="sk-row-main">
						<span class="sk-bar sk-row-title"></span>
						<span class="sk-bar sk-row-meta"></span>
					</div>
					<span class="sk-bar sk-pill"></span>
				</div>
			{/each}
		</div>
	{:else if variant === 'table'}
		<div class="sk-table" aria-hidden="true">
			<div class="sk-table-head">
				<span class="sk-bar sk-head-name"></span>
				<span class="sk-bar sk-head-num"></span>
			</div>
			{#each items as i (i)}
				<div class="sk-table-row">
					<span class="sk-bar sk-cell-name"></span>
					<span class="sk-bar sk-cell-num"></span>
				</div>
			{/each}
		</div>
	{:else if variant === 'detail'}
		<div class="sk-detail" aria-hidden="true">
			<div class="sk-detail-head">
				<div class="sk-detail-title">
					<span class="sk-dot"></span>
					<span class="sk-bar sk-headline"></span>
				</div>
				<span class="sk-bar sk-overall"></span>
			</div>
			<div class="sk-tabs">
				<span class="sk-bar sk-tab"></span>
				<span class="sk-bar sk-tab"></span>
				<span class="sk-bar sk-tab"></span>
			</div>
			<div class="sk-table">
				<div class="sk-table-head">
					<span class="sk-bar sk-head-name"></span>
					<span class="sk-bar sk-head-num"></span>
				</div>
				{#each Array.from({ length: Math.max(4, Math.floor(count)) }, (_, i) => i) as i (i)}
					<div class="sk-table-row">
						<span class="sk-bar sk-cell-name"></span>
						<span class="sk-bar sk-cell-num"></span>
					</div>
				{/each}
			</div>
		</div>
	{:else}
		{#each items as i (i)}
			<span class="sk-bar sk-line" aria-hidden="true"></span>
		{/each}
	{/if}
</div>

<style>
	.skeleton-group {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		width: 100%;
		min-width: 0;
	}

	/* Calm static placeholder surface — no shimmer gradients or looping animation (DESIGN.md §7). */
	.sk-bar,
	.sk-dot {
		display: block;
		background-color: var(--color-surface-container-high);
		border-radius: var(--radius-sm);
	}

	.sk-dot {
		width: var(--space-compact);
		height: var(--space-compact);
		border-radius: var(--radius-full);
		flex-shrink: 0;
	}

	.sk-line {
		height: var(--space-md);
		width: 100%;
	}

	.sk-line:last-child:not(:only-child) {
		width: 68%;
	}

	.sk-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	.sk-title {
		height: var(--space-md);
		width: 55%;
	}

	.sk-metric {
		height: var(--space-lg);
		width: 30%;
	}

	.sk-sub {
		height: var(--space-compact);
		width: 72%;
	}

	.sk-list,
	.sk-table {
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
		overflow: hidden;
	}

	.sk-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		min-height: var(--space-section);
		padding: var(--space-compact) var(--space-md);
	}

	.sk-row + .sk-row {
		border-top: 1px solid var(--color-outline-variant);
	}

	.sk-row-main {
		display: flex;
		flex: 1 1 0%;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.sk-row-title {
		height: var(--space-md);
		width: 62%;
	}

	.sk-row-meta {
		height: var(--space-compact);
		width: 40%;
	}

	.sk-pill {
		height: var(--space-lg);
		width: var(--space-section);
		border-radius: var(--radius-full);
		flex-shrink: 0;
	}

	.sk-table-head,
	.sk-table-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		padding: var(--space-compact) var(--space-md);
	}

	.sk-table-head {
		background-color: var(--color-surface-container);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.sk-table-row + .sk-table-row {
		border-top: 1px solid var(--color-outline-variant);
	}

	.sk-head-name {
		height: var(--space-compact);
		width: 28%;
	}

	.sk-head-num {
		height: var(--space-compact);
		width: 12%;
	}

	.sk-cell-name {
		height: var(--space-md);
		width: 52%;
	}

	.sk-cell-num {
		height: var(--space-md);
		width: 16%;
	}

	.sk-detail {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.sk-detail-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		flex-wrap: wrap;
	}

	.sk-detail-title {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		flex: 1 1 auto;
		min-width: 0;
	}

	.sk-headline {
		height: var(--space-lg);
		width: 45%;
	}

	.sk-overall {
		height: var(--space-xl);
		width: calc(var(--space-section) * 2);
		border-radius: var(--radius-md);
		flex-shrink: 0;
	}

	.sk-tabs {
		display: flex;
		align-items: center;
		gap: var(--space-md);
		padding-bottom: var(--space-sm);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.sk-tab {
		height: var(--space-md);
		width: calc(var(--space-section) + var(--space-md));
	}

	@media (min-width: 640px) {
		.sk-card {
			padding: var(--space-lg);
		}

		.sk-row,
		.sk-table-head,
		.sk-table-row {
			padding: var(--space-compact) var(--space-lg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sk-bar,
		.sk-dot {
			animation: none;
			transition: none;
		}
	}
</style>
