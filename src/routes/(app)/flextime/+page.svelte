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
	import { accentVar } from '$lib/classes/accent';
	import Modal from '$lib/components/Modal.svelte';
	import NotificationsControl from '$lib/components/NotificationsControl.svelte';
	import DefaultSignup from '$lib/components/flextime/DefaultSignup.svelte';
	import MingaSignIn from '$lib/components/flextime/MingaSignIn.svelte';
	import Preregistrations from '$lib/components/flextime/Preregistrations.svelte';
	import { classOptions, formatTimeRange } from '$lib/flextime/helpers';
	import { formatDate } from '$lib/format';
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

	function forget() {
		defaultSignup = preregs = activities = periods = null;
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

			{#if activitiesError}
				<div class="card">{@render failed(activitiesError, () => void loadActivities())}</div>
			{:else if activities && options.length === 0}
				<p class="type-body-sm muted note">
					No FlexTime classes to pick yet. They show up here once Minga lists them.
				</p>
			{/if}

			<div class="columns">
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
						<h2 id="default-h" class="type-title">Default sign-up</h2>
						{#if defaultError}
							{@render failed(defaultError, () => void loadDefault())}
						{:else}
							<p class="type-body-sm muted note" role="status">Loading…</p>
						{/if}
					</section>
				{/if}
				<Preregistrations
					items={preregs}
					loadError={preregsError}
					onRetry={() => void loadPreregs()}
					{options}
					{placeholder}
					{explain}
					onChanged={(items) => (preregs = items)}
				/>
			</div>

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
											<span class="state-pill">Locked</span>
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

	.periods {
		list-style: none;
		margin: 0;
		padding: 0;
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
		.period {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: center;
			gap: var(--space-md);
		}
	}

	@media (min-width: 960px) {
		.columns {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-lg);
		}

		.flex-page {
			gap: var(--space-lg);
		}
	}
</style>
