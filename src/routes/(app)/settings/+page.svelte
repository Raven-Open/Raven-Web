<script lang="ts">
	import { onMount } from 'svelte';
	import { version as appVersion } from '$app/environment';
	import { goto } from '$app/navigation';
	import { getMe, getSessions, resetNextSteps, revokeSession, type SessionInfo } from '$lib/api/auth';
	import { getDevVersion } from '$lib/api/dev';
	import { ApiError } from '$lib/api/client';
	import { errorMessage, goToLogin, redirectIfUnauthorized } from '$lib/auth/guard';
	import { authStore } from '$lib/stores/auth.svelte';
	import { getClassroomStatus, refreshClassroomCourses, type ClassroomStatus } from '$lib/api/classroom';
	import { getCourseMatching } from '$lib/api/matching';
	import { getPushPreferences, updatePushPreferences, type GradeAlertsMode } from '$lib/api/push';
	import type { PushState } from '$lib/push/subscription';
	import { VERSION_STORAGE_KEY } from '$lib/pwa/updater';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { themeStore } from '$lib/stores/theme.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import MingaSettings from '$lib/components/flextime/MingaSettings.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import SettingsStatus from '$lib/components/SettingsStatus.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import NotificationsControl from '$lib/components/NotificationsControl.svelte';
	import ThemeSwitcher from '$lib/components/ThemeSwitcher.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';

	let sessions = $state<SessionInfo[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let status = $state('');
	let busyId = $state<string | null>(null);
	let loggingOut = $state(false);
	let classroom = $state<ClassroomStatus | null>(null);
	let classroomChecked = $state(false);

	let blurError = $state<string | null>(null);
	let gradeAlertsMode = $state<GradeAlertsMode>('instant');
	let digestTime = $state('18:00');
	let pushPrefsError = $state<string | null>(null);
	let pushPrefsSaving = $state(false);
	let devicePushState = $state<PushState | null>(null);
	const gradeAlertsDisabled = $derived(devicePushState !== null && devicePushState !== 'on');

	/** Shows the change at once; if the save fails it goes back and says so. */
	async function toggleBlur() {
		blurError = null;
		try {
			await privacyStore.setBlurGrades(!privacyStore.blurGrades);
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			blurError = errorMessage(err, 'Couldn’t save this setting. Try again.');
		}
	}

	async function setGradeAlertsMode(next: GradeAlertsMode) {
		if (gradeAlertsMode === next) return;
		const prev = gradeAlertsMode;
		gradeAlertsMode = next;
		pushPrefsError = null;
		pushPrefsSaving = true;
		try {
			const saved = await updatePushPreferences({ grade_alerts_mode: next });
			gradeAlertsMode = saved.grade_alerts_mode;
			digestTime = saved.digest_time;
		} catch (err) {
			gradeAlertsMode = prev;
			if (await redirectIfUnauthorized(err)) return;
			pushPrefsError = errorMessage(err, 'Couldn’t save grade alert setting. Try again.');
		} finally {
			pushPrefsSaving = false;
		}
	}

	async function saveDigestTime(event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		const next = target.value;
		if (!next || next === digestTime) return;
		const prev = digestTime;
		digestTime = next;
		pushPrefsError = null;
		pushPrefsSaving = true;
		try {
			const saved = await updatePushPreferences({ grade_alerts_mode: gradeAlertsMode, digest_time: next });
			gradeAlertsMode = saved.grade_alerts_mode;
			digestTime = saved.digest_time;
		} catch (err) {
			digestTime = prev;
			target.value = prev;
			if (await redirectIfUnauthorized(err)) return;
			pushPrefsError = errorMessage(err, 'Couldn’t save digest time. Try again.');
		} finally {
			pushPrefsSaving = false;
		}
	}

	const isDev = $derived(authStore.user?.is_dev === true);
	/** Connected, but Raven's script was updated and has to be redeployed. */
	const classroomUpdate = $derived(classroom?.connected === true && classroom.needs_setup === true);
	let devBusy = $state(false);
	let devSummary = $state('');
	let devOutput = $state('');

	const dateFormat = new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	function fmt(value: string | null | undefined): string {
		if (!value) return 'Never';
		const d = new Date(value);
		return Number.isNaN(d.getTime()) ? value : dateFormat.format(d);
	}

	async function loadSessions() {
		const res = await getSessions();
		sessions = res.sessions;
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const user = authStore.user ?? (await authStore.refreshMe());
			if (!user) {
				await goToLogin();
				return;
			}
			await loadSessions();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			error = err instanceof Error ? err.message : 'Unable to load settings.';
		} finally {
			loading = false;
		}
	}

	onMount(load);

	// The Classroom card shows live status; a failed check just leaves it neutral.
	onMount(async () => {
		try {
			classroom = await getClassroomStatus();
		} catch {
			classroom = null;
		} finally {
			classroomChecked = true;
		}
	});

	// Grade alert delivery preferences; keep defaults (instant / 18:00) if unavailable.
	onMount(async () => {
		try {
			const prefs = await getPushPreferences();
			gradeAlertsMode = prefs.grade_alerts_mode === 'digest' ? 'digest' : 'instant';
			if (prefs.digest_time) digestTime = prefs.digest_time;
		} catch {
			// Leave defaults in place until the server responds.
		}
	});

	async function revoke(session: SessionInfo) {
		busyId = session.id;
		error = null;
		status = '';
		try {
			await revokeSession(session.id);
			sessions = sessions.filter((s) => s.id !== session.id);
			status = 'Session revoked.';
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not revoke that session.';
		} finally {
			busyId = null;
		}
	}

	function describeError(err: unknown): string {
		if (err instanceof ApiError) return `${err.status} ${err.code}: ${err.message}`;
		return errorMessage(err, 'Something went wrong. Try again.');
	}

	function elapsed(since: number): number {
		return Math.round(performance.now() - since);
	}

	async function runDev(label: string, task: () => Promise<unknown>) {
		if (devBusy) return;
		devBusy = true;
		devSummary = `${label}: running…`;
		devOutput = '';
		const started = performance.now();
		try {
			const result = await task();
			devSummary = `${label}: ok in ${elapsed(started)} ms`;
			devOutput = JSON.stringify(result, null, 2);
		} catch (err) {
			devSummary = `${label}: failed in ${elapsed(started)} ms`;
			devOutput = describeError(err);
			await redirectIfUnauthorized(err);
		} finally {
			devBusy = false;
		}
	}

	const devSteps: { label: string; task: () => Promise<unknown> }[] = [
		{ label: 'Check /auth/me', task: () => getMe() },
		{
			label: 'Sync StudentVUE',
			task: async () => {
				const courses_count = await studentVueStore.sync();
				return { courses_count, last_synced_at: studentVueStore.lastSyncedAt };
			}
		},
		{
			label: 'Refresh Classroom',
			task: async () => {
				const res = await refreshClassroomCourses();
				void studentVueStore.refresh().catch(() => {});
				return res;
			}
		},
		{ label: 'Run course matching', task: () => getCourseMatching() },
		{
			label: 'Get server & PWA versions',
			task: async () => {
				const server = await getDevVersion();
				let versionJson: unknown = null;
				try {
					const res = await fetch('/_app/version.json', { cache: 'no-store' });
					versionJson = res.ok ? await res.json() : { status: res.status };
				} catch (err) {
					versionJson = { error: errorMessage(err, 'Failed to fetch version.json') };
				}
				let serviceWorker: Record<string, unknown> | null = null;
				try {
					if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
						const reg = await navigator.serviceWorker.getRegistration();
						if (reg) {
							const active = reg.active ?? reg.waiting ?? reg.installing;
							serviceWorker = {
								scope: reg.scope,
								state: active?.state ?? null,
								scriptURL: active?.scriptURL ?? null,
								hasWaiting: reg.waiting !== null
							};
						}
					}
				} catch (err) {
					serviceWorker = { error: errorMessage(err, 'Failed to inspect service worker') };
				}
				return {
					server,
					pwa: {
						sveltekit_version: appVersion,
						version_json: versionJson,
						service_worker: serviceWorker
					}
				};
			}
		},
		{
			label: 'Clear PWA version key',
			task: async () => {
				localStorage.removeItem(VERSION_STORAGE_KEY);
				return { removed: VERSION_STORAGE_KEY };
			}
		}
	];

	let deleteOpen = $state(false);
	let deleteModal = $state<ReturnType<typeof Modal> | undefined>();
	let deletePassword = $state('');
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	function closeDelete() {
		if (deleting) return;
		deleteOpen = false;
		deletePassword = '';
		deleteError = null;
	}

	async function deleteMyAccount(event: SubmitEvent) {
		event.preventDefault();
		if (!deletePassword || deleting) return;
		deleting = true;
		deleteError = null;
		try {
			await authStore.deleteAccount(deletePassword);
			await goto('/welcome', { replaceState: true });
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			deleteError = errorMessage(err, 'Could not delete your account. Try again.');
			deleting = false;
		}
	}

	async function logOut(everywhere: boolean) {
		loggingOut = true;
		error = null;
		try {
			if (everywhere) await authStore.logoutAll();
			else await authStore.logout();
			await goto('/welcome', { replaceState: true });
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not log out. Try again.';
			loggingOut = false;
		}
	}
