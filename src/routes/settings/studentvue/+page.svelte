<script lang="ts">
	import { onMount } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import {
		getStudentVueCredentials,
		getStudentVuePeriod,
		updateStudentVueCredentials,
		updateStudentVuePassword,
		updateStudentVuePeriod,
		type GradingPeriodSummary
	} from '$lib/api/studentvue';
	import { errorMessage, goToLogin, redirectIfUnauthorized, userError } from '$lib/auth/guard';
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { studentVueState } from '$lib/settings/connections';
	import { uiStore } from '$lib/stores/ui.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import ManageCard from '$lib/components/ManageCard.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import Select, { type SelectGroup } from '$lib/components/Select.svelte';
	import '$lib/styles/app.css';

	// Like the Classroom and Minga pages: a full page outside the app sidebar.
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let loadDetail = $state<string | null>(null);
	let connectedAs = $state<string | null>(null);
	const conn = $derived(studentVueState(studentVueStore.workerNeedsRelogin));

	const isDev = $derived(authStore.user?.is_dev === true);
	const showDev = $derived(isDev && !uiStore.hideDevButtons);
	let username = $state('');
	let password = $state('');
	let skipVerify = $state(false);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let notice = $state('');
	let syncing = $state(false);
	let syncResult = $state('');

	let periods = $state<GradingPeriodSummary[]>([]);
	let savedPeriodChoice = $state('');
	let periodChoice = $state('');
	let periodSaving = $state(false);
	let periodError = $state<string | null>(null);
	let periodNotice = $state('');

	const defaultPeriod = $derived(periods.find((p) => p.is_default) ?? null);
	const periodGroups = $derived.by<SelectGroup[]>(() => {
		const byGroup = new Map<string, GradingPeriodSummary[]>();
		for (const p of periods) {
			const key = p.group_name || '';
			byGroup.set(key, [...(byGroup.get(key) ?? []), p]);
		}
		const entries = [...byGroup.entries()];
		const groups: SelectGroup[] = [
			{
				label: '',
				options: [
					{
						value: '',
						label: defaultPeriod ? `Default (${defaultPeriod.name})` : 'Default (StudentVUE)'
					}
				]
			}
		];
		for (const [group, items] of entries) {
			groups.push({
				label: group && entries.length > 1 ? group : '',
				options: items.map((p) => ({
					value: p.period_gu,
					label: p.name
				}))
			});
		}
		return groups;
	});

	async function load() {
		loading = true;
		loadError = null;
		loadDetail = null;
		try {
			const user = authStore.user ?? (await authStore.refreshMe());
			if (!user) {
				await goToLogin();
				return;
			}
			const [info, periodInfo] = await Promise.all([
				getStudentVueCredentials(),
				getStudentVuePeriod(),
				studentVueStore.refresh()
			]);
			connectedAs = info.username;
			if (!username) username = info.username ?? '';
			periods = periodInfo.periods;
			const nextChoice = periodInfo.preferred_period_gu ?? '';
			savedPeriodChoice = nextChoice;
			periodChoice = nextChoice;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = "Couldn't load your StudentVUE connection.";
			const detail = userError(err, '');
			loadDetail = detail ? detail : null;
		} finally {
			loading = false;
		}
	}

	onMount(load);

	function describeError(err: unknown): string {
		if (err instanceof ApiError) return `${err.status} ${err.code}: ${err.message}`;
		return errorMessage(err, 'Something went wrong. Try again.');
	}

	function elapsed(since: number): number {
		return Math.round(performance.now() - since);
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!password || saving) return;
		saving = true;
		error = null;
		notice = '';
		const started = performance.now();
		// An unverified save says nothing about whether the worker can log in.
		const skipped = showDev && skipVerify;
		try {
			if (showDev) {
				const saved = await updateStudentVueCredentials({
					username: username.trim() || undefined,
					password,
					district_id: 'ca-pleas',
					skip_verify: skipVerify
				});
				if (saved.username) connectedAs = saved.username;
				notice = skipped
					? `StudentVUE login saved without a portal check (${elapsed(started)} ms).`
					: `StudentVUE login updated (${elapsed(started)} ms). Background sync is resuming.`;
			} else {
				await updateStudentVuePassword(password);
				notice = 'StudentVUE password updated. Background sync is resuming.';
			}
			password = '';
			// The worker clears the banner flag once its own login succeeds.
			if (!skipped) studentVueStore.workerNeedsRelogin = false;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			if (showDev) {
				error = `${describeError(err)} (${elapsed(started)} ms)`;
				return;
			}
			error =
				err instanceof ApiError && err.status === 429
					? 'Too many password updates. Try again in a while.'
					: err instanceof ApiError
						? errorMessage(err, "Couldn't update your StudentVUE password. Try again.")
						: "Couldn't update your StudentVUE password. Try again.";
		} finally {
			saving = false;
		}
	}

	async function changePeriod(next: string) {
		if (periodSaving) return;
		const previous = savedPeriodChoice;
		periodChoice = next;
		periodSaving = true;
		periodError = null;
		periodNotice = '';
		try {
			const updated = await updateStudentVuePeriod(next || null);
			periods = updated.periods;
			const saved = updated.preferred_period_gu ?? '';
			savedPeriodChoice = saved;
			periodChoice = saved;
			studentVueStore.clearDetails();
			periodNotice = 'Grading period saved. Syncing grades…';
			try {
				await studentVueStore.sync();
				periodNotice = 'Grading period saved and grades synced.';
			} catch (syncErr) {
				if (await redirectIfUnauthorized(syncErr)) return;
				await studentVueStore.refresh().catch(() => {});
				periodNotice =
					syncErr instanceof ApiError && syncErr.status === 429
						? 'Grading period saved. Grades will update on the next sync.'
						: 'Grading period saved. Couldn’t sync right now—try again shortly.';
			}
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			periodChoice = previous;
			periodError = errorMessage(err, "Couldn't save your grading period. Try again.");
		} finally {
			periodSaving = false;
		}
	}

	async function syncNow() {
		if (syncing) return;
		syncing = true;
		syncResult = 'Syncing…';
		const started = performance.now();
		try {
			const count = await studentVueStore.sync();
			syncResult = `Synced ${count} classes in ${elapsed(started)} ms`;
		} catch (err) {
			syncResult = `Sync failed in ${elapsed(started)} ms. ${describeError(err)}`;
			await redirectIfUnauthorized(err);
		} finally {
			syncing = false;
		}
	}
