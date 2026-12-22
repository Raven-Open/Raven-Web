<script lang="ts">
	import { ApiError } from '$lib/api/client';
	import {
		deleteMingaPreregistration,
		saveMingaPreregistration,
		type MingaActivity,
		type MingaPeriod,
		type MingaPick,
		type MingaPreregistration
	} from '$lib/api/minga';
	import CardMenu from '$lib/components/CardMenu.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import {
		PREREG_DAYS,
		chosenPicks,
		classMeta,
		filterPickerOptions,
		formatDateChip,
		isPreregFormDirty,
		isoDate,
		preregStatusLabel,
		preregStatusText,
		preregStatusTone,
		safeFlexImageUrl,
		upcomingFlexDates
	} from '$lib/flextime/helpers';
	import { formatDate } from '$lib/format';
	import { hideDate, removedMessage, showDate, visibleByDate, type HiddenDates } from '$lib/flextime/removal';
	import { uiStore } from '$lib/stores/ui.svelte';
	import ClassPicker, { type ClassPickerItem } from './ClassPicker.svelte';

	interface Props {
		/** Null while loading, or if loading failed. */
		items: MingaPreregistration[] | null;
		loadError: string | null;
		onRetry: () => void;
		activities: MingaActivity[];
		/** Upcoming periods, used to offer tappable date chips instead of a free date input. */
		periods?: readonly MingaPeriod[];
		options: MingaPick[];
		placeholder: string;
		/** The message to show for a failed request, or null if the page handled it. */
		explain: (err: unknown, fallback: string) => Promise<string | null>;
		onChanged: (items: MingaPreregistration[]) => void;
		onRefreshActivities?: () => void;
		refreshingActivities?: boolean;
	}

	let {
		items,
		loadError,
		onRetry,
		activities,
		periods = [],
		options,
		placeholder,
		explain,
		onChanged,
		onRefreshActivities,
		refreshingActivities = false
	}: Props = $props();

	const SLOT_LABELS = ['First choice', 'Backup (optional)'] as const;
	const today = isoDate(new Date());
	const latest = isoDate(new Date(), PREREG_DAYS);

	let open = $state(false);
	/** The date of the saved one being edited. */
	let editing = $state<string | null>(null);
	let date = $state('');
	let first = $state('');
	let backup = $state('');
	let initial = $state({ date: '', first: '', backup: '' });
	let activeSlot = $state<0 | 1>(0);
	let showDateInput = $state(false);
	let query = $state('');
	let saving = $state(false);
	let note = $state('');
	let error = $state<string | null>(null);
	let listError = $state<string | null>(null);
	let heading = $state<HTMLHeadingElement | null>(null);
	let failedImages = $state<Record<string, true>>({});

	/** Removed rows are hidden while the Undo toast is up; the delete goes out when it ends without Undo. */
	let hidden = $state<HiddenDates>({});
	/** The toast for each pending removal, and the deletes already on their way. */
	const toastIds = new Map<string, number>();
	const sending = new Map<string, Promise<void>>();

	const visible = $derived(items ? visibleByDate(items, hidden) : null);
	const queued = $derived(visible?.filter((p) => p.status === 'waiting').length ?? 0);
	const replaces = $derived(!editing && visible?.some((p) => p.date === date));
	const dateChips = $derived(upcomingFlexDates(periods, activities, today, latest));
	const existingDates = $derived(new Set((visible ?? []).map((p) => p.date)));
	const isDirty = $derived(open && isPreregFormDirty(initial, { date, first, backup }));

	function seats(activityId: number): string {
		const capacity = activities.find((a) => a.activity_id === activityId)?.capacity;
		return capacity ? `${capacity} seats` : '';
	}

	function pickForSlot(index: 0 | 1): MingaPick | undefined {
		const id = index === 0 ? first : backup;
		return id ? options.find((o) => String(o.activity_id) === id) : undefined;
	}

	const excludedIds = $derived(
		activeSlot === 1 && first ? [Number(first)] : activeSlot === 0 && backup ? [Number(backup)] : []
	);
	const currentSlotValue = $derived(activeSlot === 0 ? first : backup);
	const pickerItems = $derived<ClassPickerItem[]>(
		filterPickerOptions(options, query, excludedIds).map((o) => ({
			key: o.activity_id,
			activity_id: o.activity_id,
			name: o.name,
			teacher: o.teacher,
			location: o.location,
			image_url: o.image_url,
			metaSuffix: seats(o.activity_id),
			state: currentSlotValue === String(o.activity_id) ? 'selected' : undefined
		}))
	);

	function show(item: MingaPreregistration | null) {
		const nextDate = item?.date ?? '';
		const nextFirst = item?.picks[0] ? String(item.picks[0].activity_id) : '';
		const nextBackup = item?.picks[1] ? String(item.picks[1].activity_id) : '';
		editing = item?.date ?? null;
		date = nextDate;
		first = nextFirst;
		backup = nextBackup;
		initial = { date: nextDate, first: nextFirst, backup: nextBackup };
		activeSlot = 0;
		showDateInput = dateChips.length === 0;
		query = '';
		error = null;
		note = '';
		open = true;
	}

	function close() {
		if (!saving) open = false;
	}

	function selectSlot(index: 0 | 1) {
		if (index === 1 && !first) return;
		activeSlot = index;
		query = '';
	}

	function clearSlot(index: 0 | 1) {
		if (index === 0) {
			first = '';
			backup = '';
			activeSlot = 0;
		} else {
			backup = '';
		}
	}

	function choose(item: ClassPickerItem) {
		const id = String(item.activity_id);
		if (activeSlot === 0) {
			first = id;
			if (backup === first) backup = '';
		} else {
			backup = backup === id ? '' : id;
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !items) return;
		const picks = chosenPicks(first ? [first, backup] : [], options);
		if (!date || date < today || date > latest) {
			error = `Choose a date from today to ${formatDate(latest)}.`;
			return;
		}
		error = picks.length === 0 ? 'Choose a class.' : null;
		if (error) return;
		saving = true;
		const day = date;
		try {
			// A removal still waiting on its toast would delete this save: send it first.
			if (hidden[day]) {
				if (!sending.has(day)) uiStore.dismissToast(toastIds.get(day));
				await sending.get(day);
			}
			const saved = await saveMingaPreregistration(day, picks);
			onChanged(
				[...items.filter((p) => p.date !== saved.date), saved].sort((a, b) => a.date.localeCompare(b.date))
			);
			note = '';
			uiStore.showToast({ message: `Pre-registration queued for ${formatDate(saved.date)}.` });
			open = false;
		} catch (err) {
			error =
				err instanceof ApiError && err.code === 'minga_prereg_full'
					? `${picks[0].name} already has the most pre-registrations Raven takes for ${formatDate(day)}. Pick another class.`
					: await explain(err, 'Could not save that pre-registration. Try again.');
		} finally {
			saving = false;
		}
	}

	/** Hides the row and offers Undo. Nothing is sent until the toast ends without Undo. */
	function remove(item: MingaPreregistration) {
		if (saving || !items) return;
		note = '';
		listError = null;
		hidden = hideDate(hidden, item.date);
		heading?.focus();
		toastIds.set(
			item.date,
			uiStore.showToast({
				message: removedMessage(formatDate(item.date)),
				onUndo: () => {
					toastIds.delete(item.date);
					hidden = showDate(hidden, item.date);
				},
				onExpire: () => commitRemoval(item)
			})
		);
	}

	async function commitRemoval(item: MingaPreregistration) {
		toastIds.delete(item.date);
		const request = (async () => {
			try {
				await deleteMingaPreregistration(item.date);
				if (items) onChanged(items.filter((p) => p.date !== item.date));
			} catch (err) {
				// Not removed: the row comes back with a note next to the list.
				listError = await explain(err, 'Could not remove that pre-registration. Try again.');
			} finally {
				hidden = showDate(hidden, item.date);
			}
		})();
		sending.set(item.date, request);
		await request;
		sending.delete(item.date);
	}