</script>

<svelte:head>
	<title>Settings — Raven</title>
</svelte:head>

<div class="settings stack">
	{#if error}
		<div class="alert-error" role="alert">{error}</div>
	{/if}
	{#if status}
		<p class="field-hint status-note" role="status">{status}</p>
	{/if}

	{#if loading && !authStore.user}
		<Skeleton variant="card" count={3} label="Loading settings" />
	{:else if authStore.user}
		<section class="card stack" aria-labelledby="account-h">
			<h2 id="account-h" class="type-subtitle">Account</h2>
			<dl class="summary">
				<div class="wide">
					<dt>Email</dt>
					<dd>{authStore.user.email}</dd>
				</div>
				<div>
					<dt>Backup codes left</dt>
					<dd class="tabular-nums">{authStore.user.remaining_backup_codes}</dd>
				</div>
				<div>
					<dt>Privacy mode</dt>
					<dd class="inline-val">
						<span>Standard</span>
						<InfoTip
							label="About Standard privacy mode"
							text="Grades, attendance and school logins are encrypted at rest. Strict mode isn't available yet."
						/>
					</dd>
				</div>
			</dl>
		</section>

		<section class="card row" aria-labelledby="appearance-h">
			<div class="row-text">
				<h2 id="appearance-h" class="type-subtitle">Appearance</h2>
				<p class="field-hint">
					{themeStore.preference === 'system'
						? 'Matches your device'
						: themeStore.resolved === 'dark'
							? 'Dark'
							: 'Light'}
				</p>
			</div>
			<div class="row-actions">
				{#if themeStore.preference !== 'system'}
					<button type="button" class="btn btn-ghost btn-sm" onclick={() => themeStore.setTheme('system')}>
						Use device setting
					</button>
				{/if}
				<ThemeSwitcher />
			</div>
		</section>

		<section class="card stack" aria-labelledby="blur-h">
			<div class="row blur-row">
				<div class="row-text">
					<h2 id="blur-h" class="type-subtitle">Blur grades</h2>
					<p id="blur-hint" class="field-hint">Hide grades behind a blur until you tap or click them.</p>
				</div>
				<button
					type="button"
					role="switch"
					aria-checked={privacyStore.blurGrades}
					aria-labelledby="blur-h"
					aria-describedby="blur-hint"
					class="switch hit"
					class:on={privacyStore.blurGrades}
					onclick={toggleBlur}
				>
					<span class="switch-knob" aria-hidden="true"></span>
				</button>
			</div>
			{#if blurError}
				<div class="alert-error" role="alert">{blurError}</div>
			{/if}
		</section>

		<NotificationsControl variant="setting" onStateChange={(s) => (devicePushState = s)} />

		<section class="card stack grade-alerts-card" class:disabled={gradeAlertsDisabled} aria-labelledby="grade-alerts-h">
			<div class="row grade-alerts-row">
				<div class="row-text">
					<h2 id="grade-alerts-h" class="type-subtitle">Grade alerts</h2>
					<p id="grade-alerts-hint" class="field-hint">
						{gradeAlertsDisabled
							? 'Notifications required for grade digests. Notifications are a per-device setting.'
							: 'Grade alerts show the class name, never scores. Notifications are a per-device setting.'}
					</p>
				</div>
				<div
					class="segmented"
					role="group"
					aria-labelledby="grade-alerts-h"
					aria-describedby="grade-alerts-hint"
					aria-busy={pushPrefsSaving}
					aria-disabled={gradeAlertsDisabled}
				>
					<button
						type="button"
						disabled={gradeAlertsDisabled}
						aria-pressed={gradeAlertsMode === 'instant'}
						onclick={() => setGradeAlertsMode('instant')}
					>
						Instant
					</button>
					<button
						type="button"
						disabled={gradeAlertsDisabled}
						aria-pressed={gradeAlertsMode === 'digest'}
						onclick={() => setGradeAlertsMode('digest')}
					>
						Daily digest
					</button>
				</div>
			</div>
			{#if gradeAlertsMode === 'digest'}
				<div class="digest-time-field">
					<label class="field-label" for="digest-time">Digest time</label>
					<input
						id="digest-time"
						type="time"
						class="digest-time-input tabular-nums"
						value={digestTime}
						disabled={gradeAlertsDisabled}
						onchange={saveDigestTime}
					/>
				</div>
			{/if}
			{#if pushPrefsError}
				<div class="alert-error" role="alert">{pushPrefsError}</div>
			{/if}
		</section>

		<section id="classroom" class="card row" aria-labelledby="classroom-h">
			<div class="row-text">
				<h2 id="classroom-h" class="type-subtitle">Google Classroom</h2>
				<SettingsStatus warn={classroomUpdate}>
					{#if !classroomChecked}
						Checking…
					{:else if classroomUpdate}
						Update required
					{:else if classroom?.connected}
						Connected
					{:else if classroom && isDev}
						Not connected
					{:else if classroom}
						Not connected
					{:else}
						Couldn't check the connection
					{/if}
				</SettingsStatus>
			</div>
			{#if classroom?.connected}
				<a href="/settings/classroom" data-sveltekit-preload-data="hover" class="btn btn-secondary btn-sm">
					Manage<span class="sr-only"> Google Classroom</span>
				</a>
			{:else if isDev && !uiStore.hideDevButtons}
				<a href="/settings/classroom" data-sveltekit-preload-data="hover" class="btn btn-dev btn-sm">
					Set up<span class="sr-only"> Google Classroom</span>
				</a>
			{:else}
				<a href="/settings/classroom" data-sveltekit-preload-data="hover" class="btn btn-secondary btn-sm">
					Set up<span class="sr-only"> Google Classroom</span>
				</a>
			{/if}
		</section>

		<MingaSettings />

		<section id="studentvue" class="card row" aria-labelledby="studentvue-h">
			<div class="row-text">
				<h2 id="studentvue-h" class="type-subtitle">StudentVUE</h2>
				<SettingsStatus warn={studentVueStore.workerNeedsRelogin}>
					{studentVueStore.workerNeedsRelogin ? 'Sync paused' : 'Connected'}
				</SettingsStatus>
			</div>
			<a href="/settings/studentvue" data-sveltekit-preload-data="hover" class="btn btn-secondary btn-sm">
				Manage<span class="sr-only"> StudentVUE</span>
			</a>
		</section>

		<section class="card stack" aria-labelledby="sessions-h">
			<h2 id="sessions-h" class="type-subtitle">Where you're logged in</h2>

			{#if sessions.length === 0}
				<p class="field-hint">No active sessions.</p>
			{:else}
				<ul class="sessions">
					{#each sessions as session (session.id)}
						<li class="session">
							<div class="row-text">
								<span class="session-name">
									<span class="type-label">{session.device_label || 'Unknown device'}</span>
									{#if session.is_current}
										<span class="badge badge-primary">This device</span>
									{/if}
								</span>
								<span class="field-hint tabular-nums">Last active {fmt(session.last_seen_at)}</span>
							</div>
							{#if !session.is_current}
								<button
									type="button"
									class="btn btn-secondary btn-sm"
									disabled={busyId === session.id}
									aria-label={`Revoke session on ${session.device_label || 'unknown device'}`}
									onclick={() => revoke(session)}
								>
									{busyId === session.id ? 'Revoking…' : 'Revoke'}
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			<div class="actions">
				<button type="button" class="btn btn-secondary" disabled={loggingOut} onclick={() => logOut(false)}>
					Log out
				</button>
				<button type="button" class="btn btn-danger" disabled={loggingOut} onclick={() => logOut(true)}>
					Log out everywhere
				</button>
			</div>
		</section>

		<section class="card row" aria-labelledby="delete-h">
			<div class="row-text">
				<h2 id="delete-h" class="type-subtitle">Delete account</h2>
				<p class="field-hint">Permanently removes your account and everything Raven stored for you.</p>
			</div>
			<button type="button" class="btn btn-danger btn-sm" aria-haspopup="dialog" onclick={() => (deleteOpen = true)}>
				Delete<span class="sr-only"> account</span>
			</button>
		</section>

		{#if deleteOpen}
			<Modal bind:this={deleteModal} title="Delete your account?" width="narrow" onClose={closeDelete}>
				<form class="stack" onsubmit={deleteMyAccount}>
					<p class="type-body delete-text">
						This deletes your grades, attendance, saved school logins, class pairings and your edits to
						assignments. It can’t be undone. Nothing changes in StudentVUE or Google Classroom; if you made
						an Apps Script for Raven, you can delete it in your Google account.
					</p>
					<div class="field">
						<label class="field-label" for="delete-password">Your Raven password</label>
						<PasswordInput
							id="delete-password"
							autocomplete="current-password"
							bind:value={deletePassword}
							disabled={deleting}
							invalid={deleteError !== null}
							describedby={deleteError ? 'delete-error' : undefined}
							required
						/>
					</div>
					{#if deleteError}
						<div id="delete-error" class="alert-error" role="alert">{deleteError}</div>
					{/if}
					<div class="actions delete-actions">
						<button type="button" class="btn btn-secondary" onclick={() => deleteModal?.close()} disabled={deleting}>Cancel</button>
						<button type="submit" class="btn btn-danger" disabled={deleting || !deletePassword}>
							{deleting ? 'Deleting…' : 'Delete my account'}
						</button>
					</div>
				</form>
			</Modal>
		{/if}

		{#if isDev}
			<section class="card dev-card stack" aria-labelledby="dev-h">
				<h2 id="dev-h" class="type-subtitle">Dev tools</h2>
				<div class="row blur-row">
					<div class="row-text">
						<span id="hide-dev-h" class="type-label">Hide dev buttons</span>
						<p id="hide-dev-hint" class="field-hint">Hide developer action buttons on this device.</p>
					</div>
					<button
						type="button"
						role="switch"
						aria-checked={uiStore.hideDevButtons}
						aria-labelledby="hide-dev-h"
						aria-describedby="hide-dev-hint"
						class="switch hit"
						class:on={uiStore.hideDevButtons}
						onclick={() => uiStore.toggleHideDevButtons()}
					>
						<span class="switch-knob" aria-hidden="true"></span>
					</button>
				</div>
				{#if !uiStore.hideDevButtons}
					<div class="dev-row">
						{#each devSteps as s (s.label)}
							<button type="button" class="btn btn-dev" disabled={devBusy} onclick={() => runDev(s.label, s.task)}>
								{s.label}
							</button>
						{/each}
						<a href="/onboarding/studentvue?restart" data-sveltekit-preload-data="tap" class="btn btn-dev">Restart onboarding</a>
						<button type="button" class="btn btn-dev" disabled={devBusy} onclick={() => runDev('Show Next steps again', resetNextSteps)}>
							Show Next steps again
						</button>
					</div>
					<p class="dev-status" role="status">{devSummary}</p>
					{#if devOutput}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll it) -->
						<pre class="dev-log" role="region" aria-label="Dev tool output" tabindex="0">{devOutput}</pre>
					{/if}
				{/if}
			</section>
		{/if}
	{/if}
</div>

<style>
	/* On wide windows the cards flow into as many columns as there's room for. */
	@media (min-width: 1100px) {
		.settings {
			display: block;
			columns: 3 420px;
			column-gap: var(--space-md);
		}

		.settings > :global(*) {
			break-inside: avoid;
			margin: 0 0 var(--space-md);
		}

		.settings > :global([role='alert']),
		.settings > :global([role='status']) {
			column-span: all;
		}
	}

	.blur-row .switch {
		flex-shrink: 0;
	}

	/* Dim only the controls; the heading and hint keep full contrast. */
	.grade-alerts-card.disabled .segmented,
	.grade-alerts-card.disabled .digest-time-field {
		opacity: 0.55;
	}

	.grade-alerts-card.disabled .segmented,
	.grade-alerts-card.disabled .digest-time-input {
		pointer-events: none;
	}

	.grade-alerts-row {
		flex-wrap: wrap;
	}

	.grade-alerts-card .segmented button {
		min-height: 44px;
		padding: 0 var(--space-md);
	}

	.digest-time-field {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		flex-wrap: wrap;
	}

	.digest-time-input {
		min-height: 44px;
		padding: var(--space-xs) var(--space-sm);
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 16px;
		line-height: 1.25;
	}

	.digest-time-input:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	/* The switch is 24 px tall; this stretches its tap area to 44 px without changing the layout. */
	.hit::before {
		content: '';
		position: absolute;
		inset: -10px -4px;
	}

	.delete-text {
		margin: 0;
	}

	.delete-actions {
		justify-content: flex-end;
	}

	.status-note {
		color: var(--color-primary);
		font-weight: 500;
	}

	.summary {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-sm) var(--space-md);
	}

	.summary .wide {
		grid-column: 1 / -1;
	}

	.summary dt {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.summary dd {
		margin: 0;
		font-size: 14px;
		overflow-wrap: anywhere;
	}

	.inline-val {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.row,
	.session {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.row-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.row-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-xs);
	}

	.sessions {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.session {
		padding: 10px 0;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.session:first-child {
		padding-top: 0;
	}

	.session-name {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}
</style>
