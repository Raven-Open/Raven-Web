<script lang="ts">
	interface Props {
		/** Accessible name of the button, e.g. "Options for Biology". */
		label: string;
		action: string;
		onAction: () => void;
	}

	let { label, action, onAction }: Props = $props();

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
		<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
			<circle cx="12" cy="5" r="1.7" />
			<circle cx="12" cy="12" r="1.7" />
			<circle cx="12" cy="19" r="1.7" />
		</svg>
	</button>
	{#if open}
		<div class="pop">
			<button
				type="button"
				class="item"
				onclick={() => {
					open = false;
					onAction();
				}}
			>
				{action}
			</button>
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
		top: calc(100% + 4px);
		right: 0;
		z-index: 18;
		width: max-content;
		padding: 4px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-popover);
	}

	.item {
		min-height: 40px;
		padding: 0 14px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		cursor: pointer;
	}

	.item:hover {
		background-color: var(--color-surface-container-high);
	}

	@media (max-width: 767px) {
		.kebab {
			width: 44px;
			height: 44px;
			margin: -6px -4px 0 0;
		}
	}
</style>