</script>

<section class="prereg" aria-labelledby="prereg-h">
	<div class="head">
		<h2 id="prereg-h" class="type-subtitle" tabindex="-1" bind:this={heading}>Pre-registrations</h2>
		{#if items}
			<span class="type-label-md muted tabular-nums">{queued} queued</span>
		{/if}
	</div>

	{#if listError}
		<div class="alert-error" role="alert">{listError}</div>
	{/if}
	{#if loadError}
		<div class="alert-error" role="alert">{loadError}</div>
		<button type="button" class="btn btn-secondary btn-sm retry" onclick={onRetry}>Try again</button>
	{:else if !items}
		<p class="type-body-sm muted" role="status">Loading…</p>
	{:else if visible && visible.length > 0}
		<ul class="card list">
			{#each visible as item (item.date)}
				{@const pick = item.picks[0]}
				{@const thumb = safeFlexImageUrl(pick?.image_url)}
				{@const tone = preregStatusTone(item.status)}
				<li class="item">
					{#if thumb && !failedImages[thumb]}
						<img
							class="thumb"
							src={thumb}
							alt=""
							width="36"
							height="36"
							loading="lazy"
							decoding="async"
							referrerpolicy="no-referrer"
							onerror={() => (failedImages[thumb] = true)}
						/>
					{/if}
					<div class="item-text">
						<span class="type-label">{pick?.name}</span>
						<span class="type-body-sm muted tabular-nums">
							{[formatDate(item.date), pick ? classMeta(pick) : ''].filter(Boolean).join(' · ')}
						</span>
						{#if item.picks.length > 1}
							<span class="type-body-sm muted">Backup: {item.picks[1].name}</span>
						{/if}
						{#if item.status !== 'waiting'}
							<span class={['type-body-sm', tone === 'error' && 'bad', tone === 'warn' && 'warn']}>
								{preregStatusText(item)}
							</span>
						{/if}
						{#if item.status === 'cap_full'}
							<button
								type="button"
								class="btn btn-secondary btn-sm pick-another"
								aria-haspopup="dialog"
								onclick={() => show(item)}
							>
								Pick another class
							</button>
						{/if}
					</div>
					{#if item.status === 'waiting'}
						<span class="state-pill">{preregStatusLabel(item.status)}</span>
					{/if}
					<CardMenu
						label={`Options for ${formatDate(item.date)}`}
						actions={[
							{ label: 'Edit', onSelect: () => show(item) },
							{ label: 'Remove', onSelect: () => remove(item) }
						]}
					/>
				</li>
			{/each}
		</ul>
	{/if}

	<button type="button" class="btn btn-secondary add" aria-haspopup="dialog" disabled={!items} onclick={() => show(null)}>
		<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
			<path d="M12 5v14M5 12h14" />
		</svg>
		Add pre-registration
	</button>
	<p class="sr-only" role="status">{note}</p>
</section>

{#if open}
	<Modal title="Pre-registration" width="narrow" dismissible={!saving} dirty={isDirty} onClose={close}>
		<form id="prereg-form" class="stack" onsubmit={submit} novalidate>
			<p class="type-body-sm muted intro">Pick a date and a class to pre-register.</p>

			<div class="field">
				<div class="fieldset-head">
					{#if editing !== null || (dateChips.length > 0 && !showDateInput)}
						<span id="prereg-date-label" class="field-label">Date</span>
					{:else}
						<label class="field-label" for="prereg-date">Date</label>
					{/if}
					{#if editing === null && dateChips.length > 0}
						<button
							type="button"
							class="btn btn-ghost btn-sm mode-toggle"
							onclick={() => (showDateInput = !showDateInput)}
						>
							{showDateInput ? 'Upcoming days' : 'Other date'}
						</button>
					{/if}
				</div>

				{#if editing !== null}
					<p class="type-body static-date tabular-nums">{formatDate(editing)}</p>
				{:else if dateChips.length > 0 && !showDateInput}
					<div class="date-chips" role="group" aria-labelledby="prereg-date-label">
						{#each dateChips as day (day)}
							{@const selected = date === day}
							{@const hasSaved = existingDates.has(day)}
							<button
								type="button"
								class={['date-chip', 'tabular-nums', selected && 'selected']}
								aria-pressed={selected}
								aria-describedby={replaces && selected ? 'prereg-replaces' : undefined}
								onclick={() => (date = day)}
							>
								<span>{formatDateChip(day)}</span>
								{#if hasSaved}
									<span class="saved-dot" aria-hidden="true"></span>
									<span class="sr-only"> (already queued)</span>
								{/if}
							</button>
						{/each}
					</div>
				{:else}
					<input
						id="prereg-date"
						class="input"
						type="date"
						min={today}
						max={latest}
						bind:value={date}
						aria-describedby={replaces ? 'prereg-replaces' : undefined}
						required
					/>
				{/if}

				{#if replaces}
					<p id="prereg-replaces" class="field-hint form-note">Saving replaces your choices for this day.</p>
				{/if}
			</div>

			<div class="slots" role="group" aria-label="Pre-registration choices">
				{#each SLOT_LABELS as slotLabel, i (slotLabel)}
					{@const idx = i as 0 | 1}
					{@const chosen = pickForSlot(idx)}
					{@const locked = idx === 1 && !first}
					<div class={['slot-row', activeSlot === idx && 'active']}>
						<button
							type="button"
							class="slot-btn"
							aria-pressed={activeSlot === idx}
							disabled={locked}
							onclick={() => selectSlot(idx)}
						>
							<span class="type-label-md muted">{slotLabel}</span>
							<span class={['type-body-sm', chosen ? 'slot-name' : 'muted']}>
								{chosen ? chosen.name : idx === 0 ? 'Choose a class' : 'No backup'}
							</span>
						</button>
						{#if chosen}
							<button
								type="button"
								class="btn btn-ghost btn-sm slot-clear"
								aria-label={`Clear ${slotLabel}`}
								onclick={() => clearSlot(idx)}
							>
								Clear
							</button>
						{/if}
					</div>
				{/each}
			</div>

			<fieldset aria-labelledby="prereg-session-legend">
				<div class="fieldset-head">
					<span id="prereg-session-legend" class="field-label">{SLOT_LABELS[activeSlot]}</span>
					{#if onRefreshActivities}
						<button
							type="button"
							class="btn btn-secondary btn-sm update-btn"
							aria-label="Update available FlexTime classes"
							aria-busy={refreshingActivities}
							disabled={refreshingActivities}
							onclick={onRefreshActivities}
						>
							Update
						</button>
					{/if}
				</div>
				{#if options.length === 0}
					<p class="type-body-sm muted intro">{placeholder}</p>
				{:else}
					<ClassPicker
						items={pickerItems}
						bind:query
						maxHeight="240px"
						onSelect={choose}
					/>
				{/if}
				<p class="field-hint form-note">Spots go first come, first served.</p>
			</fieldset>

			{#if error}
				<div class="alert-error" role="alert">{error}</div>
			{/if}
		</form>
		{#snippet footer(requestClose)}
			<button type="button" class="btn btn-secondary" disabled={saving} onclick={requestClose}>Cancel</button>
			<button type="submit" form="prereg-form" class="btn btn-primary" disabled={saving}>
				{saving ? 'Saving…' : editing ? 'Save changes' : 'Queue pre-registration'}
			</button>
		{/snippet}
	</Modal>
{/if}

<style>
	h2,
	p {
		margin: 0;
	}

	.prereg {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.retry {
		align-self: flex-start;
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.item {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.item:first-child {
		border-top: none;
	}

	.item-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.thumb {
		flex-shrink: 0;
		width: 36px;
		aspect-ratio: 1;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-sm);
		object-fit: cover;
		background-color: var(--color-surface-container-low);
	}

	.bad {
		color: var(--color-error);
	}

	.warn {
		color: var(--color-warn);
	}

	.pick-another {
		align-self: flex-start;
		min-height: 44px;
		margin-top: var(--space-xs);
	}

	.fieldset-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.fieldset-head .field-label {
		margin-bottom: 0;
	}

	.update-btn {
		min-height: 44px;
		min-width: 44px;
		flex-shrink: 0;
	}

	.mode-toggle {
		flex-shrink: 0;
	}

	@media (pointer: coarse) {
		.mode-toggle,
		.slot-clear {
			min-height: 44px;
		}
	}

	.static-date {
		margin: 0;
		font-weight: 500;
	}

	.date-chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.date-chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
		padding: var(--space-sm) var(--space-compact);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-full);
		background-color: var(--color-card);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		line-height: 18px;
		cursor: pointer;
	}

	@media (hover: hover) and (pointer: fine) {
		.date-chip:hover {
			background-color: var(--color-surface-container-low);
			border-color: var(--color-outline);
		}
	}

	.date-chip.selected {
		border-color: var(--color-primary);
		background-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
		color: var(--color-primary);
		font-weight: 600;
	}

	.saved-dot {
		width: 6px;
		height: 6px;
		border-radius: var(--radius-full);
		background-color: var(--color-primary);
		flex-shrink: 0;
	}

	.slots {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.slot-row {
		display: flex;
		align-items: center;
		gap: var(--space-xs);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-card);
		padding-right: var(--space-xs);
		min-width: 0;
	}

	.slot-row.active {
		border-color: var(--color-primary);
		background-color: var(--color-surface-container);
	}

	.slot-btn {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		min-width: 0;
		min-height: 44px;
		padding: var(--space-sm) var(--space-compact);
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		overflow-wrap: anywhere;
	}

	.slot-btn:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}

	.slot-name {
		color: var(--color-on-surface);
		font-weight: 500;
	}

	.slot-clear {
		flex-shrink: 0;
	}

	.add {
		align-self: center;
		gap: var(--space-sm);
		border-radius: var(--radius-full);
		padding-inline: var(--space-lg);
	}

	fieldset {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		margin: 0;
		padding: 0;
		border: none;
		min-width: 0;
	}

	.intro {
		margin: 0;
	}
</style>
