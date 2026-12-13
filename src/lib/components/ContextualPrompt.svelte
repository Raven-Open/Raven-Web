<script lang="ts">
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';

	/** Collapse time for a dismissed card; instant under reduced motion. */
	const collapse = {
		get duration() {
			return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
		}
	};
	import {
		contextualPrompt,
		readContextualDismissals,
		saveContextualDismissal,
		type ContextualFacts,
		type ContextualPromptId
	} from '$lib/prompts/contextual';

	interface Props {
		/** What the page knows. `now`, `isMobile` and the device's dismissals are added here. */
		facts: Omit<ContextualFacts, 'now' | 'isMobile' | 'dismissed'>;
		/** Show only this prompt, for a page where the other one doesn't belong. */
		only?: ContextualPromptId;
	}

	let { facts, only }: Props = $props();

	let isMobile = $state(false);
	let dismissed = $state<ContextualPromptId[]>([]);

	onMount(() => {
		dismissed = readContextualDismissals();
		const query = window.matchMedia('(max-width: 767.98px)');
		const update = () => (isMobile = query.matches);
		update();
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});

	const prompt = $derived(contextualPrompt({ ...facts, now: new Date(), isMobile, dismissed }, only));

	function dismiss(id: ContextualPromptId) {
		saveContextualDismissal(id);
		dismissed = [...dismissed, id];
	}
</script>

{#if prompt}
	<section class="contextual" aria-label={prompt.cta} out:slide={collapse}>
		<p class="type-body message">{prompt.message}</p>
		<div class="actions">
			<a href={prompt.href} class="btn btn-secondary">{prompt.cta}</a>
			<button type="button" class="btn btn-ghost" onclick={() => dismiss(prompt.id)}>Dismiss</button>
		</div>
	</section>
{/if}

<style>
	.contextual {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
		padding: var(--space-compact) var(--space-md);
		background-color: var(--color-card);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
	}

	.message {
		flex: 1 1 240px;
		min-width: 0;
		margin: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}
</style>
