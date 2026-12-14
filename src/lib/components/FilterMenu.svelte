<script lang="ts" generics="T extends string">
	import { keepInViewport } from '$lib/actions/keepInViewport';

	interface FilterSection {
		group: string;
		/** The first option means "no filter". */
		options: { value: string; label: string }[];
		value: string;
		onSelect: (value: string) => void;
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
	}

	let { label, group = '', options = [], value = $bindable(), sections }: Props = $props();

	let open = $state(false);
	let rootEl = $state<HTMLDivElement | null>(null);
	let buttonEl = $state<HTMLButtonElement | null>(null);
	const uid = $props.id();

	const activeCount = $derived(
		sections
			? sections.filter((sec) => sec.value !== sec.options[0]?.value).length
			: options.length > 0 && value !== options[0].value
				? 1
				: 0
	);

	function clearAll() {
		if (sections) {
			for (const sec of sections) {
				if (sec.value !== sec.options[0]?.value) sec.onSelect(sec.options[0].value);
			}
		} else if (options.length > 0) {
			value = options[0].value;
		}
	}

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

<div class="filter" bind:this={rootEl} onfocusout={onFocusOut}>
	<button
		bind:this={buttonEl}
		type="button"
		class="filter-btn"
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-controls={open ? `${uid}-menu` : undefined}
		onclick={() => (open = !open)}
	>
		<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
			<circle cx="15" cy="7" r="2" />
			<circle cx="9" cy="17" r="2" />
		</svg>
		<span>Filter</span>
		{#if activeCount > 0}
			<span class="filter-count tabular-nums">{activeCount}<span class="sr-only"> active</span></span>
		{/if}
	</button>

	{#if open}
		<div id={`${uid}-menu`} class="filter-menu" role="dialog" aria-label={label} use:keepInViewport>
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
	}

	.filter-btn:hover,
	.filter-btn[aria-expanded='true'] {
		border-color: var(--color-outline);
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

	@media (prefers-reduced-motion: no-preference) {
		.filter-menu {
			animation: filter-pop-in var(--duration-enter) var(--ease-enter);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.filter-menu {
			animation: filter-pop-fade var(--duration-enter) var(--ease-enter);
		}
	}

	@keyframes filter-pop-in {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
		}
	}

	@keyframes filter-pop-fade {
		from {
			opacity: 0;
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
</style>
