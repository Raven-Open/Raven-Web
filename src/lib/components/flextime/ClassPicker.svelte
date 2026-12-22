<script lang="ts">
	import type { Snippet } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import { classMeta, safeFlexImageUrl } from '$lib/flextime/helpers';
	import { fadeDuration, flipDuration } from '$lib/ui/motion';

	export interface ClassPickerItem {
		key: string | number;
		activity_id: number;
		name: string;
		teacher: string | null;
		location: string | null;
		image_url?: string | null;
		/** Optional detail appended after teacher · room, e.g. "30 seats" or "12/30 registered". */
		metaSuffix?: string;
		/** Visual and semantic state for the row. */
		state?: 'selected' | 'registered' | 'full' | 'restricted';
		/** True when the row cannot be chosen right now. */
		disabled?: boolean;
		/** Label shown on the trailing button (register mode) or text indicator (pick mode). */
		actionLabel?: string;
		/** Extra sr-only context appended to the action button in register mode. */
		ariaSuffix?: string;
		/** When true, dims the row (e.g. restricted or full class). */
		muted?: boolean;
	}

	interface Props {
		items: ClassPickerItem[];
		/** Controlled search input text. */
		query?: string;
		searchPlaceholder?: string;
		searchLabel?: string;
		emptyText?: string;
		/** Optional maximum height for the scrollable list inside compact modal forms. */
		maxHeight?: string;
		/**
		 * `pick`: whole row is a button (Default class and Pre-registration).
		 * `register`: explicit trailing primary button so scrolling never triggers a live sign-up (PeriodPicker).
		 */
		mode?: 'pick' | 'register';
		/** Animates reordering when toggling filters (used in register mode). */
		animateList?: boolean;
		/** Optional control rendered beside the search input (e.g. "Show open only" switch). */
		toolbarEnd?: Snippet;
		onSelect: (item: ClassPickerItem) => void;
	}

	let {
		items,
		query = $bindable(''),
		searchPlaceholder = 'Search classes or teachers',
		searchLabel = 'Search classes',
		emptyText = 'No class matches that.',
		maxHeight,
		mode = 'pick',
		animateList = false,
		toolbarEnd,
		onSelect
	}: Props = $props();

	let failedImages = $state<Record<string, true>>({});

	function metaLine(item: ClassPickerItem): string {
		return [classMeta(item), item.metaSuffix].filter(Boolean).join(' · ');
	}
</script>

<div class="picker">
	<div class="toolbar">
		<input
			class="input search-input"
			type="search"
			placeholder={searchPlaceholder}
			aria-label={searchLabel}
			bind:value={query}
		/>
		{#if toolbarEnd}
			{@render toolbarEnd()}
		{/if}
	</div>

	{#if items.length === 0}
		<p class="type-body-sm muted empty-line" role="status">{emptyText}</p>
	{:else if mode === 'register'}
		{#snippet registerRowContent(item: ClassPickerItem)}
			{@const thumb = safeFlexImageUrl(item.image_url)}
			{@const meta = metaLine(item)}
			{#if thumb && !failedImages[thumb]}
				<img
					class="thumb"
					src={thumb}
					alt=""
					width="40"
					height="40"
					loading="lazy"
					decoding="async"
					referrerpolicy="no-referrer"
					onerror={() => (failedImages[thumb] = true)}
				/>
			{/if}
			<div class="row-text">
				<span class="type-label">{item.name}</span>
				{#if meta}
					<span class="type-body-sm muted tabular-nums">{meta}</span>
				{/if}
			</div>
			{#if item.state === 'registered'}
				<span class="state-pill state-pill-on">Registered</span>
			{:else if item.state === 'restricted'}
				<span class="state-pill">Restricted</span>
			{:else if item.state === 'full'}
				<span class="state-pill">Full</span>
			{:else}
				<button
					type="button"
					class="btn btn-primary btn-sm action-btn"
					disabled={item.disabled}
					onclick={() => onSelect(item)}
				>
					{item.actionLabel ?? 'Register'}
					{#if item.ariaSuffix}<span class="sr-only">{item.ariaSuffix}</span>{/if}
				</button>
			{/if}
		{/snippet}

		{#if animateList}
			<ul class="list scroll-contain" style:max-height={maxHeight}>
				{#each items as item (item.key)}
					<li
						class={['row', item.muted && 'off']}
						animate:flip={{ duration: flipDuration(200) }}
						in:fade={{ duration: fadeDuration(140) }}
					>
						{@render registerRowContent(item)}
					</li>
				{/each}
			</ul>
		{:else}
			<ul class="list scroll-contain" style:max-height={maxHeight}>
				{#each items as item (item.key)}
					<li class={['row', item.muted && 'off']}>
						{@render registerRowContent(item)}
					</li>
				{/each}
			</ul>
		{/if}
	{:else}
		<div class="list scroll-contain" style:max-height={maxHeight}>
			{#each items as item (item.key)}
				{@const selected = item.state === 'selected'}
				{@const thumb = safeFlexImageUrl(item.image_url)}
				{@const meta = metaLine(item)}
				<button
					type="button"
					class={['row', 'row-btn', selected && 'selected', item.muted && 'off']}
					aria-pressed={selected}
					disabled={item.disabled}
					onclick={() => onSelect(item)}
				>
					{#if thumb && !failedImages[thumb]}
						<img
							class="thumb"
							src={thumb}
							alt=""
							width="40"
							height="40"
							loading="lazy"
							decoding="async"
							referrerpolicy="no-referrer"
							onerror={() => (failedImages[thumb] = true)}
						/>
					{/if}
					<span class="row-text">
						<span class="type-label">{item.name}</span>
						{#if meta}
							<span class="type-body-sm muted tabular-nums">{meta}</span>
						{/if}
					</span>
					<span class={['type-body-sm', 'trailing', !selected && 'muted']} aria-hidden="true">
						{item.actionLabel ?? (selected ? 'Selected' : 'Choose')}
					</span>
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm) var(--space-md);
		min-width: 0;
	}

	.search-input {
		flex: 1 1 12rem;
		min-width: 0;
	}

	.empty-line {
		margin: 0;
		padding-block: var(--space-xs);
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		list-style: none;
		margin: 0;
		padding: 2px;
		overflow-y: auto;
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		width: 100%;
		min-height: 48px;
		padding: var(--space-sm) var(--space-compact);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-card);
		color: inherit;
		font: inherit;
		text-align: left;
		min-width: 0;
	}

	.row.off {
		opacity: 0.7;
	}

	.row-btn {
		cursor: pointer;
	}

	.row-btn:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}

	@media (hover: hover) and (pointer: fine) {
		.row-btn:hover:not(:disabled) {
			background-color: var(--color-surface-container-low);
			border-color: var(--color-outline);
		}
	}

	.row-btn.selected {
		border-color: var(--color-primary);
		background-color: var(--color-surface-container);
	}

	.row-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.trailing {
		flex-shrink: 0;
		white-space: nowrap;
	}

	.action-btn {
		flex-shrink: 0;
	}

	@media (pointer: coarse) {
		.action-btn {
			min-height: 44px;
		}
	}

	.thumb {
		flex-shrink: 0;
		width: 40px;
		aspect-ratio: 1;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-sm);
		object-fit: cover;
		background-color: var(--color-surface-container-low);
	}
</style>
