<script lang="ts">
	import InfoTip from '$lib/components/InfoTip.svelte';
	import { splitReasons } from './helpers';

	interface Props {
		reasons: string[];
		label?: string;
	}

	let { reasons, label = 'Why this was suggested' }: Props = $props();

	const split = $derived(splitReasons(reasons));
	const hasAny = $derived(split.pros.length > 0 || split.cons.length > 0);
</script>

{#if hasAny}
	<InfoTip {label}>
		<span class="rationale">
			{#if split.pros.length > 0}
				<span class="section">
					<span class="section-head plus" aria-label="Supporting signals">+</span>
					<span class="items">
						{#each split.pros as item (item)}
							<span class="item">{item}</span>
						{/each}
					</span>
				</span>
			{/if}
			{#if split.cons.length > 0}
				<span class="section" class:divided={split.pros.length > 0}>
					<span class="section-head minus" aria-label="Differences">−</span>
					<span class="items">
						{#each split.cons as item (item)}
							<span class="item">{item}</span>
						{/each}
					</span>
				</span>
			{/if}
		</span>
	</InfoTip>
{/if}

<style>
	.rationale {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 140px;
	}

	.section {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.section.divided {
		padding-top: 6px;
		border-top: 1px solid var(--color-outline-variant);
	}

	.section-head {
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 700;
		line-height: 14px;
	}

	.section-head.plus {
		color: var(--color-class-bio);
	}

	.section-head.minus {
		color: var(--color-error);
	}

	.items {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-left: 8px;
	}

	.item {
		display: block;
		color: var(--color-on-surface);
	}
</style>
