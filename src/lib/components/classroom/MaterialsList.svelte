<script lang="ts">
	import type { GcMaterial } from '$lib/api/classroom';
	import { describeLinkPreview } from '$lib/classroom/linkPreview';
	import LinkPreviewCard from './LinkPreviewCard.svelte';

	let { materials, label = 'Materials' }: { materials: GcMaterial[]; label?: string } = $props();

	function kindLabel(type: string): string {
		return type.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
	}
</script>

{#if materials.length > 0}
	<ul class="materials" aria-label={label}>
		{#each materials as m, i (i)}
			{@const preview = m.url ? describeLinkPreview(m.url, m) : null}
			<li>
				{#if preview}
					<LinkPreviewCard {preview} />
				{:else}
					<div class="fallback-card">
						<span class="icon-tile" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
								{#if /link/i.test(m.material_type)}
									<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.6-5.6l-1.2 1.2M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.6 5.6l1.2-1.2" />
								{:else}
									<path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 12.5h5M10 16h5" />
								{/if}
							</svg>
						</span>
						<span class="text">
							<span class="name">{m.title || 'Untitled material'}</span>
							<span class="kind">{kindLabel(m.material_type)}</span>
						</span>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.materials {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
		gap: var(--space-sm);
	}

	li {
		display: flex;
		min-width: 0;
	}

	.fallback-card {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
		min-height: 60px;
		padding: var(--space-xs) var(--space-sm) var(--space-xs) var(--space-xs);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
		color: var(--color-on-surface);
	}

	.icon-tile {
		flex-shrink: 0;
		width: 72px;
		min-height: 54px;
		border-radius: var(--radius-sm);
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface-variant);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.name {
		font-size: 13px;
		font-weight: 600;
		line-height: 1.3;
	}

	.kind {
		font-size: 12px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
	}
</style>