</script>

<svelte:head>
	<title>StudentVUE — Raven</title>
</svelte:head>

<AuthShell maxWidth="medium">
	{#snippet headerRight()}
		<a href="/settings" class="link skip">Back to settings</a>
	{/snippet}

	<h1 class="type-headline page-title">StudentVUE</h1>

	{#if loading}
		<p class="type-body muted" role="status">Loading…</p>
	{:else if loadError}
		<div class="alert-error" role="alert">
			{loadError}
			{#if loadDetail}<span class="error-detail">{loadDetail}</span>{/if}
		</div>
		<button type="button" class="btn btn-primary" onclick={load}>Try again</button>
	{:else}
		<ManageCard
			name="StudentVUE connection"
			title={conn.label}
			detail={studentVueStore.workerNeedsRelogin
				? 'Raven couldn’t sign in to StudentVUE. If your password changed, update it.'
				: connectedAs}
			ok={conn.kind === 'connected'}
		>
			<form class="stack form" onsubmit={save}>
				<h3 class="type-subtitle">{showDev ? 'StudentVUE login' : 'Update password'}</h3>
				<p class="field-hint">
					Use this if your school reset it. Raven saves it only if StudentVUE accepts it. Your Raven
					password doesn’t change.
				</p>
				<p class="field-hint">
					Raven keeps your StudentVUE password encrypted and uses it only to sync your grades. To remove it,
					delete your account in Settings.
				</p>
				{#if showDev}
					<div class="field">
						<label class="field-label" for="sv-username">StudentVUE email / username</label>
						<input
							id="sv-username"
							class="input"
							type="text"
							autocomplete="off"
							autocapitalize="off"
							spellcheck="false"
							bind:value={username}
							disabled={saving}
						/>
					</div>
				{/if}
				<div class="field">
					<label class="field-label" for="sv-password">New StudentVUE password</label>
					<PasswordInput
						id="sv-password"
						bind:value={password}
						disabled={saving}
						invalid={error !== null}
						describedby={error ? 'sv-error' : undefined}
						required
					/>
				</div>
				{#if showDev}
					<label class="check-row">
						<input type="checkbox" bind:checked={skipVerify} disabled={saving} />
						<span>Skip portal check (dev)</span>
					</label>
				{/if}
				{#if error}
					<div id="sv-error" class="alert-error" role="alert">{error}</div>
				{/if}
				{#if notice}
					<p class="field-hint status-note" role="status">{notice}</p>
				{/if}
				<div class="actions">
					{#if showDev}
						<button type="submit" class="btn btn-dev" disabled={saving || !password}>
							{saving ? 'Saving…' : 'Update StudentVUE login'}
						</button>
					{:else}
						<button type="submit" class="btn btn-primary" disabled={saving || !password}>
							{saving ? 'Checking…' : 'Update password'}
						</button>
					{/if}
				</div>
			</form>
			<p class="field-hint">
				<a href="/help/studentvue-password?from=settings" class="link">Sign in to StudentVUE with Google?</a>
			</p>
			{#if showDev}
				<div class="actions">
					<button type="button" class="btn btn-dev" disabled={syncing} onclick={syncNow}>
						Sync StudentVUE now
					</button>
					<p class="dev-status" role="status">{syncResult}</p>
				</div>
			{/if}
		</ManageCard>

		{#if connectedAs || periods.length > 0}
			<section class="card stack period-card" aria-label="Grading period">
				<div class="period-copy">
					<h2 class="type-subtitle">Grading period</h2>
					<p class="field-hint">
						Choose which grading period Raven shows and syncs. StudentVUE’s default is used when left on
						Default.
					</p>
				</div>
				{#if periods.length === 0}
					<p class="field-hint">Sync StudentVUE first to choose a grading period.</p>
				{:else}
					<div class="field period-field">
						<label class="field-label" for="sv-grading-period">Active grading period</label>
						<Select
							id="sv-grading-period"
							ariaLabel="Active grading period"
							value={periodChoice}
							groups={periodGroups}
							disabled={periodSaving}
							ariaInvalid={periodError !== null}
							ariaDescribedby={periodError ? 'sv-period-error' : undefined}
							onchange={(v) => void changePeriod(v)}
						/>
					</div>
				{/if}
				{#if periodError}
					<div id="sv-period-error" class="alert-error" role="alert">{periodError}</div>
				{/if}
				{#if periodNotice}
					<p class="field-hint status-note" role="status">{periodNotice}</p>
				{/if}
			</section>
		{/if}
	{/if}
</AuthShell>

<style>
	.page-title {
		align-self: stretch;
	}

	.error-detail {
		display: block;
		margin-top: 4px;
	}

	.skip {
		font-size: 14px;
		font-weight: 600;
	}

	.form {
		align-self: stretch;
	}

	.form h3 {
		margin: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.status-note {
		color: var(--color-primary);
		font-weight: 500;
	}

	.dev-status {
		margin: 0;
		font-size: 13px;
		color: var(--color-on-surface-variant);
	}

	.period-card {
		align-items: stretch;
		width: 100%;
	}

	.period-copy {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.period-copy h2,
	.period-copy p {
		margin: 0;
	}

	.period-field {
		max-width: 320px;
	}
</style>
