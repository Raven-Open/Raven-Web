<script lang="ts">
	import { onMount, type Snippet } from 'svelte';

	interface Props {
		title: string;
		subtitle?: string;
		/** Short pill beside the title, e.g. "2 suggested". */
		badge?: string;
		onClose: () => void;
		children: Snippet;
		footer?: Snippet;
		width?: 'narrow' | 'wide';
	}

	let { title, subtitle, badge, onClose, children, footer, width = 'wide' }: Props = $props();

	const uid = $props.id();
	let dialog: HTMLDialogElement;

	onMount(() => {
		const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		dialog.showModal();
		return () => {
			dialog.close();
			if (opener?.isConnected) opener.focus();
		};
	});

	/** A click that lands on the dialog element itself is on the backdrop. */
	function onClick(event: MouseEvent) {
		if (event.target === dialog) onClose();
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Escape is the keyboard way out) -->
<dialog
	bind:this={dialog}
	class={['modal', width]}
	aria-labelledby={`${uid}-title`}
	onclick={onClick}
	oncancel={(e) => {
		e.preventDefault();
		onClose();
	}}
>
	<div class="box">
		<header class="head">
			<div class="heading">
				<div class="heading-row">
					<h2 id={`${uid}-title`} class="type-title">{title}</h2>
					{#if badge}<span class="count tabular-nums">{badge}</span>{/if}
				</div>
				{#if subtitle}<p class="type-body-sm muted modal-sub">{subtitle}</p>{/if}
			</div>
			<button type="button" class="close" aria-label="Close" onclick={onClose}>
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
					<path d="M6 6l12 12M18 6 6 18" />
				</svg>
			</button>
		</header>
		<div class="body">
			{@render children()}
		</div>
		{#if footer}
			<footer class="foot">{@render footer()}</footer>
		{/if}
	</div>
</dialog>

<style>
	:global(html:has(dialog.modal[open])) {
		overflow: hidden;
	}

	.modal {
		width: min(720px, calc(100% - 24px));
		max-height: min(calc(100dvh - 2 * var(--space-md)), 900px);
		padding: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
		color: var(--color-on-surface);
		box-shadow: var(--shadow-dialog);
		overscroll-behavior: contain;
		overflow: hidden;
	}

	.modal.narrow {
		width: min(440px, calc(100% - 24px));
	}

	.modal[open] {
		display: flex;
	}

	.modal::backdrop {
		background-color: rgb(0 0 0 / 0.55);
	}

	@media (prefers-reduced-motion: no-preference) {
		.modal[open] {
			animation: modal-in var(--duration-enter) var(--ease-enter);
		}

		.modal[open]::backdrop {
			animation: backdrop-in var(--duration-enter) var(--ease-enter);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.modal[open],
		.modal[open]::backdrop {
			animation: backdrop-in var(--duration-enter) var(--ease-enter);
		}
	}

	@keyframes modal-in {
		from {
			opacity: 0;
			transform: translateY(12px) scale(0.96);
		}
	}

	@keyframes backdrop-in {
		from {
			opacity: 0;
		}
	}

	.box {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		max-height: min(calc(100dvh - 2 * var(--space-md)), 900px);
	}

	.head,
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: 12px var(--space-md);
	}

	.head {
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.foot {
		flex-wrap: wrap;
		justify-content: flex-end;
		border-top: 1px solid var(--color-outline-variant);
	}

	.heading {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.heading-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.heading h2 {
		margin: 0;
	}

	.modal-sub {
		margin: 0;
	}

	.count {
		padding: 1px 8px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		font-size: 12px;
		font-weight: 600;
		white-space: nowrap;
	}

	.close {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		min-height: 44px;
		margin: -6px -8px -6px 0;
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.close:hover {
		color: var(--color-on-surface);
		background-color: var(--color-surface-container-high);
	}

	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--space-md);
	}
</style>
