<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import EmptyState from './EmptyState.svelte';
	import GradeValue from './GradeValue.svelte';
	import { formatGradeChangeLine } from '$lib/notifications/helpers';
	import { notificationsStore } from '$lib/stores/notifications.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { resolveClassColorVar } from '$lib/styles/classColors';

	let open = $state(false);
	let rootEl = $state<HTMLElement | null>(null);
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let nowMs = $state(Date.now());

	const unreadCount = $derived(notificationsStore.unreadCount);
	const items = $derived(notificationsStore.items);
	const buttonLabel = $derived(
		unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
	);

	onMount(() => {
		void notificationsStore.load();
	});

	afterNavigate(() => {
		open = false;
	});

	function toggle() {
		nowMs = Date.now();
		open = !open;
		if (open) {
			void notificationsStore.load(true);
		}
	}

	function close(restoreFocus = false) {
		if (!open) return;
		open = false;
		if (restoreFocus) triggerEl?.focus();
	}

	function onWindowClick(event: MouseEvent) {
		if (open && rootEl && !event.composedPath().includes(rootEl)) {
			close(false);
		}
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			event.preventDefault();
			close(true);
		}
	}

	function handleMarkAllRead() {
		void notificationsStore.markAllRead();
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

<div class="bell-wrap" bind:this={rootEl}>
	<button
		bind:this={triggerEl}
		type="button"
		class="bell-btn"
		aria-label={buttonLabel}
		aria-expanded={open}
		aria-haspopup="dialog"
		onclick={toggle}
	>
		<svg
			viewBox="0 0 24 24"
			width="20"
			height="20"
			fill="none"
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			focusable="false"
		>
			<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
			<path d="M13.73 21a2 2 0 0 1-3.46 0" />
		</svg>
		{#if unreadCount > 0}
			<span class="unread-dot" aria-hidden="true"></span>
		{/if}
	</button>

	{#if open}
		<div class="popover" role="dialog" aria-label="Grade change notifications">
			<header class="popover-head">
				<h2 class="popover-title">Notifications</h2>
				{#if unreadCount > 0}
					<button type="button" class="mark-read-btn" onclick={handleMarkAllRead}>
						Mark all read
					</button>
				{/if}
			</header>

			{#if notificationsStore.error}
				<p class="popover-error" role="alert">{notificationsStore.error}</p>
			{/if}

			{#if items.length === 0}
				<div class="empty-wrap">
					<EmptyState message="No recent grade changes." />
				</div>
			{:else}
				<ul class="item-list">
					{#each items as item (item.id)}
						{@const line = formatGradeChangeLine(item, nowMs)}
						{@const dotColor = resolveClassColorVar(
							item.course_id ?? item.course_gu,
							item.class_name,
							privacyStore.classColors
						)}
						{@const href = item.course_id
							? `/classes/${encodeURIComponent(item.course_id)}`
							: null}
						<li class="item-row" class:unread={item.unread}>
							{#if href}
								<a
									class="notif-link"
									{href}
									data-sveltekit-preload-data="hover"
									onclick={() => close(false)}
								>
									<span class="sr-only">Open {item.class_name}: {line.title}</span>
								</a>
							{/if}
							<span class="class-dot" style:background-color={dotColor} aria-hidden="true"></span>
							<span class="item-body">
								<span class="item-top">
									<span class="item-class">{item.class_name}</span>
									{#if line.time}
										<span class="item-time tabular-nums">{line.time}</span>
									{/if}
								</span>
								<span class="item-title">
									{line.title}{#if line.score}{' · '}<span class="grade-slot"><GradeValue value={line.score} ariaLabel="Reveal score" /></span>{/if}
								</span>
								{#if line.diff || line.why}
									<span class="item-meta">
										{#if line.diff}
											<span class="grade-slot"><GradeValue value={line.diff} ariaLabel="Reveal percent change" /></span>
										{/if}
										{#if line.diff && line.why}{' '}{/if}
										{#if line.why}
											<span>{line.why}</span>
										{/if}
									</span>
								{/if}
							</span>
							{#if item.unread}
								<span class="row-unread-dot" aria-hidden="true"></span>
								<span class="sr-only">Unread</span>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>

<style>
	.bell-wrap {
		position: relative;
		display: inline-flex;
		align-items: center;
		flex-shrink: 0;
	}

	.bell-btn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		min-width: 44px;
		min-height: 44px;
		padding: 0;
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
		transition: transform var(--duration-state) var(--ease-state);
		-webkit-tap-highlight-color: transparent;
	}

	.bell-btn:active {
		transform: scale(var(--press-scale));
	}

	@media (hover: hover) and (pointer: fine) {
		.bell-btn:hover {
			color: var(--color-on-surface);
			background-color: var(--color-surface-container-high);
		}
	}

	.bell-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.unread-dot {
		position: absolute;
		top: 10px;
		right: 10px;
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		background-color: var(--color-primary);
		box-shadow: 0 0 0 2px var(--color-card);
	}

	.popover {
		position: absolute;
		top: calc(100% + var(--space-xs));
		right: 0;
		z-index: 40;
		width: min(360px, calc(100vw - 2 * var(--space-md)));
		max-height: min(460px, 70dvh);
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-popover);
		box-shadow: var(--shadow-floating);
		transform-origin: top right;
		animation: popover-enter var(--duration-enter) var(--ease-enter);
	}

	@keyframes popover-enter {
		from {
			opacity: 0;
			transform: scale(0.96);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.popover {
			animation: popover-fade var(--duration-enter) var(--ease-state);
		}

		.bell-btn:active {
			transform: none;
		}
	}

	@keyframes popover-fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	.popover-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: var(--space-compact) var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.popover-title {
		margin: 0;
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 600;
		line-height: 1.25;
		color: var(--color-on-surface);
	}

	.mark-read-btn {
		min-height: 32px;
		padding: var(--space-xs) var(--space-sm);
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-primary);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		line-height: 1.2;
		cursor: pointer;
	}

	.mark-read-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.mark-read-btn:hover {
			background-color: var(--color-surface-container-high);
		}
	}

	.popover-error {
		margin: 0;
		padding: var(--space-sm) var(--space-md);
		color: var(--color-error);
		font-size: 13px;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.empty-wrap {
		padding: 0 var(--space-md);
	}

	.item-list {
		list-style: none;
		margin: 0;
		padding: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.item-list > li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.item-row {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: var(--space-compact);
		min-height: 48px;
		padding: var(--space-compact) var(--space-md);
		color: var(--color-on-surface);
	}

	.notif-link {
		position: static;
		color: inherit;
		text-decoration: none;
	}

	.notif-link::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	.notif-link:focus-visible::after {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.item-row:has(.notif-link:hover) {
			background-color: var(--color-surface-container-high);
		}
	}

	.grade-slot {
		position: relative;
		z-index: 1;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}

	.class-dot {
		flex-shrink: 0;
		width: 8px;
		height: 8px;
		margin-top: 6px;
		border-radius: var(--radius-full);
	}

	.item-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.item-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.item-class {
		min-width: 0;
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.item-time {
		flex-shrink: 0;
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.item-title {
		font-size: 14px;
		font-weight: 500;
		line-height: 1.35;
		color: var(--color-on-surface);
		overflow-wrap: anywhere;
	}

	.item-meta {
		font-size: 13px;
		line-height: 1.35;
		color: var(--color-on-surface-variant);
	}

	.row-unread-dot {
		flex-shrink: 0;
		width: 7px;
		height: 7px;
		margin-top: 7px;
		border-radius: var(--radius-full);
		background-color: var(--color-primary);
	}
</style>
