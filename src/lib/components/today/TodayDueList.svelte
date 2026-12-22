<script lang="ts">
	import { tick } from 'svelte';
	import { resolveClassColorVar, transitionNameFromHref } from '$lib/styles/classColors';
	import { isIgnorableDueItem } from '$lib/due/ignored';
	import { formatDueCompact } from '$lib/format';
	import { resolveDueItemHref } from '$lib/components/due/helpers';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import type { DuePatternMatchHint } from '$lib/api/ignores';
	import type { TestSignalDto } from '$lib/api/today';
	import { isEffectiveTest } from './weekAhead';
	import { groupDue, type DueItemLike, type TodayGroup } from './helpers';
	import { testChipAriaLabel, testChipLabel, testChipMode } from './testChip';

	type TodayListItem = DueItemLike & {
		assignment_href?: string | null;
		sources?: readonly string[];
		classroom_url?: string | null;
		gc_coursework_id?: string | null;
		sv_assignment_id?: string | null;
		category_name?: string | null;
		pattern_match?: DuePatternMatchHint | null;
	};

	interface Props {
		items?: readonly TodayListItem[];
		groups?: readonly TodayGroup<TodayListItem>[];
		onIgnore?: (item: TodayListItem) => void;
		notATestIds?: ReadonlySet<string>;
		/** Records the student's vote: `-1` = not a test, `1` = a test. Without it the chip is a plain badge. */
		onTestVote?: (item: TodayListItem, vote: -1 | 1) => void;
		testSignals?: Record<string, TestSignalDto>;
	}

	let { items = [], groups: groupsOverride, onIgnore, notATestIds, onTestVote, testSignals }: Props = $props();

	const groups = $derived(groupsOverride ?? groupDue(items));

	/** The row whose "Test?" question is open. Only one at a time. */
	let askId = $state<string | null>(null);
	let askChip = $state<HTMLButtonElement | null>(null);

	function closeAsk(returnFocus = false) {
		const chip = askChip;
		askId = null;
		askChip = null;
		if (returnFocus) chip?.focus();
	}

	async function answer(item: TodayListItem, vote: -1 | 1) {
		const chip = askChip;
		const row = chip?.closest('.row') ?? null;
		closeAsk(false);
		onTestVote?.(item, vote);
		await tick();
		if (chip?.isConnected) {
			chip.focus();
		} else {
			row?.querySelector<HTMLAnchorElement>('.row-link')?.focus();
		}
	}

	function onChipClick(item: TodayListItem, mode: 'ask' | 'remove', chip: HTMLButtonElement) {
		if (mode === 'remove') {
			onTestVote?.(item, -1);
			return;
		}
		if (askId === item.id) {
			closeAsk();
			return;
		}
		askId = item.id;
		askChip = chip;
	}

	function onWindowClick(event: MouseEvent) {
		if (askId === null) return;
		const target = event.target as Node;
		if (askChip?.contains(target)) return;
		if ((target as Element).closest?.('.ask-pop')) return;
		closeAsk();
	}

	/** Capture phase, so Escape closes the question without leaving the page. */
	function onWindowKeydown(event: KeyboardEvent) {
		if (askId !== null && event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeAsk(true);
		}
	}

	/** Top-layer, fixed under the chip, so no clipped row can hide it; closes when the page scrolls. */
	function placeAsk(node: HTMLElement) {
		const GAP = 6;
		const MARGIN = 8;
		function place() {
			if (!askChip) return;
			const anchor = askChip.getBoundingClientRect();
			const vw = document.documentElement.clientWidth;
			const vh = window.innerHeight;
			const w = node.offsetWidth;
			const h = node.offsetHeight;
			let top = anchor.bottom + GAP;
			if (top + h > vh - MARGIN && anchor.top - GAP - h >= MARGIN) top = anchor.top - GAP - h;
			top = Math.max(MARGIN, top);
			const left = Math.max(MARGIN, Math.min(anchor.right - w, vw - MARGIN - w));
			node.style.top = `${top}px`;
			node.style.left = `${left}px`;
		}
		const close = () => closeAsk();
		try {
			node.showPopover?.();
		} catch {
			// Already open or unsupported: it still renders, fixed-positioned.
		}
		place();
		node.querySelector<HTMLButtonElement>('button')?.focus();
		window.addEventListener('resize', place);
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

{#each groups as group (group.bucket)}
	{@const headingLabel =
		group.bucket === 'today'
			? group.label === 'Today'
				? 'Due today'
				: `Due ${group.label}`
			: group.label}
	<section class="group" aria-labelledby="today-{group.bucket}">
		<h2 id="today-{group.bucket}" class="type-label group-title" class:overdue={group.bucket === 'overdue'}>
			{headingLabel}
		</h2>
		<ul class="rows">
			{#each group.items as item (item.id)}
				{@const dueText =
					group.bucket === 'overdue'
						? formatDueCompact(item.due_at, { includeDuePrefix: false, shortToday: true })
						: formatDueCompact(item.due_at, { timeOnly: true })}
				{@const href = resolveDueItemHref(item)}
				{@const tName = transitionNameFromHref(href)}
				{@const ignorable =
					group.bucket === 'overdue' &&
					!!onIgnore &&
					isIgnorableDueItem({
						bucket: group.bucket,
						sources: item.sources ?? [],
						classroom_url: item.classroom_url,
						is_missing: item.is_missing
					})}
				<li>
					<div class="row">
						<span
							class="dot"
							style:background-color={resolveClassColorVar(item.course_id, item.class_name, privacyStore.classColors)}
							aria-hidden="true"
						></span>
						<span class="text">
							<a
								class="type-body title row-link"
								{href}
								style:view-transition-name={tName && uiStore.activeTitleTransition === tName ? tName : undefined}
								onpointerdown={() => {
									if (tName) uiStore.armTitleTransition(tName);
								}}
								onclick={() => {
									if (tName) uiStore.armTitleTransition(tName);
								}}
								data-sveltekit-preload-data="hover"
								data-sveltekit-preload-code="viewport"
							>
								{item.title}
							</a>
							<span class="type-body-sm muted class-name">{item.class_name}</span>
						</span>
						{#if isEffectiveTest(item, testSignals, notATestIds)}
							{#if onTestVote}
								{@const mode = testChipMode(testSignals?.[item.id])}
								<button
									type="button"
									class="test-pill"
									aria-label={testChipAriaLabel(mode, item.title)}
									aria-haspopup={mode === 'ask' ? 'dialog' : undefined}
									aria-expanded={mode === 'ask' ? askId === item.id : undefined}
									onclick={(e) => onChipClick(item, mode, e.currentTarget)}
								>
									{testChipLabel(mode)}
								</button>
								{#if mode === 'ask' && askId === item.id}
									<div
										class="ask-pop"
										role="dialog"
										aria-label={`Is ${item.title} a test?`}
										popover="manual"
										use:placeAsk
									>
										<span class="type-body-sm ask-text">Is this a test?</span>
										<button type="button" class="btn btn-secondary btn-sm ask-btn" onclick={() => answer(item, 1)}>Yes</button>
										<button type="button" class="btn btn-secondary btn-sm ask-btn" onclick={() => answer(item, -1)}>No</button>
									</div>
								{/if}
							{:else}
								<span class="badge badge-primary test-badge">Test</span>
							{/if}
						{/if}
						{#if dueText}
							<span class="type-body-sm time">{dueText}</span>
						{/if}
						{#if ignorable}
							<button
								type="button"
								class="btn btn-ghost btn-sm ignore-btn"
								aria-label={`Ignore ${item.title}`}
								onclick={() => onIgnore?.(item)}
							>
								Ignore
							</button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/each}

<style>
	.group {
		display: flex;
		flex-direction: column;
	}

	.group + .group {
		margin-top: var(--space-md);
	}

	.group-title {
		margin: 0 0 var(--space-xs);
		color: var(--color-on-surface-variant);
	}

	.group-title.overdue {
		color: var(--color-error);
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.row {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 52px;
		padding: var(--space-xs) var(--space-sm) var(--space-xs) var(--space-xs);
		margin-inline: calc(var(--space-xs) * -1);
		border-bottom: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		color: var(--color-on-surface);
		transition: background-color var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.row-link {
		color: inherit;
		text-decoration: none;
	}

	.row-link::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: var(--radius-md);
	}

	.row-link:focus-visible {
		outline: none;
	}

	.row-link:focus-visible::after {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.ignore-btn {
		position: relative;
		z-index: 1;
		min-height: 44px;
		padding-inline: var(--space-sm);
		flex-shrink: 0;
		white-space: nowrap;
	}

	.dot {
		flex-shrink: 0;
		width: 10px;
		height: 10px;
		border-radius: var(--radius-full);
	}

	.text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.title {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.class-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.muted {
		color: var(--color-on-surface-variant);
	}

	.test-pill {
		position: relative;
		z-index: 1;
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		min-height: 28px;
		padding: 2px var(--space-sm);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface-variant);
		font: inherit;
		font-size: 12px;
		font-weight: 600;
		line-height: 1.2;
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state),
			border-color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	/* Invisible hit area up to 44px tall without growing the row. */
	.test-pill::before {
		content: '';
		position: absolute;
		inset: -8px -4px;
	}

	@media (hover: hover) and (pointer: fine) {
		.test-pill:hover {
			background-color: var(--color-primary);
			color: var(--color-on-primary);
			border-color: var(--color-primary);
		}
	}

	.test-pill:focus-visible {
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		border-color: var(--color-primary);
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.test-pill:active {
		transform: scale(var(--press-scale));
	}

	@media (prefers-reduced-motion: reduce) {
		.test-pill {
			transition: none;
		}
		.test-pill:active {
			transform: none;
		}
	}

	.ask-pop {
		position: fixed;
		inset: auto;
		margin: 0;
		z-index: 40;
		display: flex;
		align-items: center;
		gap: var(--space-xs);
		width: max-content;
		max-width: calc(100vw - 16px);
		padding: var(--space-xs) var(--space-xs) var(--space-xs) var(--space-sm);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-popover);
		color: var(--color-on-surface);
		box-shadow: var(--shadow-floating);
	}

	.ask-text {
		margin-inline-end: var(--space-xs);
	}

	.ask-btn {
		min-height: 44px;
		min-width: 44px;
	}

	.time {
		flex-shrink: 0;
		padding-inline-end: var(--space-xs);
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
	}
</style>
