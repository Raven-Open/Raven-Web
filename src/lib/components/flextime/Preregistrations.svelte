<script lang="ts">
	import { tick } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import {
		deleteMingaPreregistration,
		saveMingaPreregistration,
		type MingaPick,
		type MingaPreregistration
	} from '$lib/api/minga';
	import { accentVar } from '$lib/classes/accent';
	import CardMenu from '$lib/components/CardMenu.svelte';
	import { PREREG_DAYS, chosenPicks, isoDate, menuValues, preregStatusText } from '$lib/flextime/helpers';
	import { formatDate } from '$lib/format';
	import ChoiceFields from './ChoiceFields.svelte';

	interface Props {
		/** Null while loading, or if loading failed. */
		items: MingaPreregistration[] | null;
		loadError: string | null;
		onRetry: () => void;
		options: MingaPick[];
		placeholder: string;
		/** The message to show for a failed request, or null if the page handled it. */
		explain: (err: unknown, fallback: string) => Promise<string | null>;
		onChanged: (items: MingaPreregistration[]) => void;
	}

	let { items, loadError, onRetry, options, placeholder, explain, onChanged }: Props = $props();

	const today = isoDate(new Date());
	const latest = isoDate(new Date(), PREREG_DAYS);

	let date = $state('');
	let values = $state(['', '', '']);
	/** The date of the saved one being edited. */
	let editing = $state<string | null>(null);
	let saving = $state(false);
	let note = $state('');
	let error = $state<string | null>(null);
	let listNote = $state('');
	let listError = $state<string | null>(null);
	let listHeading = $state<HTMLHeadingElement | null>(null);

	const replaces = $derived(!editing && items?.some((p) => p.date === date));

	function reset() {
		editing = null;
		date = '';
		values = ['', '', ''];
		error = null;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !items) return;
		const picks = chosenPicks(values, options);
		note = '';
		if (!date || date < today || date > latest) {
			error = `Choose a date from today to ${formatDate(latest)}.`;
			return;
		}
		error = picks.length === 0 ? 'Choose a first choice.' : null;
		if (error) return;
		saving = true;
		const day = date;
		try {
			const saved = await saveMingaPreregistration(day, picks);
			onChanged(
				[...items.filter((p) => p.date !== saved.date), saved].sort((a, b) => a.date.localeCompare(b.date))
			);
			reset();
			note = `Saved ${formatDate(saved.date)}.`;
		} catch (err) {
			error =
				err instanceof ApiError && err.code === 'minga_prereg_full'
					? `${picks[0].name} already has the most pre-registrations Raven takes for ${formatDate(day)}. Pick another class.`
					: await explain(err, 'Could not save that pre-registration. Try again.');
		} finally {
			saving = false;
		}
	}

	async function edit(item: MingaPreregistration) {
		reset();
		note = '';
		editing = item.date;
		date = item.date;
		values = menuValues(item.picks, 3);
		await tick();
		document.getElementById('prereg-0')?.focus();
	}

	async function remove(item: MingaPreregistration) {
		if (saving || !items) return;
		saving = true;
		listNote = '';
		listError = null;
		try {
			await deleteMingaPreregistration(item.date);
			onChanged(items.filter((p) => p.date !== item.date));
			if (editing === item.date) reset();
			listNote = `Removed ${formatDate(item.date)}.`;
			listHeading?.focus();
		} catch (err) {
			listError = await explain(err, 'Could not remove that pre-registration. Try again.');
		} finally {
			saving = false;
		}
	}
</script>

<section class="card stack" aria-labelledby="prereg-h">
	<div>
		<h2 id="prereg-h" class="type-title">Pre-register for a date</h2>
		<p class="field-hint intro">
			For one day, instead of your default. Raven signs you up when registration opens. Spots go first come,
			first served.
		</p>
	</div>

	<form class="stack" onsubmit={submit} novalidate>
		<div class="field">
			<label class="field-label" for="prereg-date">Date</label>
			<input
				id="prereg-date"
				class="input"
				type="date"
				min={today}
				max={latest}
				bind:value={date}
				disabled={editing !== null}
				aria-describedby={replaces ? 'prereg-replaces' : undefined}
				required
			/>
			{#if replaces}
				<p id="prereg-replaces" class="field-hint form-note">Saving replaces your choices for this day.</p>
			{/if}
		</div>
		<ChoiceFields
			idPrefix="prereg"
			labels={['First choice', 'Backup 1 (optional)', 'Backup 2 (optional)']}
			bind:values
			{options}
			{placeholder}
		/>

		{#if error}
			<div class="alert-error" role="alert">{error}</div>
		{/if}

		<div class="form-actions">
			<p class="field-hint form-note" role="status">{note}</p>
			{#if editing}
				<button type="button" class="btn btn-secondary" disabled={saving} onclick={reset}>Cancel</button>
			{/if}
			<button type="submit" class="btn btn-primary" disabled={saving || !items}>
				{editing ? 'Save changes' : 'Save pre-registration'}
			</button>
		</div>
	</form>

	<div class="saved">
		<h3 class="type-subtitle" tabindex="-1" bind:this={listHeading}>Your pre-registrations</h3>
		{#if listError}
			<div class="alert-error" role="alert">{listError}</div>
		{/if}
		{#if loadError}
			<div class="alert-error" role="alert">{loadError}</div>
			<button type="button" class="btn btn-secondary btn-sm retry" onclick={onRetry}>Try again</button>
		{:else if !items}
			<p class="type-body-sm muted empty-note" role="status">Loading…</p>
		{:else if items.length === 0}
			<p class="type-body-sm muted empty-note">None yet. Dates you save show up here.</p>
		{:else}
			<ul class="list">
				{#each items as item (item.date)}
					<li class="item">
						<div class="item-text">
							<span class="type-label tabular-nums">{formatDate(item.date)}</span>
							{#if item.picks[0]}
								<span class="first">
									<span class="class-dot" style:background-color={accentVar(item.picks[0].name)} aria-hidden="true"
									></span>
									<span>{item.picks[0].name}</span>
								</span>
							{/if}
							{#if item.picks.length > 1}
								<span class="type-body-sm muted">
									Backups: {item.picks
										.slice(1)
										.map((p) => p.name)
										.join(', ')}
								</span>
							{/if}
							<span class={['status', `status-${item.status}`]}>{preregStatusText(item)}</span>
						</div>
						<CardMenu
							label={`Options for ${formatDate(item.date)}`}
							actions={[
								{ label: 'Edit', onSelect: () => void edit(item) },
								{ label: 'Remove', onSelect: () => void remove(item) }
							]}
						/>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="sr-only" role="status">{listNote}</p>
	</div>
</section>

<style>
	h2,
	h3 {
		margin: 0;
	}

	.intro {
		margin: 4px 0 0;
	}

	.saved {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.empty-note {
		margin: 0;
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
		align-items: flex-start;
		gap: var(--space-sm);
		padding: 10px 0;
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

	.first {
		display: flex;
		align-items: baseline;
		gap: 6px;
		font-weight: 600;
	}

	.status {
		margin-top: 2px;
		font-size: 13px;
		line-height: 18px;
		color: var(--color-on-surface-variant);
	}

	.status-signed_up,
	.status-used_backup {
		color: var(--color-primary);
		font-weight: 500;
	}

	.status-unavailable {
		color: var(--color-error);
		font-weight: 500;
	}
</style>
