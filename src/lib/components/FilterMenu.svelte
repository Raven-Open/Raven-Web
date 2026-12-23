<script lang="ts" generics="T extends string">
	import { onDestroy, onMount } from 'svelte';
	import { keepInViewport } from '$lib/actions/keepInViewport';

	interface FilterSection {
		group: string;
		/** The first option means "no filter". */
		options: { value: string; label: string }[];
		value: string;
		onSelect: (value: string) => void;
	}

	interface FilterSearch {
		value: string;
		placeholder?: string;
		label?: string;
		onInput: (value: string) => void;
		/** When true, the search field is shown only on phones (<= 639px). */
		mobileOnly?: boolean;
	}

	interface FilterFooterAction {
		label: string;
		count?: number;
		onClick: () => void;
	}

	interface Props {
		/** Accessible name of the popover, e.g. "Filter classes". */
		label: string;
		/** Heading above the pills, e.g. "Source". */
		group?: string;
		/** The first option means "no filter". */
		options?: { value: T; label: string }[];
		value?: T;
		/** Multi-section mode: several groups inside the one popover. */
		sections?: FilterSection[];
		/** Optional search input rendered at the top of the popover. */
		search?: FilterSearch;
		/** Optional secondary action rendered below a hairline divider at the bottom. */
		footerAction?: FilterFooterAction;
	}

	let {
		label,
		group = '',
		options = [],
		value = $bindable(),
		sections,
		search,
		footerAction
	}: Props = $props();

	let isPhone = $state(false);
	onMount(() => {
		if (typeof window === 'undefined' || !window.matchMedia) return;
		const mq = window.matchMedia('(max-width: 639px)');
		isPhone = mq.matches;
		const onChange = (e: MediaQueryListEvent) => (isPhone = e.matches);
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	let open = $state(false);
	let mounted = $state(false);
	let closing = $state(false);
	let closeTimer: ReturnType<typeof setTimeout> | undefined;
	let rootEl = $state<HTMLDivElement | null>(null);
	let buttonEl = $state<HTMLButtonElement | null>(null);
	let menuEl = $state<HTMLDivElement | null>(null);
	const uid = $props.id();

	function openMenu() {
		clearTimeout(closeTimer);
		closing = false;
		mounted = true;
		open = true;
	}

	function closeMenu() {
		if (!open && (!mounted || closing)) return;
		open = false;
		closing = true;
		clearTimeout(closeTimer);
		closeTimer = setTimeout(finishClose, 180);
	}

	function finishClose() {
		if (!closing) return;
		clearTimeout(closeTimer);
		closing = false;
		mounted = false;
	}

	function onMenuAnimationEnd(event: AnimationEvent) {
		if (
			closing &&
			event.target === menuEl &&
			(event.animationName.includes('filter-pop-out') ||
				event.animationName.includes('filter-fade-out'))
		) {
			finishClose();
		}
	}

	function toggleMenu() {
		if (open) closeMenu();
		else openMenu();
	}

	onDestroy(() => {
		clearTimeout(closeTimer);
	});

	const searchActive = $derived(
		!!search && search.value.trim().length > 0 && (!search.mobileOnly || isPhone)
	);

	const activeCount = $derived(
		(sections
			? sections.filter((sec) => sec.value !== sec.options[0]?.value).length
			: options.length > 0 && value !== options[0].value
				? 1
				: 0) + (searchActive ? 1 : 0)
	);

	function clearAll() {
		if (search && search.value && (!search.mobileOnly || isPhone)) search.onInput('');
		if (sections) {
			for (const sec of sections) {
				if (sec.value !== sec.options[0]?.value) sec.onSelect(sec.options[0].value);
			}
		} else if (options.length > 0) {
			value = options[0].value;
		}
	}

	function handleFooterAction() {
		if (!footerAction) return;
		const action = footerAction.onClick;
		closeMenu();
		buttonEl?.focus();
		action();
	}

	function onWindowClick(event: MouseEvent) {
		if (open && rootEl && !event.composedPath().includes(rootEl)) closeMenu();
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			closeMenu();
			buttonEl?.focus();
		}
	}

	function onFocusOut(event: FocusEvent) {
		const next = event.relatedTarget;
		if (next instanceof Node && rootEl && !rootEl.contains(next)) closeMenu();
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

<div class="filter" bind:this={rootEl} onfocusout={onFocusOut}>
	<button
		bind:this={buttonEl}
		type="button"
		class="filter-btn"
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-controls={open ? `${uid}-menu` : undefined}
		onclick={toggleMenu}
	>
		<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
			<circle cx="15" cy="7" r="2" />
			<circle cx="9" cy="17" r="2" />
		</svg>
		<span>Filter</span>
		{#if activeCount > 0}
			{#key activeCount}
				<span class="filter-count tabular-nums">{activeCount}<span class="sr-only"> active</span></span>
			{/key}
		{/if}
	</button>

	{#if mounted}
		<div
			bind:this={menuEl}
			id={`${uid}-menu`}
			class="filter-menu"
			class:closing
			role="dialog"
			aria-label={label}
			use:keepInViewport
			onanimationend={onMenuAnimationEnd}
		>
			{#if search}
				<div class="group" class:mobile-only={search.mobileOnly}>
					<label class="group-label" for={`${uid}-search`}>{search.label ?? 'Search'}</label>
					<input
						id={`${uid}-search`}
						type="search"
						class="input filter-search-input"
						placeholder={search.placeholder ?? ''}
						value={search.value}
						oninput={(e) => search.onInput(e.currentTarget.value)}
					/>
				</div>
				<hr class="divider" class:mobile-only={search.mobileOnly} />
			{/if}
			{#if sections}
				{#each sections as sec, i (sec.group)}
					{#if i > 0}<hr class="divider" />{/if}
					<div class="group" role="group" aria-labelledby={`${uid}-group-${i}`}>
						<span class="group-label" id={`${uid}-group-${i}`}>{sec.group}</span>
						<div class="pills">
							{#each sec.options as option (option.value)}
								<button
									type="button"
									class="pill"
									aria-pressed={sec.value === option.value}
									onclick={() => sec.onSelect(option.value)}
								>
									{option.label}
								</button>
							{/each}
						</div>
					</div>
				{/each}
				{#if activeCount > 0}
					<div class="menu-foot">
						<button type="button" class="clear" onclick={clearAll}>Clear all</button>
					</div>
				{/if}
			{:else}
				<div class="group" role="group" aria-labelledby={`${uid}-group`}>
					<span class="group-label" id={`${uid}-group`}>{group}</span>
					<div class="pills">
						{#each options as option (option.value)}
							<button
								type="button"
								class="pill"
								aria-pressed={value === option.value}
								onclick={() => (value = option.value)}
							>
								{option.label}
							</button>
						{/each}
					</div>
				</div>
				<div class="menu-foot">
					<button type="button" class="clear" onclick={clearAll}>Clear</button>
				</div>
			{/if}
			{#if footerAction}
				<div class="menu-footer-action">
					<button type="button" class="footer-action-btn" onclick={handleFooterAction}>
						<span class="footer-action-label">{footerAction.label}</span>
						{#if footerAction.count && footerAction.count > 0}
							<span class="footer-action-count tabular-nums">{footerAction.count}</span>
						{/if}
					</button>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.filter {
		position: relative;
		flex-shrink: 0;
	}

	.filter-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 40px;
		padding: 0 14px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-card);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
		transition:
			border-color var(--duration-state) var(--ease-state),
			background-color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	.filter-btn:hover,
	.filter-btn[aria-expanded='true'] {
		border-color: var(--color-outline);
	}

	.filter-btn:active {
		transform: scale(var(--press-scale));
	}

	.filter-count {
		min-width: 18px;
		padding: 0 5px;
		border-radius: var(--radius-full);
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		font-size: 11px;
		line-height: 18px;
		text-align: center;
		transform-origin: center;
	}

	@media (prefers-reduced-motion: no-preference) {
		.filter-count {
			animation: badge-pop var(--duration-state) var(--ease-enter);
		}
	}

	@keyframes badge-pop {
		from {
			opacity: 0;
			transform: scale(0.7);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	.filter-menu {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		z-index: 40;
		width: max-content;
		min-width: 220px;
		max-width: min(320px, calc(100vw - 16px));
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-popover);
		box-shadow: var(--shadow-floating);
		transform-origin: top left;
	}

	.filter-menu.closing {
		pointer-events: none;
	}

	@media (prefers-reduced-motion: no-preference) {
		.filter-menu {
			animation: filter-pop-in var(--duration-enter) var(--ease-enter);
		}

		.filter-menu.closing {
			animation: filter-pop-out var(--duration-exit) var(--ease-state) forwards;
		}
	}

	@keyframes filter-fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes filter-fade-out {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}

	@keyframes filter-pop-in {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@keyframes filter-pop-out {
		from {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
		to {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
		}
	}

	.group {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.group-label {
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.divider {
		margin: 0;
		border: none;
		border-top: 1px solid var(--color-outline-variant);
	}

	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.pill {
		min-height: 36px;
		padding: 0 12px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		background: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			border-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	.pill:active {
		transform: scale(var(--press-scale));
	}

	.pill[aria-pressed='true'] {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	.menu-foot {
		display: flex;
		justify-content: flex-end;
		border-top: 1px solid var(--color-outline-variant);
		padding-top: 4px;
	}

	.clear {
		min-height: 32px;
		padding: 0 6px;
		border: none;
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}

	.clear:hover {
		color: var(--color-on-surface);
	}

	.filter-search-input {
		width: 100%;
		min-width: 0;
	}

	@media (min-width: 640px) {
		.mobile-only {
			display: none;
		}
	}

	@media (pointer: coarse) {
		.filter-btn,
		.pill,
		.clear {
			min-height: 44px;
		}

		.filter-search-input {
			min-height: 44px;
			font-size: 16px;
		}
	}

	.menu-footer-action:not(:first-child) {
		border-top: 1px solid var(--color-outline-variant);
		padding-top: var(--space-xs);
	}

	.footer-action-btn {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		width: 100%;
		min-height: 44px;
		padding: 0 var(--space-sm);
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		text-align: left;
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.footer-action-btn:hover {
			background-color: var(--color-menu-hover);
		}
	}

	.footer-action-btn:active {
		transform: scale(var(--press-scale));
	}

	.footer-action-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.footer-action-label {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.footer-action-count {
		flex-shrink: 0;
		min-width: 20px;
		padding: 1px 7px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface-variant);
		font-size: 11px;
		font-weight: 600;
		line-height: 18px;
		text-align: center;
	}

	@media (prefers-reduced-motion: reduce) {
		.filter-btn,
		.pill,
		.footer-action-btn {
			transition: none;
		}

		.filter-btn:active,
		.pill:active,
		.footer-action-btn:active {
			transform: none;
		}

		.filter-menu {
			animation: filter-fade-in var(--duration-enter) var(--ease-enter);
		}

		.filter-menu.closing {
			animation: filter-fade-out var(--duration-exit) var(--ease-state) forwards;
		}
	}
</style>
