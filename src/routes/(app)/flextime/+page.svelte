<script lang="ts">
	import { onMount } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import {
		disconnectMinga,
		getMingaActivities,
		getMingaDefault,
		getMingaPreregistrations,
		getMingaStatus,
		getMingaUpcoming,
		type MingaActivity,
		type MingaDefault,
		type MingaPeriod,
		type MingaPreregistration,
		type MingaStatus
	} from '$lib/api/minga';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import Modal from '$lib/components/Modal.svelte';
	import NotificationsControl from '$lib/components/NotificationsControl.svelte';
	import DefaultSignup from '$lib/components/flextime/DefaultSignup.svelte';
	import MingaSignIn from '$lib/components/flextime/MingaSignIn.svelte';
	import PeriodPicker from '$lib/components/flextime/PeriodPicker.svelte';
	import Periods from '$lib/components/flextime/Periods.svelte';
	import Preregistrations from '$lib/components/flextime/Preregistrations.svelte';
	import { classOptions, filterPeriods, type PeriodFilter } from '$lib/flextime/helpers';
	import { authStore } from '$lib/stores/auth.svelte';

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

	const filters: { value: PeriodFilter; label: string }[] = [
		{ value: 'all', label: 'All periods' },
		{ value: 'enrolled', label: 'Enrolled' },
		{ value: 'not-enrolled', label: 'Not enrolled' }
	];
	let filter = $state<PeriodFilter>('all');
	/** The period whose class list is open. */
	let picking = $state<MingaPeriod | null>(null);
	/** That period as last loaded. */
	const picked = $derived(periods?.find((p) => p.period_id === picking?.period_id) ?? picking);
	let registeredNote = $state('');

	const shownPeriods = $derived(filterPeriods(periods ?? [], filter));
	const enrolled = $derived(periods ? filterPeriods(periods, 'enrolled').length : null);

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
			defaultError = await explain(err, 'Could not load your default sign-up.');
		}
	}

	async function loadPreregs() {
		preregsError = null;
		try {
			preregs = (await getMingaPreregistrations()).preregistrations;
		} catch (err) {
			preregsError = await explain(err, 'Could not load your pre-registrations.');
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
		if (!status.connected || status.needs_relogin) return;
		void loadDefault();
		void loadPreregs();
		void loadActivities();
		void loadPeriods();
	}

	onMount(() => void load());

	function registered() {
		registeredNote = `You’re signed up for ${picking?.title ?? 'that period'}.`;
		picking = null;
		void loadPeriods();
	}

	function forget() {
		defaultSignup = preregs = activities = periods = null;
		picking = null;
	}

	function connected() {
		status = null;
		forget();
		void load();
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
			status = { connected: false, email: null, needs_relogin: false, inactive_off: false };
			forget();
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
			<NotificationsControl variant="prompt" />

			<section class="card summary" aria-label="Period summary">
				<p>
					<span class="type-headline tabular-nums">{enrolled ?? '–'}</span>
					<span class="type-body-sm muted">Registered Periods</span>
				</p>
				<p>
					<span class="type-headline tabular-nums unregistered">
						{periods && enrolled !== null ? periods.length - enrolled : '–'}
					</span>
					<span class="type-body-sm muted">Unregistered Periods</span>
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
					onSaved={(value) => (defaultSignup = value)}
				/>
			{:else}
				<section class="card stack" aria-labelledby="default-h">
					<h2 id="default-h" class="type-subtitle">Default ACCESS setup</h2>
					{#if defaultError}
						{@render failed(defaultError, () => void loadDefault())}
					{:else}
						<p class="type-body-sm muted note" role="status">Loading…</p>
					{/if}
				</section>
			{/if}

			{#if activitiesError}
				<div class="card">{@render failed(activitiesError, () => void loadActivities())}</div>
			{:else if activities && options.length === 0}
				<p class="type-body-sm muted note">
					No FlexTime classes to pick yet. They show up here once Minga lists them.
				</p>
			{/if}

			{#if periodsError}
				<div class="card">{@render failed(periodsError, () => void loadPeriods())}</div>
			{:else if !periods}
				<p class="type-body-sm muted note" role="status">Loading your schedule…</p>
			{:else if periods.length === 0}
				<p class="type-body-sm muted note">No FlexTime in the next two weeks.</p>
			{:else if shownPeriods.length === 0}
				<p class="type-body-sm muted note" role="status">
					{filter === 'enrolled' ? 'You’re not signed up for anything yet.' : 'You’re signed up for every period.'}
				</p>
			{:else}
				<Periods periods={shownPeriods} onOpen={(p) => (picking = p)} />
			{/if}
			<p class="sr-only" role="status">{registeredNote}</p>

			<Preregistrations
				items={preregs}
				loadError={preregsError}
				onRetry={() => void loadPreregs()}
				activities={activities ?? []}
				{options}
				{placeholder}
				{explain}
				onChanged={(items) => (preregs = items)}
			/>
		{/if}

		{#if status.connected}
			<div class="account">
				<p class="field-hint note">
					{status.email ? `Minga account: ${status.email}` : 'Minga is connected.'}
				</p>
				<button type="button" class="btn btn-secondary btn-sm" aria-haspopup="dialog" onclick={() => (disconnectOpen = true)}>
					Disconnect Minga
				</button>
			</div>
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

{#if disconnectOpen}
	<Modal title="Disconnect Minga?" width="narrow" onClose={closeDisconnect}>
		<div class="stack">
			<p class="type-body note">
				Raven deletes your saved Minga login, your default and your pre-registrations, and stops signing
				you up. Classes you’re already signed up for stay that way.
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
		width: 100%;
		max-width: 1040px;
		margin: 0 auto;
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

	.summary {
		display: grid;
		grid-template-columns: 1fr 1fr;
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

	.unregistered {
		color: var(--color-error);
	}

	.filters {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		overflow: hidden;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	.filters button {
		min-height: 40px;
		padding: var(--space-sm);
		border: none;
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.filters button + button {
		border-left: 1px solid var(--color-outline-variant);
	}

	.filters button:hover {
		background-color: var(--color-surface-container-low);
	}

	.filters button[aria-pressed='true'] {
		background-color: var(--color-surface-container);
		color: var(--color-on-surface);
	}

	.filters button:focus-visible {
		outline-offset: -2px;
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

	@media (min-width: 960px) {
		.flex-page {
			gap: var(--space-lg);
		}
	}
</style>
