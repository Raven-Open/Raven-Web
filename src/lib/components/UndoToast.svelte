<script lang="ts">
	import { untrack } from 'svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import type { ToastState } from '$lib/ui/toast';

	/** Matches `--duration-exit`; the toast stays mounted this long so it can fade out. */
	const EXIT_MS = 150;

	/** What's on screen. It outlives `uiStore.toast` by the exit animation. */
	let shown = $state<ToastState | null>(null);
	let leaving = $state(false);
	let exitTimer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		const next = uiStore.toast;
		clearTimeout(exitTimer);
		if (next) {
			shown = next;
			leaving = false;
		} else if (untrack(() => shown)) {
			leaving = true;
			exitTimer = setTimeout(() => {
				shown = null;
				leaving = false;
			}, EXIT_MS);
		}
		return () => clearTimeout(exitTimer);
	});

	/** Adds `.in` a frame after mount so the entrance runs as a transition (global reduced motion leaves transitions alone). */
	function enter(node: HTMLElement) {
		let inner = 0;
		const outer = requestAnimationFrame(() => {
			inner = requestAnimationFrame(() => node.classList.add('in'));
		});
		return {
			destroy() {
				cancelAnimationFrame(outer);
				cancelAnimationFrame(inner);
			}
		};
	}

	// Hover holds the clock for a mouse only: on touch, "hover" would stick until the next tap.
	function onPointerEnter(event: PointerEvent) {
		if (event.pointerType === 'mouse') uiStore.pauseToast('hover');
	}

	function onPointerLeave(event: PointerEvent) {
		if (event.pointerType === 'mouse') uiStore.resumeToast('hover');
	}

	// Keyboard focus holds it too (a tap that focuses the button on some touch browsers doesn't).
	function onFocusIn(event: FocusEvent) {
		if ((event.target as Element).matches(':focus-visible')) uiStore.pauseToast('focus');
	}

	function onFocusOut() {
		uiStore.resumeToast('focus');
	}
</script>

<!-- The live region is always mounted, so a toast that appears inside it is announced. -->
<div class="toast-region" role="status" aria-live="polite" aria-atomic="true">
	{#if shown}
		{#key shown.id}
			<!-- Pointer hover only pauses the clock; the Undo button is the interactive part. -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="toast"
				class:leaving
				use:enter
				onpointerenter={onPointerEnter}
				onpointerleave={onPointerLeave}
				onfocusin={onFocusIn}
				onfocusout={onFocusOut}
			>
				<span class="message">{shown.message}</span>
				{#if shown.secondaryLabel || shown.undoLabel}
					<div class="toast-actions">
						{#if shown.secondaryLabel}
							<button
								type="button"
								class="toast-action secondary"
								onclick={() => uiStore.triggerToastSecondary()}
							>
								{shown.secondaryLabel}
							</button>
						{/if}
						{#if shown.undoLabel}
							<button type="button" class="toast-action undo" onclick={() => uiStore.triggerToastUndo()}>
								{shown.undoLabel}
							</button>
						{/if}
					</div>
				{/if}
			</div>
		{/key}
	{/if}
</div>

<style>
	/* Bottom-center, above the phone bottom nav (64 px + safe area), clear of the corner on desktop. */
	.toast-region {
		position: fixed;
		left: 0;
		right: 0;
		bottom: calc(var(--bottom-nav-h) + var(--safe-bottom) + var(--space-sm));
		z-index: 60;
		display: flex;
		justify-content: center;
		padding-inline: max(var(--space-md), var(--safe-left)) max(var(--space-md), var(--safe-right));
		pointer-events: none;
	}

	@media (min-width: 1024px) {
		.toast-region {
			bottom: calc(var(--safe-bottom) + var(--space-lg));
		}
	}

	.toast {
		pointer-events: auto;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-xs) var(--space-sm);
		max-width: 100%;
		min-height: 48px;
		padding: var(--space-xs) var(--space-xs) var(--space-xs) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-inverse-surface);
		color: var(--color-inverse-on-surface);
		box-shadow: var(--shadow-floating);
		opacity: 0;
		transform: translateY(8px);
		transition:
			opacity var(--duration-enter) var(--ease-enter),
			transform var(--duration-enter) var(--ease-enter);
	}

	.toast:global(.in) {
		opacity: 1;
		transform: translateY(0);
	}

	/* Exits are shorter than entrances. */
	.toast.leaving {
		opacity: 0;
		transform: translateY(4px);
		pointer-events: none;
		transition:
			opacity var(--duration-exit) var(--ease-enter),
			transform var(--duration-exit) var(--ease-enter);
	}

	.message {
		flex: 1 1 auto;
		min-width: 0;
		font-size: 14px;
		line-height: 20px;
		overflow-wrap: anywhere;
	}

	.toast-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-sm);
		margin-left: auto;
		max-width: 100%;
	}

	.toast-action {
		flex-shrink: 0;
		min-width: 44px;
		min-height: 44px;
		max-width: 100%;
		padding: 0 var(--space-compact);
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		text-align: center;
		overflow-wrap: anywhere;
		cursor: pointer;
		transition: background-color var(--duration-state) var(--ease-state);
	}

	.toast-action.secondary {
		color: var(--color-inverse-on-surface);
	}

	.toast-action.undo {
		color: var(--color-inverse-primary);
	}

	@media (hover: hover) and (pointer: fine) {
		.toast-action:hover {
			background-color: color-mix(in srgb, var(--color-inverse-on-surface) 12%, transparent);
		}
	}

	.toast-action:focus-visible {
		outline: 2px solid var(--color-inverse-primary);
		outline-offset: 0;
	}

	/* Reduced motion keeps the fades and drops the movement. */
	@media (prefers-reduced-motion: reduce) {
		.toast,
		.toast:global(.in),
		.toast.leaving {
			transform: none;
			transition-property: opacity;
		}
	}
</style>
