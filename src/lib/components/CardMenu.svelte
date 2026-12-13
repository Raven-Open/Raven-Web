<script lang="ts">
	interface Props {
		/** Accessible name of the button, e.g. "Options for Biology". */
		label: string;
		actions: { label: string; onSelect: () => void }[];
	}

	let { label, actions }: Props = $props();

	let open = $state(false);
	let rootEl = $state<HTMLDivElement | null>(null);
	let buttonEl = $state<HTMLButtonElement | null>(null);

	function onWindowClick(event: MouseEvent) {
		if (open && rootEl && !event.composedPath().includes(rootEl)) open = false;
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			open = false;
			buttonEl?.focus();
		}
	}

	/** Scrolls just enough to show a menu opened near the bottom of the screen. */
	function reveal(node: HTMLElement) {
		node.scrollIntoView({ block: 'nearest' });
	}

	function onFocusOut(event: FocusEvent) {
		const next = event.relatedTarget;
		if (next instanceof Node && rootEl && !rootEl.contains(next)) open = false;
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

<div class="menu" bind:this={rootEl} onfocusout={onFocusOut}>
	<button
		bind:this={buttonEl}
		type="button"
		class="kebab"
		aria-label={label}
		aria-expanded={open}
		onclick={() => (open = !open)}
	>
		<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
			<circle cx="12" cy="5" r="1.7" />
			<circle cx="12" cy="12" r="1.7" />
			<circle cx="12" cy="19" r="1.7" />
		</svg>
	</button>
	{#if open}
		<div class="pop" use:reveal>
			{#each actions as action (action.label)}
				<button
					type="button"
					class="item"
					onclick={() => {
						open = false;
						// The item is about to disappear; keep keyboard focus on the menu's button.
						buttonEl?.focus();
						action.onSelect();
					}}
				>
					{action.label}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.menu {
		position: relative;
	}

	.kebab {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.kebab:hover,
	.kebab[aria-expanded='true'] {
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface);
	}

	.pop {
		position: absolute;
		top: calc(100% + var(--space-xs));
		right: 0;
		z-index: 18;
		display: flex;
		flex-direction: column;
		width: max-content;
		padding: var(--space-xs);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-popover);
		box-shadow: var(--shadow-floating);
		transform-origin: top right;
		scroll-margin-block: 56px 8px;
	}

	@media (prefers-reduced-motion: no-preference) {
		.pop {
			animation: pop-in var(--duration-enter) var(--ease-enter);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pop {
			animation: pop-fade var(--duration-enter) var(--ease-enter);
		}
	}

	@keyframes pop-in {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
		}
	}

	@keyframes pop-fade {
		from {
			opacity: 0;
		}
	}

	.item {
		min-height: 40px;
		padding: 0 14px;
		border: none;
		border-radius: calc(var(--radius-md) - var(--space-xs));
		background: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		text-align: left;
		cursor: pointer;
	}

	.item:hover {
		background-color: var(--color-surface-container-high);
	}

	/* Clear of the bottom nav. */
	@media (max-width: 1023px) {
		.pop {
			scroll-margin-bottom: calc(72px + env(safe-area-inset-bottom));
		}
	}

	@media (max-width: 767px) {
		.kebab {
			width: 44px;
			min-height: 44px;
			margin: -6px -4px 0 0;
		}
	}
</style>
