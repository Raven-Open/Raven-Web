<script lang="ts">
	interface Props {
		text: string;
		label?: string;
		align?: 'left' | 'right' | 'center';
	}

	let { text, label = 'More information', align = 'left' }: Props = $props();
	let open = $state(false);
	let rootEl = $state<HTMLSpanElement | null>(null);
	const uid = `tip-${Math.random().toString(36).slice(2, 9)}`;

	function onWindowClick(event: MouseEvent) {
		if (!open) return;
		if (rootEl && !rootEl.contains(event.target as Node)) {
			open = false;
		}
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			open = false;
		}
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

<span class="tip-wrap" bind:this={rootEl}>
	<button
		type="button"
		class="tip-btn"
		aria-label={label}
		aria-expanded={open}
		aria-controls={uid}
		onclick={(e) => {
			e.stopPropagation();
			open = !open;
		}}
	>
		<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<circle cx="12" cy="12" r="9.5" />
			<path d="M12 16v-4.5" />
			<circle cx="12" cy="8" r="0.6" fill="currentColor" stroke="none" />
		</svg>
	</button>

	{#if open}
		<span id={uid} role="tooltip" class={['tip-pop', `align-${align}`]}>
			{text}
		</span>
	{/if}
</span>

<style>
	.tip-wrap {
		position: relative;
		display: inline-flex;
		align-items: center;
		vertical-align: middle;
	}

	.tip-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: none;
		border-radius: var(--radius-full);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
		transition:
			color var(--duration-state) var(--ease-state),
			background-color var(--duration-state) var(--ease-state);
	}

	.tip-btn:hover,
	.tip-btn[aria-expanded='true'] {
		color: var(--color-on-surface);
		background-color: var(--color-surface-container-high);
	}

	.tip-pop {
		position: absolute;
		top: calc(100% + 6px);
		z-index: 40;
		width: max-content;
		max-width: min(260px, calc(100vw - 32px));
		padding: 8px 10px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 400;
		line-height: 17px;
		white-space: normal;
		text-align: left;
	}

	:global(:root[data-theme='dark']) .tip-pop {
		background-color: var(--color-surface-container-high);
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .tip-pop {
			background-color: var(--color-surface-container-high);
		}
	}

	.align-left {
		left: 0;
	}

	.align-right {
		right: 0;
	}

	.align-center {
		left: 50%;
		transform: translateX(-50%);
	}
</style>
