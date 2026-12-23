<script lang="ts">
	import { saveMingaDefault, type MingaActivity, type MingaDefault, type MingaPick } from '$lib/api/minga';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import {
		LOTTERY_EXPLANATION,
		chosenPicks,
		classMeta,
		filterPickerOptions,
		isDefaultFormDirty,
		lotteryDetail,
		lotterySummary,
		menuValues,
		safeFlexImageUrl
	} from '$lib/flextime/helpers';
	import { uiStore } from '$lib/stores/ui.svelte';
	import ClassPicker, { type ClassPickerItem } from './ClassPicker.svelte';

	interface Props {
		saved: MingaDefault;
		activities: MingaActivity[];
		options: MingaPick[];
		placeholder: string;
		/** The message to show for a failed request, or null if the page handled it. */
		explain: (err: unknown, fallback: string) => Promise<string | null>;
		onSaved: (value: MingaDefault) => void;
	}

	let { saved, activities, options, placeholder, explain, onSaved }: Props = $props();

	const SLOT_LABELS = ['First choice', 'Backup 1 (optional)', 'Backup 2 (optional)'] as const;

	let open = $state(false);
	let values = $state(['', '', '']);
	let enabled = $state(true);
	let initial = $state({ values: ['', '', ''], enabled: true });
	let activeSlot = $state<0 | 1 | 2>(0);
	let query = $state('');
	let saving = $state(false);
	let note = $state('');
	let error = $state<string | null>(null);

	/** The switch on the bar shows the student's tap at once; the saved value takes over when the request ends. */
	let optimistic = $state<boolean | null>(null);
	let toggling = $state(false);
	let toggleError = $state<string | null>(null);
	let failedImages = $state<Record<string, true>>({});

	const primary = $derived(saved.picks[0]);
	const primaryThumb = $derived(safeFlexImageUrl(primary?.image_url));
	const hasDefault = $derived(saved.picks.length > 0);
	const shownEnabled = $derived(optimistic ?? saved.enabled);
	const active = $derived(shownEnabled && hasDefault);
	const isDirty = $derived(open && isDefaultFormDirty(initial, { values, enabled }));

	function findCrowding(value: string) {
		// The saved copy first: it's newer than the class list after a save.
		return [...saved.picks, ...activities].find((c) => String(c.activity_id) === value) ?? null;
	}

	function pickForSlot(index: number): MingaPick | undefined {
		const id = values[index];
		return id ? options.find((o) => String(o.activity_id) === id) : undefined;
	}

	function seats(activityId: number): string {
		const capacity = activities.find((a) => a.activity_id === activityId)?.capacity;
		return capacity ? `${capacity} seats` : '';
	}

	const barCrowding = $derived(primary ? findCrowding(String(primary.activity_id)) : null);
	const barLottery = $derived(active && barCrowding ? lotterySummary(barCrowding) : '');
	const modalCrowding = $derived(findCrowding(values[0]));
	const modalLottery = $derived(modalCrowding ? lotteryDetail(modalCrowding) : '');

	/** Exclude classes already selected in the other slots so each class is picked at most once. */
	const excludedIds = $derived(
		values.flatMap((v, i) => (i !== activeSlot && v ? [Number(v)] : []))
	);
	const pickerItems = $derived<ClassPickerItem[]>(
		filterPickerOptions(options, query, excludedIds).map((o) => ({
			key: o.activity_id,
			activity_id: o.activity_id,
			name: o.name,
			teacher: o.teacher,
			location: o.location,
			image_url: o.image_url,
			metaSuffix: seats(o.activity_id),
			state: values[activeSlot] === String(o.activity_id) ? 'selected' : undefined
		}))
	);

	function show() {
		const nextValues = menuValues(saved.picks, 3);
		// Nothing saved yet: start with the switch on.
		const nextEnabled = saved.picks.length === 0 || saved.enabled;
		values = nextValues;
		enabled = nextEnabled;
		initial = { values: [...nextValues], enabled: nextEnabled };
		activeSlot = 0;
		query = '';
		error = null;
		note = '';
		open = true;
	}

	function close() {
		if (!saving) open = false;
	}

	function selectSlot(index: 0 | 1 | 2) {
		if (index > 0 && !values[0]) return;
		activeSlot = index;
		query = '';
	}

	function clearSlot(index: 0 | 1 | 2) {
		if (index === 0) {
			// Backups mean nothing without a first choice.
			values = ['', '', ''];
			activeSlot = 0;
		} else {
			values = values.map((v, i) => (i === index ? '' : v));
		}
	}

	function choose(item: ClassPickerItem) {
		const id = String(item.activity_id);
		if (activeSlot > 0 && values[activeSlot] === id) {
			clearSlot(activeSlot);
			return;
		}
		values = values.map((v, i) => (i === activeSlot ? id : v));
	}

	/** Flips at once, saves in the background and flips back with a note if the save fails. */
	async function toggleAuto() {
		if (toggling || !hasDefault) return;
		toggling = true;
		toggleError = null;
		const next = !saved.enabled;
		optimistic = next;
		try {
			const value = await saveMingaDefault({ enabled: next, picks: saved.picks });
			onSaved(value);
			note = value.enabled ? 'Auto-signup is on.' : 'Auto-signup is off.';
		} catch (err) {
			const message = await explain(err, 'Try again.');
			if (message !== null) toggleError = `Couldn’t turn auto-signup ${next ? 'on' : 'off'}. ${message}`;
		} finally {
			optimistic = null;
			toggling = false;
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		const picks = chosenPicks(values, options);
		error = enabled && picks.length === 0 ? 'Choose a first choice, or turn automatic sign-up off.' : null;
		if (error) return;
		saving = true;
		try {
			const value = await saveMingaDefault({ enabled, picks });
			onSaved(value);
			note = '';
			uiStore.showToast({
				message: value.enabled ? 'Default saved.' : 'Default saved. Auto-signup is off.'
			});
			open = false;
		} catch (err) {
			error = await explain(err, 'Could not save your default. Try again.');
		} finally {
			saving = false;
		}
	}
</script>

<section class="card bar" aria-labelledby="default-h">
	<div class="text">
		<div class="head">
			<h2 id="default-h" class="type-subtitle">Default class</h2>
			{#if hasDefault}
				<span class="auto-toggle">
					<span class="type-body-sm" aria-hidden="true">Auto-signup</span>
					<button
						type="button"
						role="switch"
						aria-checked={shownEnabled}
						aria-label="FlexTime default auto-signup"
						aria-disabled={toggling}
						class="switch hit"
						class:on={shownEnabled}
						onclick={toggleAuto}
					>
						<span class="switch-knob" aria-hidden="true"></span>
					</button>
				</span>
			{:else}
				<span class="state-pill">Auto-signup off</span>
			{/if}
		</div>
		{#if barLottery}
			<p class="type-body-sm warning lottery-line">
				<span class="tabular-nums">{barLottery}</span>
				<InfoTip variant="warn" label="About the FlexTime lottery" text={LOTTERY_EXPLANATION} />
			</p>
		{/if}
		{#if toggleError}
			<div class="alert-error" role="alert">{toggleError}</div>
		{/if}
		<p class="sr-only" role="status">{note}</p>
	</div>

	<div class="controls">
		<span class={['primary', 'type-body-sm', !primary && 'muted']}>
			{#if primary}
				{#if primaryThumb && !failedImages[primaryThumb]}
					<img
						class="thumb"
						src={primaryThumb}
						alt=""
						width="36"
						height="36"
						loading="lazy"
						decoding="async"
						referrerpolicy="no-referrer"
						onerror={() => (failedImages[primaryThumb] = true)}
					/>
				{/if}
				<span>{[primary.name, classMeta(primary)].filter(Boolean).join(' · ')}</span>
			{:else}
				No default yet
			{/if}
		</span>
		<button type="button" class="btn btn-secondary btn-sm" aria-haspopup="dialog" onclick={show}>
			{primary ? 'Edit' : 'Set default'}
		</button>
	</div>
</section>

{#if open}
	<Modal title="Default class" width="narrow" dismissible={!saving} dirty={isDirty} onClose={close}>
		<form id="default-form" class="stack" onsubmit={submit}>
			<p class="type-body-sm muted intro">Raven signs you up for this whenever registration opens.</p>

			<div class="slots" role="group" aria-label="Default class choices">
				{#each SLOT_LABELS as slotLabel, i (slotLabel)}
					{@const idx = i as 0 | 1 | 2}
					{@const chosen = pickForSlot(idx)}
					{@const locked = idx > 0 && !values[0]}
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

			{#if modalLottery}
				<p id="default-warning" class="warning-box tabular-nums" role="status">{modalLottery}</p>
			{/if}

			<fieldset aria-labelledby="default-picker-legend">
				<span id="default-picker-legend" class="field-label picker-legend">
					{SLOT_LABELS[activeSlot]}
				</span>
				{#if options.length === 0}
					<p class="type-body-sm muted intro">{placeholder}</p>
				{:else}
					<ClassPicker
						items={pickerItems}
						bind:query
						maxHeight="220px"
						onSelect={choose}
					/>
				{/if}
			</fieldset>

			<div class="auto-row">
				<label for="default-auto" class="field-label">Sign me up automatically</label>
				<button
					id="default-auto"
					type="button"
					role="switch"
					aria-checked={enabled}
					aria-label="Sign me up automatically"
					class="switch"
					class:on={enabled}
					onclick={() => (enabled = !enabled)}
				>
					<span class="switch-knob" aria-hidden="true"></span>
				</button>
			</div>

			{#if error}
				<div class="alert-error" role="alert">{error}</div>
			{/if}
		</form>
		{#snippet footer(requestClose)}
			<button type="button" class="btn btn-secondary" disabled={saving} onclick={requestClose}>Cancel</button>
			<button type="submit" form="default-form" class="btn btn-primary" disabled={saving}>
				{saving ? 'Saving…' : 'Save default'}
			</button>
		{/snippet}
	</Modal>
{/if}

<style>
	h2,
	p {
		margin: 0;
	}

	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.text {
		display: flex;
		flex: 1 1 260px;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.auto-toggle {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
	}

	/* The switch is 24 px tall; this stretches its tap area to 44 px without changing the layout. */
	.hit {
		position: relative;
	}

	.hit::before {
		content: '';
		position: absolute;
		inset: -10px -4px;
	}

	.warning {
		color: var(--color-warn);
	}

	.warning-box {
		margin: 0;
		padding: var(--space-sm) var(--space-compact);
		border: 1px solid var(--color-warn);
		border-radius: var(--radius-md);
		background-color: var(--color-warn-bg);
		color: var(--color-warn);
		font-size: 13px;
		line-height: 18px;
	}

	.lottery-line {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		flex-wrap: wrap;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		width: 100%;
		min-width: 0;
	}

	@media (min-width: 640px) {
		.controls {
			width: auto;
			justify-content: flex-start;
		}
	}

	.primary {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
		padding: 7px 12px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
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

	.intro {
		margin: 0;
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

	@media (pointer: coarse) {
		.slot-clear {
			min-height: 44px;
		}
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

	.picker-legend {
		margin-bottom: var(--space-xs);
	}

	.auto-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		padding: var(--space-compact) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
	}

	.auto-row label {
		cursor: pointer;
	}

	.auto-row .switch {
		flex-shrink: 0;
	}
</style>
