<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import {
		MAX_PICKS,
		disconnectMinga,
		getMingaActivities,
		getMingaPicks,
		getMingaStatus,
		getMingaUpcoming,
		saveMingaPicks,
		type MingaActivity,
		type MingaPeriod,
		type MingaPick,
		type MingaStatus
	} from '$lib/api/minga';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { accentVar } from '$lib/classes/accent';
	import CardMenu from '$lib/components/CardMenu.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import MingaSignIn from '$lib/components/flextime/MingaSignIn.svelte';
	import { formatTimeRange, moveItem } from '$lib/flextime/helpers';
	import { formatDate } from '$lib/format';
	import { authStore } from '$lib/stores/auth.svelte';

	let status = $state<MingaStatus | null>(null);
	let statusError = $state<string | null>(null);
	let picks = $state<MingaPick[] | null>(null);
	let picksError = $state<string | null>(null);
	let activities = $state<MingaActivity[] | null>(null);
	let activitiesError = $state<string | null>(null);
	let periods = $state<MingaPeriod[] | null>(null);
	let periodsError = $state<string | null>(null);

	let chosen = $state('');
	let autoOn = $state(true);
	let saving = $state(false);
	let formNote = $state('');
	let formError = $state<string | null>(null);
	let listNote = $state('');
	let listError = $state<string | null>(null);
	let picksHeading = $state<HTMLHeadingElement | null>(null);

	const available = $derived(
		(activities ?? []).filter((a) => !picks?.some((p) => p.activity_id === a.activity_id))
	);
	const selected = $derived(available.find((a) => String(a.activity_id) === chosen));
	const full = $derived((picks?.length ?? 0) >= MAX_PICKS);
	const activeCount = $derived(picks?.filter((p) => p.enabled).length ?? 0);

	const classHint = $derived.by(() => {
		if (full) return `You can have ${MAX_PICKS} auto-signups. Remove one to add another.`;
		if (selected) {
			return [`Next offered ${formatDate(selected.next_date)}`, selected.location].filter(Boolean).join(' · ');
		}
		if (activities?.length === 0) return 'No classes are open for sign-up in the next two weeks.';
		if (activities && available.length === 0) return 'You’ve picked every class offered in the next two weeks.';
		return 'Raven signs you up every time it’s offered.';
	});

	/**
	 * The message to show for a failed request, or null when the error instead changes what the
	 * page shows (logged out of Raven, or the Minga login is gone).
	 */
	async function explain(err: unknown, fallback: string): Promise<string | null> {
		if (await redirectIfUnauthorized(err)) return null;
		if (err instanceof ApiError && status) {
			if (err.code === 'minga_not_connected') {
				status = { ...status, connected: false };
				return null;
			}
			if (err.code === 'minga_bad_credentials') {
				status = { ...status, needs_relogin: true };
				return null;
			}
		}
		return errorMessage(err, fallback);
	}

	async function loadPicks() {
		picksError = null;
		try {
			picks = (await getMingaPicks()).picks;
		} catch (err) {
			picksError = await explain(err, 'Could not load your auto-signups.');
		}
	}

	async function loadActivities() {
		activitiesError = null;
		try {
			activities = (await getMingaActivities()).activities;
		} catch (err) {
			activitiesError = await explain(err, 'Could not load classes from Minga.');
		}
	}

	async function loadPeriods() {
		periodsError = null;
		try {
			periods = (await getMingaUpcoming()).periods;
		} catch (err) {
			periodsError = await explain(err, 'Could not load your FlexTime schedule.');
		}
	}

	async function load() {
		statusError = null;
		try {
			status = await getMingaStatus();
		} catch (err) {
			statusError = await explain(err, 'Could not check your Minga connection.');
			return;
		}
		if (!status.connected) return;
		void loadPicks();
		if (!status.needs_relogin) {
			void loadActivities();
			void loadPeriods();
		}
	}

	onMount(() => void load());

	function connected() {
		status = null;
		activities = null;
		periods = null;
		void load();
	}

	/** Saves the whole list. Resolves to false, with the reason in `onError`, if it didn't stick. */
	async function save(next: MingaPick[], onError: (message: string | null) => void): Promise<boolean> {
		saving = true;
		formNote = listNote = '';
		formError = listError = null;
		try {
			picks = (await saveMingaPicks(next)).picks;
			return true;
		} catch (err) {
			onError(await explain(err, 'Could not save your auto-signups. Try again.'));
			return false;
		} finally {
			saving = false;
		}
	}

	async function addPick(event: SubmitEvent) {
		event.preventDefault();
		if (!selected || !picks || full || saving) return;
		const { activity_id, name, teacher, location } = selected;
		const enabled = autoOn;
		const ok = await save(
			[...picks, { activity_id, name, teacher, location, enabled }],
			(message) => (formError = message)
		);
		if (!ok) return;
		chosen = '';
		autoOn = true;
		formNote = enabled ? `Saved ${name}.` : `Saved ${name} as paused.`;
	}

	async function changeList(next: MingaPick[], note: string): Promise<boolean> {
		if (saving) return false;
		const ok = await save(next, (message) => (listError = message));
		if (ok) listNote = note;
		return ok;
	}

	function togglePick(pick: MingaPick) {
		if (!picks) return;
		const enabled = !pick.enabled;
		void changeList(
			picks.map((p) => (p.activity_id === pick.activity_id ? { ...p, enabled } : p)),
			`${enabled ? 'Resumed' : 'Paused'} ${pick.name}.`
		);
	}

	async function movePick(pick: MingaPick, index: number, by: -1 | 1) {
		if (!picks) return;
		const ok = await changeList(moveItem(picks, index, by), `Moved ${pick.name} ${by < 0 ? 'up' : 'down'}.`);
		if (!ok) return;
		await tick();
		// Reordering moves the row in the page, which drops keyboard focus.
		document.querySelector<HTMLButtonElement>(`#pick-${pick.activity_id} button`)?.focus();
	}

	async function removePick(pick: MingaPick) {
		if (!picks) return;
		const ok = await changeList(
			picks.filter((p) => p.activity_id !== pick.activity_id),
			`Removed ${pick.name}.`
		);
		if (ok) picksHeading?.focus();
	}

	function actionsFor(pick: MingaPick, index: number) {
		const last = (picks?.length ?? 0) - 1;
		return [
			{ label: pick.enabled ? 'Pause' : 'Resume', onSelect: () => togglePick(pick) },
			...(index > 0 ? [{ label: 'Move up', onSelect: () => void movePick(pick, index, -1) }] : []),
			...(index < last ? [{ label: 'Move down', onSelect: () => void movePick(pick, index, 1) }] : []),
			{ label: 'Remove', onSelect: () => void removePick(pick) }
		];
	}

	let disconnectOpen = $state(false);
	let disconnecting = $state(false);
	let disconnectError = $state<string | null>(null);

	function closeDisconnect() {
		if (disconnecting) return;
		disconnectOpen = false;
		disconnectError = null;
	}

	async function disconnect() {
		disconnecting = true;
		disconnectError = null;
		try {
			await disconnectMinga();
			disconnectOpen = false;
			status = { connected: false, email: null, needs_relogin: false };
			picks = activities = periods = null;
			formNote = listNote = '';
			chosen = '';
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			disconnectError = errorMessage(err, 'Could not disconnect Minga. Try again.');
		} finally {
			disconnecting = false;
		}
	}
