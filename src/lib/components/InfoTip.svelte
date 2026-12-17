<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		text?: string;
		label?: string;
		variant?: 'info' | 'warn';
		children?: Snippet;
	}

	let { text = '', label = 'More information', variant = 'info', children }: Props = $props();
	let open = $state(false);
	let rootEl = $state<HTMLSpanElement | null>(null);
	const uid = $props.id();

	let btnEl = $state<HTMLButtonElement | null>(null);

	const MARGIN = 8;
	const GAP = 6;

	function onWindowClick(event: MouseEvent) {
		if (!open) return;
		if (rootEl && !rootEl.contains(event.target as Node)) {
			open = false;
		}
	}

	/** Capture phase: closes the tip without also closing a Modal around it. */
	function onWindowKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			event.stopPropagation();
			event.preventDefault();
			open = false;
		}
	}

	/** Fixed-position popover in the top layer, so no dialog or scroll box can clip it. */
	function popover(node: HTMLElement) {
		function place() {
			if (!btnEl) return;
			const anchor = btnEl.getBoundingClientRect();
			const vw = document.documentElement.clientWidth;
			const vh = window.innerHeight;
			const w = node.offsetWidth;
			const h = node.offsetHeight;
			let top = anchor.bottom + GAP;
			if (top + h > vh - MARGIN && anchor.top - GAP - h >= MARGIN) top = anchor.top - GAP - h;
			top = Math.max(MARGIN, top);
			const left = Math.max(MARGIN, Math.min(anchor.left, vw - MARGIN - w));
			node.style.top = `${top}px`;
			node.style.left = `${left}px`;
		}
		function close() {
			open = false;
		}

		try {
			node.showPopover?.();
		} catch {
			// Already open or unsupported: it still renders, fixed-positioned.
		}
		place();
		window.addEventListener('resize', place);
		// Scrolling moves the button away from the tip, so close it.
		window.addEventListener('scroll', close, { capture: true, passive: true });
		return {
			destroy() {
				window.removeEventListener('resize', place);
				window.removeEventListener('scroll', close, { capture: true });
				try {
					if (node.matches(':popover-open')) node.hidePopover();
				} catch {
					// Node is already detached.
				}
			}
		};
	}
</script>

<svelte:window onclick={onWindowClick} onkeydowncapture={onWindowKeydown} />

<span class="tip-wrap" bind:this={rootEl}>
	<button
		type="button"
		class="tip-btn"
		class:warn={variant === 'warn'}
		bind:this={btnEl}
		aria-label={label}
		aria-expanded={open}
		aria-controls={uid}
		onclick={(e) => {
			e.stopPropagation();
			open = !open;
		}}
	>
		{#if variant === 'warn'}
			<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<circle cx="12" cy="12" r="9" />
				<path d="M12 8v5M12 16.5v.01" />
			</svg>
		{:else}
			<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<circle cx="12" cy="12" r="9.5" />
				<path d="M12 16v-4.5" />
				<circle cx="12" cy="8" r="0.6" fill="currentColor" stroke="none" />
			</svg>
		{/if}
	</button>

	{#if open}
		<span id={uid} role="tooltip" class="tip-pop" popover="manual" use:popover>
			{#if children}
				{@render children()}
			{:else}
				{text}
			{/if}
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
		position: relative;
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
		-webkit-tap-highlight-color: transparent;
		transition:
			color var(--duration-state) var(--ease-state),
			background-color var(--duration-state) var(--ease-state);
	}

	/* 44px touch target without shifting adjacent inline text. */
	.tip-btn::before {
		content: '';
		position: absolute;
		inset: -10px;
	}

	.tip-btn:hover,
	.tip-btn[aria-expanded='true'] {
		color: var(--color-on-surface);
		background-color: var(--color-surface-container-high);
	}

	.tip-btn.warn {
		color: var(--color-warn);
	}

	.tip-btn.warn:hover,
	.tip-btn.warn[aria-expanded='true'] {
		color: var(--color-warn);
		background-color: var(--color-warn-bg);
	}

	.tip-pop {
		position: fixed;
		inset: auto;
		margin: 0;
		overflow: visible;
		z-index: 40;
		box-shadow: var(--shadow-floating);
		width: max-content;
		max-width: min(260px, calc(100vw - 16px));
		padding: 8px 10px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-popover);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 400;
		line-height: 17px;
		white-space: normal;
		text-align: left;
	}
</style>
