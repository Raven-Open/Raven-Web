<script lang="ts">
	import { saveMingaDefault, type MingaActivity, type MingaDefault, type MingaPick } from '$lib/api/minga';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import {
		LOTTERY_EXPLANATION,
		chosenPicks,
		classMeta,
		lotteryDetail,
		lotterySummary,
		menuValues,
		safeFlexImageUrl
	} from '$lib/flextime/helpers';
	import ChoiceFields from './ChoiceFields.svelte';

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

	let open = $state(false);
	let values = $state(['', '', '']);
	let enabled = $state(true);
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

	function findCrowding(value: string) {
		// The saved copy first: it's newer than the class list after a save.
		return [...saved.picks, ...activities].find((c) => String(c.activity_id) === value) ?? null;
	}

	const barCrowding = $derived(primary ? findCrowding(String(primary.activity_id)) : null);
	const barLottery = $derived(active && barCrowding ? lotterySummary(barCrowding) : '');
	const modalCrowding = $derived(findCrowding(values[0]));
	const modalLottery = $derived(modalCrowding ? lotteryDetail(modalCrowding) : '');

	function show() {
		values = menuValues(saved.picks, 3);
		// Nothing saved yet: start with the switch on.
		enabled = saved.picks.length === 0 || saved.enabled;
		error = null;
		note = '';
		open = true;
	}

	function close() {
		if (!saving) open = false;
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
			note = value.enabled ? 'Default saved.' : 'Saved. Automatic sign-up is off.';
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
		<button type="button" class="btn btn-primary btn-sm" aria-haspopup="dialog" onclick={show}>
			{primary ? 'Edit' : 'Set default'}
		</button>
	</div>
</section>

{#if open}
	<Modal title="Default class" width="narrow" onClose={close}>
		<form id="default-form" class="stack" onsubmit={submit}>
			<p class="type-body-sm muted intro">Raven signs you up for this whenever registration opens.</p>
			<ChoiceFields
				idPrefix="default"
				labels={['First choice', 'Backup 1 (optional)', 'Backup 2 (optional)']}
				bind:values
				{options}
				{placeholder}
				warning={modalLottery}
			/>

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

	.auto-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		padding: 12px var(--space-md);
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
