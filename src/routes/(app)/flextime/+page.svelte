<script lang="ts">
	import { onMount } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/client';
	import {
		getMingaActivities,
		getMingaDefault,
		getMingaPreregistrations,
		getMingaStatus,
		getMingaUpcoming,
		type MingaActivity,
		type MingaDefault,
		type MingaPeriod,
		type MingaPeriodClass,
		type MingaPreregistration,
		type MingaStatus
	} from '$lib/api/minga';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { readLastUser } from '$lib/auth/lastUser';
	import DefaultSignup from '$lib/components/flextime/DefaultSignup.svelte';
	import MingaSignIn from '$lib/components/flextime/MingaSignIn.svelte';
	import PeriodPicker from '$lib/components/flextime/PeriodPicker.svelte';
	import Periods from '$lib/components/flextime/Periods.svelte';
	import Preregistrations from '$lib/components/flextime/Preregistrations.svelte';
	import { readFlexCache, writeFlexCache } from '$lib/flextime/cache';
	import {
		applyPendingRegistration,
		classOptions,
		emailBreakSegments,
		filterPeriods,
		type PeriodFilter
	} from '$lib/flextime/helpers';
	import { needsRegistration, splitOpenFirst } from '$lib/flextime/urgency';
	import { authStore } from '$lib/stores/auth.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { restoreScrollOnBack } from '$lib/navigation/restore';

	let status = $state<MingaStatus | null>(null);
	let statusError = $state<string | null>(null);
	let defaultSignup = $state<MingaDefault | null>(null);
	let defaultError = $state<string | null>(null);
	let preregs = $state<MingaPreregistration[] | null>(null);
	let preregsError = $state<string | null>(null);
	let activities = $state<MingaActivity[] | null>(null);
	let activitiesError = $state<string | null>(null);
	let periods = $state<MingaPeriod[] | null>(null);
	let periodsError = $state<string | null>(null);
	/** When the schedule was last pulled from Minga. */
	let syncedAt = $state<string | null>(null);
	let syncing = $state(false);
	let refreshingActivities = $state(false);
	let activitiesNote = $state('');
	let liveLoaded = $state(false);

	/** Saved copy of the last good load, read synchronously so returning students skip the skeletons. */
	const cached = readFlexCache(authStore.user?.id ?? readLastUser()?.userId ?? '');
	let cacheHydrated = cached !== null;
	if (cached) {
		status = cached.status;
		defaultSignup = cached.defaultSignup;
		preregs = cached.preregs;
		activities = cached.activities;
		periods = cached.periods;
		syncedAt = cached.syncedAt;
	}

	$effect(() => {
		const id = authStore.user?.id;
		if (!id || cacheHydrated || status !== null) return;
		cacheHydrated = true;
		const next = readFlexCache(id);
		if (!next) return;
		status = next.status;
		defaultSignup = next.defaultSignup;
		preregs = next.preregs;
		activities = next.activities;
		periods = next.periods;
		syncedAt = next.syncedAt;
	});

	function saveCache() {
		const id = authStore.user?.id;
		if (!id || !status) return;
		writeFlexCache(id, authStore.persistent, {
			status,
			defaultSignup,
			preregs,
			activities,
			periods,
			syncedAt
		});
	}

	/** One calm toast per refresh when saved data stays on screen after a failed request. */
	let toastedThisLoad = false;
	function staleToast() {
		if (toastedThisLoad) return;
		toastedThisLoad = true;
		uiStore.showStaleToast("Couldn't refresh FlexTime — showing saved copy.");
	}

	const filters: { value: PeriodFilter; label: string }[] = [
		{ value: 'all', label: 'All periods' },
		{ value: 'enrolled', label: 'Registered' },
		{ value: 'not-enrolled', label: 'Not registered' }
	];
	let filter = $state<PeriodFilter>('all');
	/** The period whose class list is open. */
	let picking = $state<MingaPeriod | null>(null);
	/** Deep-linked date from `/flextime?pick=YYYY-MM-DD`. */
	const pickDate = $derived(page.url.searchParams.get('pick')?.trim() || null);
	let handledPick = $state<string | null>(null);
	/** That period as last loaded. */
	const picked = $derived(periods?.find((p) => p.period_id === picking?.period_id) ?? picking);
	/** Periods whose sign-up just succeeded and is waiting on the schedule refetch. */
	let pendingPeriodIds = $state<Record<number, true>>({});
	/** Actionable note for `?pick=` issues, shown inline above the list rather than as a toast. */
	let pickNote = $state<string | null>(null);
	let registeredNote = $state('');

	const shownPeriods = $derived(filterPeriods(periods ?? [], filter));
	/** Phones: what can be registered for right now goes first; the summary, filters and the rest follow. */
	const PHONE = '(max-width: 639.98px)';
	/** Below AppFooter's desktop breakpoint the Minga account line lives in the page body instead of above the bottom nav. */
	const COMPACT = '(max-width: 1023.98px)';
	let phone = $state(typeof window !== 'undefined' && window.matchMedia(PHONE).matches);
	let compact = $state(typeof window !== 'undefined' && window.matchMedia(COMPACT).matches);
	$effect(() => {
		const phoneQuery = window.matchMedia(PHONE);
		const compactQuery = window.matchMedia(COMPACT);
		const sync = () => {
			phone = phoneQuery.matches;
			compact = compactQuery.matches;
		};
		sync();
		phoneQuery.addEventListener('change', sync);
		compactQuery.addEventListener('change', sync);
		return () => {
			phoneQuery.removeEventListener('change', sync);
			compactQuery.removeEventListener('change', sync);
		};
	});
	const split = $derived(phone ? splitOpenFirst(shownPeriods) : { openNow: [], rest: shownPeriods });
	const enrolled = $derived(periods ? filterPeriods(periods, 'enrolled').length : null);
	const hasOpenUnregistered = $derived(periods ? periods.some(needsRegistration) : false);

	const options = $derived(
		classOptions(activities ?? [], defaultSignup?.picks ?? [], ...(preregs ?? []).map((p) => p.picks))
	);
	const placeholder = $derived(
		options.length > 0
			? 'Select a class'
			: activities
				? 'No classes listed yet'
				: activitiesError
					? 'Classes unavailable'
					: 'Loading classes…'
	);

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
				status = { ...status, needs_relogin: true, inactive_off: false };
				return null;
			}
		}
		return errorMessage(err, fallback);
	}

	async function loadDefault() {
		defaultError = null;
		try {
			defaultSignup = await getMingaDefault();
		} catch (err) {
			const message = await explain(err, 'Could not load your default sign-up.');
			if (message && defaultSignup) staleToast();
			else defaultError = message;
		}
	}

	async function loadPreregs() {
		preregsError = null;
		try {
			preregs = (await getMingaPreregistrations()).preregistrations;
		} catch (err) {
			const message = await explain(err, 'Could not load your pre-registrations.');
			if (message && preregs) staleToast();
			else preregsError = message;
		}
	}

	async function loadActivities(): Promise<boolean> {
		activitiesError = null;
		try {
			activities = (await getMingaActivities()).activities;
			return true;
		} catch (err) {
			const message = await explain(err, 'Could not load classes from Minga.');
			if (message && activities) staleToast();
			else activitiesError = message;
			return false;
		}
	}

	async function refreshActivities() {
		if (refreshingActivities) return;
		refreshingActivities = true;
		activitiesNote = 'Updating available classes…';
		toastedThisLoad = false;
		try {
			const ok = await loadActivities();
			if (ok) {
				saveCache();
				activitiesNote = '';
				uiStore.showToast({ message: 'Available classes updated.' });
			} else {
				activitiesNote = 'Could not update available classes.';
			}
		} finally {
			refreshingActivities = false;
		}
	}

	async function loadPeriods() {
		periodsError = null;
		try {
			periods = (await getMingaUpcoming()).periods;
			syncedAt = new Date().toISOString();
		} catch (err) {
			const message = await explain(err, 'Could not load your FlexTime schedule.');
			if (message && periods) staleToast();
			else periodsError = message;
		} finally {
			liveLoaded = true;
		}
	}

	/** Also the footer's sync: what's already on screen stays there until it's replaced. */
	async function load() {
		syncing = true;
		statusError = null;
		toastedThisLoad = false;
		try {
			status = await getMingaStatus();
			if (!status.connected || status.needs_relogin) return;
			await Promise.all([loadDefault(), loadPreregs(), loadActivities(), loadPeriods()]);
		} catch (err) {
			const message = await explain(err, 'Could not check your Minga connection.');
			if (message && status) staleToast();
			else statusError = message;
		} finally {
			saveCache();
			syncing = false;
		}
	}

	onMount(() => void load());

	$effect(() => {
		if (!periods) return;
		restoreScrollOnBack('/flextime');
	});

	function isValidIsoDate(value: string): boolean {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
		const [y, m, d] = value.split('-').map(Number);
		const date = new Date(Date.UTC(y, m - 1, d));
		return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
	}

	function clearPickParam() {
		try {
			const url = new URL(page.url);
			url.searchParams.delete('pick');
			replaceState(url.pathname + url.search + url.hash, page.state);
		} catch {
			// Ignore if navigation state isn't ready yet.
		}
	}

	$effect(() => {
		if (!pickDate || pickDate === handledPick) return;
		if (!status) return;
		if (!isValidIsoDate(pickDate)) {
			handledPick = pickDate;
			clearPickParam();
			// The note shows only in the connected view; the sign-in card is already on screen otherwise.
			if (status.connected && !status.needs_relogin) pickNote = "Couldn't find that FlexTime day.";
			return;
		}
		if (!status.connected || status.needs_relogin) {
			if (syncing) return;
			handledPick = pickDate;
			clearPickParam();
			// Sign-in card is already on screen; no redundant toast.
			return;
		}
		if (!periods) return;
		const matched = periods.find((p) => p.date === pickDate || p.date?.startsWith(pickDate));
		if (matched) {
			pickNote = null;
			picking = matched;
			handledPick = pickDate;
			clearPickParam();
		} else if (liveLoaded && !syncing) {
			handledPick = pickDate;
			clearPickParam();
			pickNote = 'No open FlexTime period for that day.';
		}
	});

	const accountNote = $derived(
		status?.connected
			? status.email
				? `Minga account: ${status.email}`
				: 'Minga is connected.'
			: ''
	);

	$effect(() => {
		if (!status?.connected) return;
		uiStore.pageFooter = {
			note: compact ? '' : accountNote,
			syncedAt,
			syncing,
			onSync: () => void load()
		};
		return () => (uiStore.pageFooter = null);
	});

	function registered(chosen: MingaPeriodClass) {
		const periodId = picking?.period_id;
		picking = null;
		if (periodId !== undefined && periods) {
			periods = applyPendingRegistration(periods, periodId, chosen);
			pendingPeriodIds = { ...pendingPeriodIds, [periodId]: true };
		}
		registeredNote = '';
		uiStore.showToast({ message: `Signed up for ${chosen.name}.` });
		toastedThisLoad = false;
		void loadPeriods().then(() => {
			if (periodId !== undefined && !periodsError) {
				const { [periodId]: _done, ...rest } = pendingPeriodIds;
				pendingPeriodIds = rest;
			}
			saveCache();
		});
	}

	function forget() {
		defaultSignup = preregs = activities = periods = null;
		syncedAt = null;
		picking = null;
		pendingPeriodIds = {};
		pickNote = null;
	}

	function connected() {
		cacheHydrated = true;
		status = null;
		forget();
		void load();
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
	{/if}
	{#if !status}
		{#if !statusError}
			<div class="flex-skeleton">
				<div class="flex-skeleton-summary">
					<Skeleton variant="card" count={1} label="Loading FlexTime summary" />
					<Skeleton variant="card" count={1} label="Loading FlexTime status" />
				</div>
				<Skeleton variant="row" count={4} label="Loading FlexTime schedule" />
			</div>
		{/if}
	{:else}
		{#if !status.connected || status.needs_relogin}
			<div class="solo">
				<MingaSignIn
					initialEmail={status.email ?? authStore.user?.email ?? ''}
					relogin={status.needs_relogin}
					inactiveOff={status.inactive_off}
					onConnected={connected}
				/>
			</div>
		{:else}
			{#if pickNote}
				<div class="pick-note" role="status">
					<span class="type-body-sm">{pickNote}</span>
					<button
						type="button"
						class="pick-note-close"
						aria-label="Dismiss message"
						onclick={() => (pickNote = null)}
					>
						<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
							<path d="M6 6l12 12M18 6 6 18" />
						</svg>
					</button>
				</div>
			{/if}

			{#if split.openNow.length > 0}
				<Periods
					periods={split.openNow}
					pendingIds={pendingPeriodIds}
					idPrefix="open-day"
					onOpen={(p) => (picking = p)}
				/>
			{/if}

			<section class="card summary" aria-label="Period summary">
				<p>
					<span class="type-headline tabular-nums">{enrolled ?? '–'}</span>
					<span class="type-body-sm muted">Registered</span>
				</p>
				<p>
					<span class={['type-headline', 'tabular-nums', hasOpenUnregistered && 'unregistered']}>
						{periods && enrolled !== null ? periods.length - enrolled : '–'}
					</span>
					<span class="type-body-sm muted">Not registered</span>
				</p>
			</section>

			<div class="filters" role="group" aria-label="Filter periods">
				{#each filters as f (f.value)}
					<button type="button" class="type-label" aria-pressed={filter === f.value} onclick={() => (filter = f.value)}>
						{f.label}
					</button>
				{/each}
			</div>

			{#if defaultSignup}
				<DefaultSignup
					saved={defaultSignup}
					activities={activities ?? []}
					{options}
					{placeholder}
					{explain}
					onSaved={(value) => {
						defaultSignup = value;
						saveCache();
					}}
				/>
			{:else}
				<section class="card stack" aria-labelledby="default-h">
					<h2 id="default-h" class="type-subtitle">Default class</h2>
					{#if defaultError}
						{@render failed(defaultError, () => void loadDefault())}
					{:else}
						<Skeleton variant="line" count={2} label="Loading default setup" />
					{/if}
				</section>
			{/if}

			{#if activitiesError}
				<div class="card">{@render failed(activitiesError, () => void refreshActivities())}</div>
			{:else}
				<div class="activities-bar">
					<p class="type-body-sm muted note tabular-nums">
						{#if activities && options.length === 0}
							No FlexTime classes to pick yet. They show up here once Minga lists them.
						{:else if options.length > 0}
							{options.length} available {options.length === 1 ? 'class' : 'classes'}
						{:else}
							Available classes
						{/if}
					</p>
					<button
						type="button"
						class="btn btn-secondary btn-sm update-btn"
						aria-label="Update available FlexTime classes"
						aria-busy={refreshingActivities}
						disabled={refreshingActivities}
						onclick={() => void refreshActivities()}
					>
						Update
					</button>
				</div>
			{/if}
			<p class="sr-only" role="status">{activitiesNote}</p>

			{#if periodsError}
				<div class="card">{@render failed(periodsError, () => void loadPeriods())}</div>
			{/if}
			{#if !periods}
				{#if !periodsError}
					<Skeleton variant="row" count={3} label="Loading schedule" />
				{/if}
			{:else if periods.length === 0}
				<p class="type-body-sm muted note">No FlexTime in the next two weeks.</p>
			{:else if shownPeriods.length === 0}
				<p class="type-body-sm muted note" role="status">
					{filter === 'enrolled' ? 'Not registered for any period yet.' : 'Registered for every period.'}
				</p>
			{:else if split.rest.length > 0}
				<Periods periods={split.rest} pendingIds={pendingPeriodIds} onOpen={(p) => (picking = p)} />
			{/if}
			<p class="sr-only" role="status">{registeredNote}</p>

			<Preregistrations
				items={preregs}
				loadError={preregs ? null : preregsError}
				onRetry={() => void loadPreregs()}
				activities={activities ?? []}
				periods={periods ?? []}
				{options}
				{placeholder}
				{explain}
				onRefreshActivities={() => void refreshActivities()}
				{refreshingActivities}
				onChanged={(items) => {
					preregs = items;
					saveCache();
				}}
			/>

			<p class="type-body-sm muted account-note">
				{#if status.email}
					{@const emailParts = emailBreakSegments(status.email)}
					Minga account: {#each emailParts as part, i (i)}{part}{#if i < emailParts.length - 1}<wbr />{/if}{/each}
				{:else}
					Minga is connected.
				{/if}
			</p>
		{/if}
	{/if}
</div>

{#if picked}
	<PeriodPicker
		period={picked}
		{explain}
		onClose={() => (picking = null)}
		onRegistered={registered}
		onFailed={() => void loadPeriods()}
	/>
{/if}

<style>
	.flex-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		width: 100%;
		max-width: 1040px;
		margin: 0 auto;
		min-width: 0;
	}

	.flex-skeleton {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.flex-skeleton-summary {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-sm);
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

	.activities-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-width: 0;
	}

	.update-btn {
		min-height: 44px;
		min-width: 44px;
		flex-shrink: 0;
	}

	.summary {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		padding: 0;
	}

	.summary p {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		margin: 0;
		padding: var(--space-md);
		text-align: center;
	}

	.summary p + p {
		border-left: 1px solid var(--color-outline-variant);
	}

	.pick-note {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: var(--space-sm) var(--space-sm) var(--space-sm) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
		color: var(--color-on-surface);
	}

	.pick-note-close {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		min-height: 44px;
		margin: -4px -4px -4px 0;
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	@media (hover: hover) and (pointer: fine) {
		.pick-note-close:hover {
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
		}
	}

	.unregistered {
		color: var(--color-error);
	}

	.filters {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		overflow: hidden;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	.filters button {
		min-height: 40px;
		padding: var(--space-sm) var(--space-xs);
		border: none;
		background: transparent;
		font-size: 13px;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	@media (pointer: coarse) {
		.filters button {
			min-height: 44px;
		}
	}

	@media (min-width: 640px) {
		.filters button {
			padding: var(--space-sm);
			font-size: 14px;
		}
	}

	.filters button + button {
		border-left: 1px solid var(--color-outline-variant);
	}

	@media (hover: hover) and (pointer: fine) {
		.filters button:hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.filters button[aria-pressed='true'] {
		background-color: var(--color-surface-container);
		color: var(--color-on-surface);
	}

	.filters button:focus-visible {
		outline-offset: -2px;
	}

	.account-note {
		margin: 0;
		line-height: 1.4;
		overflow-wrap: break-word;
	}

	@media (min-width: 1024px) {
		.account-note {
			display: none;
		}
	}

	@media (min-width: 960px) {
		.flex-page {
			gap: var(--space-lg);
		}
	}
</style>
