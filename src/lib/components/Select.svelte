<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';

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

	async function openMenu() {
		if (disabled) return;
		clearTimeout(closeTimer);
		closing = false;
		positionMenu();
		const currentIdx = allOptions.findIndex((o) => o.value === value && !o.disabled);
		activeIndex = currentIdx >= 0 ? currentIdx : allOptions.findIndex((o) => !o.disabled);
		mounted = true;
		open = true;
		await tick();
		scrollActiveIntoView();
	}

	function closeMenu(returnFocus = false) {
		if (!open && (!mounted || closing)) return;
		open = false;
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

	function toggle() {
		if (open) closeMenu();
		else void openMenu();
	}

	function pick(option: SelectOption) {
		if (option.disabled) return;
		const changed = value !== option.value;
		value = option.value;
		if (changed) onchange?.(option.value);
		closeMenu(true);
	}

	function moveActive(delta: number) {
		const len = allOptions.length;
		if (len === 0) return;
		let next = activeIndex;
		for (let i = 0; i < len; i++) {
			next = (next + delta + len) % len;
			if (!allOptions[next].disabled) {
				activeIndex = next;
				scrollActiveIntoView();
				return;
			}
		}
	}

	function scrollActiveIntoView() {
		if (!listEl || activeIndex < 0) return;
		const el = listEl.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
		el?.scrollIntoView({ block: 'nearest' });
	}

	function onTriggerKeydown(event: KeyboardEvent) {
		if (disabled) return;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!open) void openMenu();
			else moveActive(event.key === 'ArrowDown' ? 1 : -1);
		} else if (event.key === 'Home' && open) {
			event.preventDefault();
			activeIndex = allOptions.findIndex((o) => !o.disabled);
			scrollActiveIntoView();
		} else if (event.key === 'End' && open) {
			event.preventDefault();
			for (let i = allOptions.length - 1; i >= 0; i--) {
				if (!allOptions[i].disabled) {
					activeIndex = i;
					scrollActiveIntoView();
					break;
				}
			}
		} else if (event.key === 'Enter' || event.key === ' ') {
			if (open && activeIndex >= 0 && allOptions[activeIndex]) {
				event.preventDefault();
				pick(allOptions[activeIndex]);
			} else if (!open && event.key === ' ') {
				event.preventDefault();
				void openMenu();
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

<svelte:window
	onpointerdown={onPointerDownOutside}
	onresize={onWindowScrollOrResize}
	onscroll={onWindowScrollOrResize}
/>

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
		{#each options as o (o.value)}
			<option value={o.value} disabled={o.disabled}>{o.label}</option>
		{/each}
		{#each groups as g (g.label)}
			{#if g.label}
				<optgroup label={g.label}>
					{#each g.options as o (o.value)}
						<option value={o.value} disabled={o.disabled}>{o.label}</option>
					{/each}
				</optgroup>
			{:else}
				{#each g.options as o (o.value)}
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
					data-idx={idx}
					class="select-option"
					class:selected={value === ''}
					class:active={activeIndex === idx}
					aria-selected={value === ''}
					onmouseenter={() => (activeIndex = idx)}
					onclick={() => pick({ value: '', label: placeholder })}
				>
					<span class="option-text">{placeholder}</span>
				</button>
			{/if}

			{#each options as o, i (o.value)}
				{@const idx = (placeholder !== undefined ? 1 : 0) + i}
				<button
					type="button"
					role="option"
					data-idx={idx}
					class="select-option"
					class:selected={value === o.value}
					class:active={activeIndex === idx}
					aria-selected={value === o.value}
					disabled={o.disabled}
					onmouseenter={() => (activeIndex = idx)}
					onclick={() => pick(o)}
				>
					<span class="option-text">{o.label}</span>
				</button>
			{/each}

			{#each groups as g, gi (g.label)}
				{@const groupOffset =
					(placeholder !== undefined ? 1 : 0) +
					options.length +
					groups.slice(0, gi).reduce((acc, prev) => acc + prev.options.length, 0)}
				<div class="select-group" role="group" aria-label={g.label || undefined}>
					{#if g.label}
						<div class="select-group-label">{g.label}</div>
					{/if}
					{#each g.options as o, oi (o.value)}
						{@const idx = groupOffset + oi}
						<button
							type="button"
							role="option"
							data-idx={idx}
							class="select-option"
							class:selected={value === o.value}
							class:active={activeIndex === idx}
							aria-selected={value === o.value}
							disabled={o.disabled}
							onmouseenter={() => (activeIndex = idx)}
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
		transition: background-color var(--duration-state) var(--ease-state);
	}

	.select-option:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.select-option.active:not(:disabled),
	.select-option:hover:not(:disabled) {
		background-color: var(--color-surface-container-high);
	}

	.select-option.selected {
		background-color: var(--color-surface-variant);
		font-weight: 600;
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
