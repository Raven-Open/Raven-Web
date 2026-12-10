<script lang="ts">
	import type { GcMaterial } from '$lib/api/classroom';
	import { safeHttpUrl } from './helpers';

	let { materials, label = 'Materials' }: { materials: GcMaterial[]; label?: string } = $props();

	function kindLabel(type: string): string {
		return type.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
	}
</script>

{#if materials.length > 0}
	<ul class="materials" aria-label={label}>
		{#each materials as m, i (i)}
			{@const href = safeHttpUrl(m.url)}
			<li>
				{#if href}
					<a {href} class="link" target="_blank" rel="noopener noreferrer">
						{m.title || href}<span class="sr-only"> (opens in a new tab)</span>
					</a>
				{:else}
					<span>{m.title || 'Untitled material'}</span>
				{/if}
				<span class="kind">{kindLabel(m.material_type)}</span>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.materials {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-sm);
		min-height: 32px;
		overflow-wrap: anywhere;
		font-size: 14px;
	}

	.kind {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	@media (max-width: 767px) {
		li {
			min-height: 44px;
			align-items: center;
		}
	}
</style>
