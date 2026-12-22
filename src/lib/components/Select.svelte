<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import {
		EMPTY_TYPE_AHEAD,
		findTypeAheadMatch,
		isBufferActive,
		isTypeAheadKey,
		nextTypeAheadBuffer,
		type TypeAheadState
	} from '$lib/select/typeAhead';

	export interface SelectOption {
		value: string;
		label: string;
		disabled?: boolean;
	}

	export interface SelectGroup {
		label: string;
		options: SelectOption[];
	}

	interface Props {
		value?: string;
		options?: SelectOption[];
		groups?: SelectGroup[];
		placeholder?: string;
		id?: string;
		name?: string;
		disabled?: boolean;
		class?: string;
		ariaLabel?: string;
		ariaDescribedby?: string;
		ariaInvalid?: boolean | 'true' | 'false';
		onchange?: (value: string) => void;
	}

	let {
		value = $bindable(''),
		options = [],
		groups = [],
		placeholder,
		id,
		name,
		disabled = false,
		class: className = '',
		ariaLabel,
		ariaDescribedby,
		ariaInvalid,
		onchange
	}: Props = $props();

	const uid = $props.id();
	const listboxId = $derived(`${id ?? uid}-listbox`);

	let coarse = $state(false);
	let open = $state(false);
	let mounted = $state(false);
	let closing = $state(false);
	let closeTimer: ReturnType<typeof setTimeout> | undefined;
	let activeIndex = $state(-1);
	let typeAhead: TypeAheadState = EMPTY_TYPE_AHEAD;
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let listEl = $state<HTMLDivElement | null>(null);
	let menuStyle = $state('');
	let flipUp = $state(false);

	const allOptions = $derived.by<SelectOption[]>(() => {
		const flat: SelectOption[] = [];
		if (placeholder !== undefined) flat.push({ value: '', label: placeholder });
		for (const o of options) flat.push(o);
		for (const g of groups) {
			for (const o of g.options) flat.push(o);
		}
		return flat;
	});

	const selectedOption = $derived(allOptions.find((o) => o.value === value) ?? allOptions[0] ?? null);
	const selectedLabel = $derived(selectedOption?.label ?? placeholder ?? '');

	onMount(() => {
		if (typeof window === 'undefined' || !window.matchMedia) return;
		const mq = window.matchMedia('(hover: none), (pointer: coarse)');
		coarse = mq.matches;
		const onChange = (e: MediaQueryListEvent) => (coarse = e.matches);
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	onDestroy(() => {
		clearTimeout(closeTimer);
		clearTimeout(typeAheadTimer);
	});

	function positionMenu() {
		if (!triggerEl || typeof window === 'undefined') return;
		const rect = triggerEl.getBoundingClientRect();
		const gap = 6;
		const maxMenuHeight = 280;
		const spaceBelow = window.innerHeight - rect.bottom - gap - 12;
		const spaceAbove = rect.top - gap - 12;
		const shouldFlip = spaceBelow < 160 && spaceAbove > spaceBelow;
		flipUp = shouldFlip;

		const available = Math.max(120, Math.min(maxMenuHeight, shouldFlip ? spaceAbove : spaceBelow));
		const minWidth = Math.round(rect.width);
		const maxWidth = Math.max(minWidth, Math.min(420, window.innerWidth - 24));
		let left = rect.left;
		if (left + minWidth > window.innerWidth - 12) {
			left = Math.max(12, window.innerWidth - 12 - minWidth);
		}

		if (shouldFlip) {
			const bottom = window.innerHeight - rect.top + gap;
			menuStyle = `left:${Math.round(left)}px;bottom:${Math.round(bottom)}px;min-width:${minWidth}px;max-width:${maxWidth}px;max-height:${Math.round(available)}px;`;
		} else {
			const top = rect.bottom + gap;
			menuStyle = `left:${Math.round(left)}px;top:${Math.round(top)}px;min-width:${minWidth}px;max-width:${maxWidth}px;max-height:${Math.round(available)}px;`;
		}
	}

	/** Keyboard opens highlight the current choice; mouse opens highlight nothing until hovered. */
	async function openMenu(fromKeyboard = false) {
		if (disabled) return;
		clearTimeout(closeTimer);
		closing = false;
		positionMenu();
		const currentIdx = allOptions.findIndex((o) => o.value === value && !o.disabled);
		activeIndex = fromKeyboard ? (currentIdx >= 0 ? currentIdx : allOptions.findIndex((o) => !o.disabled)) : -1;
		mounted = true;
		open = true;
		await tick();
		showInTopLayer();
		listEl?.querySelector<HTMLElement>(`[data-idx="${Math.max(currentIdx, 0)}"]`)?.scrollIntoView({ block: 'nearest' });
	}

	function closeMenu(returnFocus = false) {
		if (!open && (!mounted || closing)) return;
		open = false;
		typeAhead = EMPTY_TYPE_AHEAD;
		clearTimeout(closeTimer);
		const reduced =
			typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		if (reduced) {
			mounted = false;
			closing = false;
		} else {
			closing = true;
			closeTimer = setTimeout(() => {
				mounted = false;
				closing = false;
			}, 150);
		}
		if (returnFocus) triggerEl?.focus();
	}

	function toggle(event: MouseEvent) {
		if (open) closeMenu();
		else void openMenu(event.detail === 0);
	}

	// Closed type-ahead shows each match at once but reports only the settled one, so a few
	// letters don't each start a fetch.
	const TYPE_AHEAD_CHANGE_MS = 500;
	let typeAheadTimer: ReturnType<typeof setTimeout> | undefined;
	let typeAheadFrom: string | null = null;

	function cancelTypeAheadChange() {
		clearTimeout(typeAheadTimer);
		typeAheadTimer = undefined;
		typeAheadFrom = null;
	}

	function reportTypeAheadChange() {
		const from = typeAheadFrom;
		cancelTypeAheadChange();
		if (value !== from) onchange?.(value);
	}

	function pick(option: SelectOption) {
		if (option.disabled) return;
		cancelTypeAheadChange();
		const changed = value !== option.value;
		value = option.value;
		if (changed) onchange?.(option.value);
		closeMenu(true);
	}

	function moveActive(delta: number) {
		const len = allOptions.length;
		if (len === 0) return;
		let next = activeIndex >= 0 ? activeIndex : delta > 0 ? -1 : len;
		for (let i = 0; i < len; i++) {
			next = (next + delta + len) % len;
			if (!allOptions[next].disabled) {
				activeIndex = next;
				scrollActiveIntoView();
				return;
			}
		}
	}

	/** Top layer: never clipped by overflow, never offset by a transformed ancestor, and above open dialogs. */
	function showInTopLayer() {
		if (!listEl || typeof listEl.showPopover !== 'function') return;
		try {
			if (!listEl.matches(':popover-open')) listEl.showPopover();
		} catch {
			/* Unsupported: the fixed-position fallback still works. */
		}
	}

	$effect(() => {
		if (disabled && open) closeMenu(false);
	});

	// Scroll doesn't bubble and the app scrolls inner panels, so listen in the capture phase.
	$effect(() => {
		if (!open) return;
		document.addEventListener('scroll', onWindowScrollOrResize, { capture: true, passive: true });
		return () => document.removeEventListener('scroll', onWindowScrollOrResize, { capture: true });
	});

	function scrollActiveIntoView() {
		if (!listEl || activeIndex < 0) return;
		const el = listEl.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
		el?.scrollIntoView({ block: 'nearest' });
	}

	function onTriggerKeydown(event: KeyboardEvent) {
		if (disabled) return;
		const now = Date.now();
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			typeAhead = EMPTY_TYPE_AHEAD;
			if (!open) void openMenu(true);
			else moveActive(event.key === 'ArrowDown' ? 1 : -1);
		} else if (event.key === 'Home' && open) {
			event.preventDefault();
			typeAhead = EMPTY_TYPE_AHEAD;
			activeIndex = allOptions.findIndex((o) => !o.disabled);
			scrollActiveIntoView();
		} else if (event.key === 'End' && open) {
			event.preventDefault();
			typeAhead = EMPTY_TYPE_AHEAD;
			for (let i = allOptions.length - 1; i >= 0; i--) {
				if (!allOptions[i].disabled) {
					activeIndex = i;
					scrollActiveIntoView();
					break;
				}
			}
		} else if (isTypeAheadKey(event, isBufferActive(typeAhead, now))) {
			if (event.key === ' ') event.preventDefault();
			typeAhead = nextTypeAheadBuffer(typeAhead, event.key, now);
			const currentIdx = open
				? activeIndex
				: allOptions.findIndex((o) => o.value === value && !o.disabled);
			const matchIdx = findTypeAheadMatch(allOptions, typeAhead.buffer, currentIdx);
			if (matchIdx >= 0) {
				event.preventDefault();
				const matched = allOptions[matchIdx];
				if (open) {
					activeIndex = matchIdx;
					scrollActiveIntoView();
				} else if (value !== matched.value) {
					typeAheadFrom ??= value;
					value = matched.value;
					clearTimeout(typeAheadTimer);
					typeAheadTimer = setTimeout(reportTypeAheadChange, TYPE_AHEAD_CHANGE_MS);
				}
			}
		} else if (event.key === 'Enter' || event.key === ' ') {
			typeAhead = EMPTY_TYPE_AHEAD;
			if (open && activeIndex >= 0 && allOptions[activeIndex]) {
				event.preventDefault();
				pick(allOptions[activeIndex]);
			} else if (!open && event.key === ' ') {
				event.preventDefault();
				void openMenu(true);
			}
		} else if (event.key === 'Escape' && open) {
			event.preventDefault();
			closeMenu(true);
		} else if (event.key === 'Tab' && open) {
			closeMenu(false);
		}
	}

	function onPointerDownOutside(event: PointerEvent) {
		if (!open) return;
		const path = event.composedPath();
		if (triggerEl && path.includes(triggerEl)) return;
		if (listEl && path.includes(listEl)) return;
		closeMenu(false);
	}

	function onWindowScrollOrResize(event: Event) {
		if (!open) return;
		if (listEl && event.target instanceof Node && listEl.contains(event.target)) return;
		positionMenu();
	}

	function onNativeChange(event: Event) {
		const next = (event.currentTarget as HTMLSelectElement).value;
		value = next;
		onchange?.(next);
	}
</script>

<svelte:window onpointerdown={onPointerDownOutside} onresize={onWindowScrollOrResize} />

{#if coarse}
	<select
		{id}
		{name}
		class={['select', className]}
		{value}
		{disabled}
		aria-label={ariaLabel}
		aria-describedby={ariaDescribedby}
		aria-invalid={ariaInvalid}
		onchange={onNativeChange}
	>
		{#if placeholder !== undefined}
			<option value="">{placeholder}</option>
		{/if}
		{#each options as o, i (i)}
			<option value={o.value} disabled={o.disabled}>{o.label}</option>
		{/each}
		{#each groups as g, gi (gi)}
			{#if g.label}
				<optgroup label={g.label}>
					{#each g.options as o, i (i)}
						<option value={o.value} disabled={o.disabled}>{o.label}</option>
					{/each}
				</optgroup>
			{:else}
				{#each g.options as o, i (i)}
					<option value={o.value} disabled={o.disabled}>{o.label}</option>
				{/each}
			{/if}
		{/each}
	</select>
{:else}
	{#if name}
		<input type="hidden" {name} {value} />
	{/if}
	<button
		bind:this={triggerEl}
		type="button"
		{id}
		class={['select select-trigger', className]}
		{disabled}
		role="combobox"
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-controls={mounted ? listboxId : undefined}
		aria-activedescendant={open && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
		aria-label={ariaLabel}
		aria-describedby={ariaDescribedby}
		aria-invalid={ariaInvalid}
		onclick={toggle}
		onkeydown={onTriggerKeydown}
	>
		<span class="select-label">{selectedLabel}</span>
		<svg
			class="select-chevron"
			class:open
			viewBox="0 0 24 24"
			width="20"
			height="20"
			fill="currentColor"
			aria-hidden="true"
			focusable="false"
		>
			<path d="M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z" />
		</svg>
	</button>

	{#if mounted}
		<div
			bind:this={listEl}
			id={listboxId}
			role="listbox"
			popover="manual"
			tabindex="-1"
			onmousedown={(e) => e.preventDefault()}
			onpointerleave={() => (activeIndex = -1)}
			class="select-menu"
			class:closing
			class:flip-up={flipUp}
			style={menuStyle}
		>
			{#if placeholder !== undefined}
				{@const idx = 0}
				<button
					type="button"
					role="option"
					id={`${listboxId}-${idx}`}
					tabindex="-1"
					data-idx={idx}
					class="select-option"
					class:selected={value === ''}
					class:active={activeIndex === idx}
					aria-selected={value === ''}
					onpointermove={() => (activeIndex = idx)}
					onclick={() => pick({ value: '', label: placeholder })}
				>
					<span class="option-text">{placeholder}</span>
				</button>
			{/if}

			{#each options as o, i (i)}
				{@const idx = (placeholder !== undefined ? 1 : 0) + i}
				<button
					type="button"
					role="option"
					id={`${listboxId}-${idx}`}
					tabindex="-1"
					data-idx={idx}
					class="select-option"
					class:selected={value === o.value}
					class:active={activeIndex === idx}
					aria-selected={value === o.value}
					disabled={o.disabled}
					onpointermove={() => (activeIndex = idx)}
					onclick={() => pick(o)}
				>
					<span class="option-text">{o.label}</span>
				</button>
			{/each}

			{#each groups as g, gi (gi)}
				{@const groupOffset =
					(placeholder !== undefined ? 1 : 0) +
					options.length +
					groups.slice(0, gi).reduce((acc, prev) => acc + prev.options.length, 0)}
				<div class="select-group" role="group" aria-label={g.label || undefined}>
					{#if g.label}
						<div class="select-group-label">{g.label}</div>
					{/if}
					{#each g.options as o, oi (oi)}
						{@const idx = groupOffset + oi}
						<button
							type="button"
							role="option"
							id={`${listboxId}-${idx}`}
							tabindex="-1"
							data-idx={idx}
							class="select-option"
							class:selected={value === o.value}
							class:active={activeIndex === idx}
							aria-selected={value === o.value}
							disabled={o.disabled}
							onpointermove={() => (activeIndex = idx)}
							onclick={() => pick(o)}
						>
							<span class="option-text">{o.label}</span>
						</button>
					{/each}
				</div>
			{/each}
		</div>
	{/if}
{/if}

<style>
	.select-trigger {
		display: inline-flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		height: var(--select-height, 44px);
		min-height: var(--select-height, 44px);
		padding: 0 10px 0 12px;
		text-align: left;
		cursor: pointer;
	}

	.select-trigger:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}

	.select-label {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.select-chevron {
		flex-shrink: 0;
		width: 20px;
		height: 20px;
		color: var(--color-on-surface-variant);
		transition: transform var(--duration-state) var(--ease-state);
	}

	.select-chevron.open {
		transform: rotate(180deg);
	}

	.select-menu {
		position: fixed;
		inset: auto;
		margin: 0;
		z-index: 70;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 4px;
		overflow-y: auto;
		overscroll-behavior: contain;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-popover);
		color: var(--color-on-surface);
		box-shadow: var(--shadow-floating);
		transform-origin: top center;
		animation: select-pop-in var(--duration-enter) var(--ease-enter) both;
	}

	.select-menu.flip-up {
		transform-origin: bottom center;
		animation-name: select-pop-in-up;
	}

	.select-menu.closing {
		pointer-events: none;
		animation: select-pop-out var(--duration-exit) var(--ease-state) both;
	}

	.select-menu.flip-up.closing {
		animation-name: select-pop-out-up;
	}

	@keyframes select-pop-in {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@keyframes select-pop-out {
		from {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
		to {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
		}
	}

	@keyframes select-pop-in-up {
		from {
			opacity: 0;
			transform: translateY(4px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@keyframes select-pop-out-up {
		from {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
		to {
			opacity: 0;
			transform: translateY(4px) scale(0.96);
		}
	}

	.select-group {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.select-group + .select-group {
		margin-top: 4px;
		padding-top: 4px;
		border-top: 1px solid var(--color-outline-variant);
	}

	.select-group-label {
		padding: 6px 12px 2px;
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.select-option {
		display: flex;
		align-items: center;
		width: 100%;
		padding: 8px 12px;
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		line-height: 20px;
		text-align: left;
		cursor: pointer;
	}

	.select-option:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	/* One highlight only, set by hover or arrow keys; instant like CardMenu. */
	.select-option.active:not(:disabled) {
		background-color: var(--color-menu-hover);
	}

	/* The current choice is marked with a check, not a second shade. */
	.select-option.selected {
		font-weight: 600;
	}

	.select-option::after {
		content: '';
		flex-shrink: 0;
		width: 18px;
		height: 18px;
		margin-inline-start: auto;
		padding-inline-start: 12px;
		box-sizing: content-box;
	}

	.select-option.selected::after {
		background-color: var(--color-primary);
		mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'/%3E%3C/svg%3E")
			right center / 18px 18px no-repeat;
	}

	.option-text {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	@media (prefers-reduced-motion: reduce) {
		.select-chevron {
			transition: none;
		}

		.select-menu {
			animation: select-fade-in var(--duration-enter) var(--ease-state) both;
		}

		.select-menu.closing {
			animation: select-fade-out var(--duration-exit) var(--ease-state) both;
		}
	}

	@keyframes select-fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes select-fade-out {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}
</style>
