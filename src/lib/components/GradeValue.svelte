<script lang="ts">
	import type { Snippet } from 'svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';

	/**
	 * One grade, as text. When the student turned on "Blur grades" it becomes a soft block the size of
	 * the number (so nothing shifts) and a button that reveals it on tap, click, Enter or Space
	 * (DESIGN.md §9). Focus alone never reveals. `revealedOverride` shows it for a header "show all".
	 */
	let {
		value,
		ariaLabel = 'Reveal grade',
		class: className = '',
		revealedOverride = false,
		children
	}: {
		value: string;
		ariaLabel?: string;
		class?: string;
		revealedOverride?: boolean;
		children?: Snippet;
	} = $props();

	let revealed = $state(false);

	// Turning blur off and on again starts hidden again.
	$effect(() => {
		if (!privacyStore.blurGrades) revealed = false;
	});

	/** Inside a card link this must neither open the card nor follow the link. */
	function toggle(e: Event) {
		e.stopPropagation();
		e.preventDefault();
		revealed = !revealed;
	}

	/** Enter and Space activate the button (its click does the toggle); parents must not also act. */
	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
	}
</script>

{#if !privacyStore.blurGrades || revealedOverride}
	<span class="grade-val {className}">{#if children}{@render children()}{:else}{value}{/if}</span>
{:else}
	<button
		type="button"
		class="grade-blur-btn {className}"
		class:revealed
		aria-expanded={revealed}
		aria-label={revealed ? `${value}. Hide grade` : ariaLabel}
		onclick={toggle}
		onkeydown={onKeydown}
	>
		<!-- The real text keeps the width and height, so nothing shifts when it is revealed. -->
		<span class="grade-text" aria-hidden="true">{#if children}{@render children()}{:else}{value}{/if}</span>
	</button>
{/if}

<style>
	.grade-val {
		font-variant-numeric: tabular-nums;
	}

	.grade-blur-btn {
		position: relative;
		display: inline-block;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-variant-numeric: tabular-nums;
		letter-spacing: inherit;
		text-align: inherit;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}

	/* Hit area: a touch-sized target without changing the row's alignment. */
	.grade-blur-btn::after {
		content: '';
		position: absolute;
		inset: -12px -8px;
	}

	/* Touch: at least 44px tall even on compact table text, centered on the grade. */
	@media (pointer: coarse) {
		.grade-blur-btn::after {
			inset: auto -8px;
			top: 50%;
			min-height: 44px;
			translate: 0 -50%;
		}
	}

	.grade-text {
		display: inline-block;
		border-radius: var(--radius-sm);
		font-variant-numeric: tabular-nums;
		/* A soft neutral block: the digits are not drawn, and cannot be selected or copied. */
		color: transparent;
		background-color: var(--color-surface-container-high);
		user-select: none;
		-webkit-user-select: none;
	}

	.revealed .grade-text {
		color: inherit;
		background-color: transparent;
	}

	.grade-blur-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	/*
	 * Mouse users may peek by hovering. It waits a moment so sweeping the pointer across a list reveals
	 * nothing, and it never changes aria-expanded or what a screen reader hears.
	 */
	@media (hover: hover) and (pointer: fine) {
		.grade-blur-btn:hover .grade-text {
			color: inherit;
			background-color: transparent;
			transition:
				color 0s linear 400ms,
				background-color 0s linear 400ms;
		}
	}
</style>