</script>

<svelte:head>
	<title>FlexTime — Raven</title>
</svelte:head>

{#snippet failed(message: string, retry: () => void)}
	<div class="failed">
		<div class="alert-error" role="alert">{message}</div>
		<button type="button" class="btn btn-secondary btn-sm" onclick={retry}>Try again</button>
	</div>
{/snippet}

<div class="flex-page">
	{#if statusError}
		<div class="card">{@render failed(statusError, () => void load())}</div>
	{:else if !status}
		<p class="type-body muted" role="status">Loading FlexTime…</p>
	{:else if !status.connected}
		<div class="solo">
			<MingaSignIn
				initialEmail={status.email ?? authStore.user?.email ?? ''}
				relogin={status.needs_relogin}
				onConnected={connected}
			/>
		</div>
	{:else}
		<div class="columns">
			{#if status.needs_relogin}
				<MingaSignIn initialEmail={status.email ?? authStore.user?.email ?? ''} relogin onConnected={connected} />
			{:else}
				<section class="card picker" aria-labelledby="pick-h">
					<h2 id="pick-h" class="type-title">Pick a class once</h2>
					{#if activitiesError}
						{@render failed(activitiesError, () => void loadActivities())}
					{/if}
					<form class="picker-form" onsubmit={addPick}>
						<div class="field">
							<label class="field-label" for="flex-class">1. Choose a class</label>
							<select
								id="flex-class"
								class="select"
								bind:value={chosen}
								disabled={!activities || full}
								aria-describedby="flex-class-hint"
							>
								<option value="">
									{activities ? 'Select a class' : activitiesError ? 'Classes unavailable' : 'Loading classes…'}
								</option>
								{#each available as a (a.activity_id)}
									<option value={String(a.activity_id)}>{a.name}{a.teacher ? ` · ${a.teacher}` : ''}</option>
								{/each}
							</select>
							<p id="flex-class-hint" class="field-hint">{classHint}</p>
						</div>

						<div class="auto-row">
							<label for="flex-auto" class="field-label">2. Sign me up automatically</label>
							<button
								id="flex-auto"
								type="button"
								role="switch"
								aria-checked={autoOn}
								aria-label="Sign me up automatically"
								class="switch"
								class:on={autoOn}
								onclick={() => (autoOn = !autoOn)}
							>
								<span class="switch-knob" aria-hidden="true"></span>
							</button>
						</div>

						{#if formError}
							<div class="alert-error" role="alert">{formError}</div>
						{/if}

						<div class="save-row">
							<p class="field-hint note" role="status">{formNote}</p>
							<button type="submit" class="btn btn-primary" disabled={!selected || !picks || full || saving}>
								Save auto-signup
							</button>
						</div>
					</form>
				</section>
			{/if}

			<section class="card picks" aria-labelledby="picks-h">
				<header class="picks-head">
					<h2 id="picks-h" class="type-subtitle" tabindex="-1" bind:this={picksHeading}>Your auto-signups</h2>
					{#if picks && picks.length > 0}
						<span class="type-label-md muted tabular-nums">{activeCount} active</span>
					{/if}
				</header>
				{#if listError}
					<div class="alert-error" role="alert">{listError}</div>
				{/if}
				{#if picksError}
					{@render failed(picksError, () => void loadPicks())}
				{:else if !picks}
					<p class="type-body-sm muted empty-note" role="status">Loading…</p>
				{:else if picks.length === 0}
					<p class="type-body-sm muted empty-note">None yet. Classes you save show up here.</p>
				{:else}
					<ol class="pick-list">
						{#each picks as pick, i (pick.activity_id)}
							<li id={`pick-${pick.activity_id}`} class="pick">
								<div class="pick-text">
									<span class="pick-name">
										<span class="class-dot" style:background-color={accentVar(pick.name)} aria-hidden="true"></span>
										<span>{pick.name}</span>
									</span>
									{#if pick.teacher || pick.location}
										<span class="type-body-sm muted">{[pick.teacher, pick.location].filter(Boolean).join(' · ')}</span>
									{/if}
								</div>
								<span class={['state', pick.enabled && 'state-on']}>{pick.enabled ? 'Active' : 'Paused'}</span>
								<CardMenu label={`Options for ${pick.name}`} actions={actionsFor(pick, i)} />
							</li>
						{/each}
					</ol>
					{#if picks.length > 1}
						<p class="field-hint note">If two are offered at the same time, Raven takes the higher one.</p>
					{/if}
				{/if}
				<p class="sr-only" role="status">{listNote}</p>
			</section>
		</div>

		{#if !status.needs_relogin}
			<section class="card upcoming" aria-labelledby="upcoming-h">
				<header class="upcoming-head">
					<h2 id="upcoming-h" class="type-subtitle">Upcoming FlexTime</h2>
				</header>
				{#if periodsError}
					<div class="upcoming-body">{@render failed(periodsError, () => void loadPeriods())}</div>
				{:else if !periods}
					<p class="upcoming-body type-body-sm muted" role="status">Loading your schedule…</p>
				{:else if periods.length === 0}
					<p class="upcoming-body type-body-sm muted">No FlexTime in the next two weeks.</p>
				{:else}
					<ul class="periods">
						{#each periods as p (`${p.period_id} ${p.date}`)}
							<li class="period">
								<div class="when">
									<span class="type-label tabular-nums">{formatDate(p.date)}</span>
									<span class="type-body-sm muted tabular-nums">
										{[p.title, formatTimeRange(p.start_time, p.end_time)].filter(Boolean).join(' · ')}
									</span>
								</div>
								{#if p.registration}
									<div class="signed">
										<span class="class-dot" style:background-color={accentVar(p.registration.name)} aria-hidden="true"></span>
										<span class="signed-text">
											<span>{p.registration.name}</span>
											{#if p.registration.location}
												<span class="type-body-sm muted">{p.registration.location}</span>
											{/if}
										</span>
										{#if p.registration.locked}
											<span class="state">Locked</span>
										{/if}
									</div>
								{:else}
									<span class="signed type-body-sm muted">Not signed up</span>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		<div class="account">
			<p class="field-hint note">
				{status.email ? `Minga account: ${status.email}` : 'Minga is connected.'}
			</p>
			<button type="button" class="btn btn-secondary btn-sm" aria-haspopup="dialog" onclick={() => (disconnectOpen = true)}>
				Disconnect Minga
			</button>
		</div>
	{/if}
</div>

{#if disconnectOpen}
	<Modal title="Disconnect Minga?" width="narrow" onClose={closeDisconnect}>
		<div class="stack">
			<p class="type-body note">
				Raven deletes your saved Minga login and your auto-signups, and stops signing you up. Classes
				you’re already signed up for stay that way.
			</p>
			{#if disconnectError}
				<div class="alert-error" role="alert">{disconnectError}</div>
			{/if}
		</div>
		{#snippet footer()}
			<button type="button" class="btn btn-secondary" disabled={disconnecting} onclick={closeDisconnect}>Cancel</button>
			<button type="button" class="btn btn-danger" disabled={disconnecting} onclick={disconnect}>
				{disconnecting ? 'Disconnecting…' : 'Disconnect'}
			</button>
		{/snippet}
	</Modal>
{/if}

<style>
	.flex-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	h2,
	.note {
		margin: 0;
	}

	.solo {
		width: 100%;
		max-width: 440px;
		margin: 0 auto;
	}

	.failed {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-sm);
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-md);
		align-items: start;
	}

	.picker,
	.picker-form {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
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

	.save-row {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.save-row .note:empty {
		display: none;
	}

	.picks {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.picks-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.empty-note {
		margin: 0;
	}

	.pick-list,
	.periods {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding: 10px 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.pick:first-child {
		border-top: none;
	}

	.pick-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.pick-name {
		display: flex;
		align-items: baseline;
		gap: 6px;
		font-weight: 600;
	}

	.state {
		flex-shrink: 0;
		padding: 2px 8px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-full);
		color: var(--color-on-surface-variant);
		font-size: 12px;
		font-weight: 500;
		line-height: 16px;
	}

	.state-on {
		border-color: transparent;
		background-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
		color: var(--color-primary);
	}

	.upcoming {
		padding: 0;
		overflow: hidden;
	}

	.upcoming-head,
	.upcoming-body {
		margin: 0;
		padding: 12px var(--space-md);
	}

	.upcoming-head {
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.period {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.period:first-child {
		border-top: none;
	}

	.when {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.signed {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.signed-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.account {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.account p {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	@media (min-width: 640px) {
		.save-row {
			flex-direction: row;
			align-items: center;
			justify-content: flex-end;
		}

		.save-row .note {
			margin-right: auto;
		}

		.period {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: center;
			gap: var(--space-md);
		}
	}

	/* Stitch: the picker takes two thirds, your auto-signups the rest. */
	@media (min-width: 960px) {
		.columns {
			grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
			gap: var(--space-lg);
		}

		.flex-page {
			gap: var(--space-lg);
		}
	}
</style>
