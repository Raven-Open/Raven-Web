<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { getMe, getSessions, revokeSession, type SessionInfo } from '$lib/api/auth';
	import { ApiError } from '$lib/api/client';
	import { errorMessage, goToLogin, redirectIfUnauthorized } from '$lib/auth/guard';
	import { authStore } from '$lib/stores/auth.svelte';
	import { getClassroomStatus, refreshClassroomCourses, type ClassroomStatus } from '$lib/api/classroom';
	import { getCourseMatching } from '$lib/api/matching';
	import {
		getStudentVueCredentials,
		updateStudentVueCredentials,
		updateStudentVuePassword
	} from '$lib/api/studentvue';
	import { VERSION_STORAGE_KEY } from '$lib/pwa/updater';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { themeStore } from '$lib/stores/theme.svelte';
	import MingaSettings from '$lib/components/flextime/MingaSettings.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import NotificationsControl from '$lib/components/NotificationsControl.svelte';
	import ThemeSwitcher from '$lib/components/ThemeSwitcher.svelte';
	import Modal from '$lib/components/Modal.svelte';

	let sessions = $state<SessionInfo[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let status = $state('');
	let busyId = $state<string | null>(null);
	let loggingOut = $state(false);
	let svPassword = $state('');
	let svSaving = $state(false);
	let svError = $state<string | null>(null);
	let svStatus = $state('');
	let classroom = $state<ClassroomStatus | null>(null);
	let classroomChecked = $state(false);

	const isDev = $derived(authStore.user?.is_dev === true);
	let svUsername = $state('');
	let svSkipVerify = $state(false);
	let svSyncing = $state(false);
	let svSyncResult = $state('');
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
			if (user.is_dev === true) void loadStudentVueLogin();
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

	async function loadStudentVueLogin() {
		try {
			const info = await getStudentVueCredentials();
			if (!svUsername) svUsername = info.username ?? '';
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			svError = `Couldn't load the saved StudentVUE login. ${describeError(err)}`;
		}
	}

	function describeError(err: unknown): string {
		if (err instanceof ApiError) return `${err.status} ${err.code}: ${err.message}`;
		return errorMessage(err, 'Unknown error');
	}

	function elapsed(since: number): number {
		return Math.round(performance.now() - since);
	}

	async function syncStudentVueNow() {
		if (svSyncing) return;
		svSyncing = true;
		svSyncResult = 'Syncing…';
		const started = performance.now();
		try {
			const count = await studentVueStore.sync();
			svSyncResult = `Synced ${count} classes in ${elapsed(started)} ms`;
		} catch (err) {
			svSyncResult = `Sync failed in ${elapsed(started)} ms. ${describeError(err)}`;
			await redirectIfUnauthorized(err);
		} finally {
			svSyncing = false;
		}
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
			label: 'Clear PWA version key',
			task: async () => {
				localStorage.removeItem(VERSION_STORAGE_KEY);
				return { removed: VERSION_STORAGE_KEY };
			}
		}
	];

	async function saveStudentVuePassword(event: SubmitEvent) {
		event.preventDefault();
		if (!svPassword || svSaving) return;
		svSaving = true;
		svError = null;
		svStatus = '';
		const started = performance.now();
		// An unverified save says nothing about whether the worker can log in.
		const skipped = isDev && svSkipVerify;
		try {
			if (isDev) {
				await updateStudentVueCredentials({
					username: svUsername.trim() || undefined,
					password: svPassword,
					district_id: 'ca-pleas',
					skip_verify: svSkipVerify
				});
				svStatus = skipped
					? `StudentVUE login saved without a portal check (${elapsed(started)} ms).`
					: `StudentVUE login updated (${elapsed(started)} ms). Background sync is resuming.`;
			} else {
				await updateStudentVuePassword(svPassword);
				svStatus = 'StudentVUE password updated. Background sync is resuming.';
			}
			svPassword = '';
			// The worker clears the banner flag once its own login succeeds.
			if (!skipped) studentVueStore.workerNeedsRelogin = false;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			if (isDev) {
				svError = `${describeError(err)} (${elapsed(started)} ms)`;
				return;
			}
			svError =
				err instanceof ApiError && err.status === 429
					? 'Too many password updates. Try again in a while.'
					: err instanceof Error
						? err.message
						: 'Could not update your StudentVUE password.';
		} finally {
			svSaving = false;
		}
	}

	let deleteOpen = $state(false);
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

	{#if loading}
		<div class="card">
			<p class="type-body" role="status">Loading…</p>
		</div>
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
							text="Grades, attendance and school logins are encrypted at rest. Strict mode is coming soon."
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

		<NotificationsControl variant="setting" />

		<section id="classroom" class="card row" aria-labelledby="classroom-h">
			<div class="row-text">
				<h2 id="classroom-h" class="type-subtitle">Google Classroom</h2>
				<p class="field-hint" role="status">
					{#if !classroomChecked}
						Checking…
					{:else if classroom?.connected}
						Connected
					{:else if classroom && isDev}
						Not connected
					{:else if classroom}
						<span class="desktop-only">Not connected</span>
						<span class="mobile-only">Set up Google Classroom on a computer</span>
					{:else}
						Couldn't check the connection
					{/if}
				</p>
			</div>
			{#if classroom?.connected}
				<a href="/settings/classroom" class="btn btn-secondary btn-sm">
					Manage<span class="sr-only"> Google Classroom</span>
				</a>
			{:else if isDev}
				<a href="/settings/classroom" class="btn btn-dev btn-sm">
					Set up<span class="sr-only"> Google Classroom</span>
				</a>
			{:else}
				<a href="/settings/classroom" class="btn btn-secondary btn-sm desktop-only">
					Set up<span class="sr-only"> Google Classroom</span>
				</a>
				<button type="button" class="btn btn-secondary btn-sm mobile-only" disabled>
					Set up<span class="sr-only"> Google Classroom (computer only)</span>
				</button>
			{/if}
		</section>

		<div class="minga-wrap">
			<MingaSettings />
			<p class="field-hint help-hint">
				<a href="/help/minga-password?from=settings" class="link">Sign in to Minga with Google?</a>
			</p>
		</div>

		<section id="studentvue" class="card stack" aria-labelledby="studentvue-h">
			<div class="title-tip">
				<h2 id="studentvue-h" class="type-subtitle">{isDev ? 'StudentVUE login' : 'StudentVUE password'}</h2>
				<InfoTip
					label="About updating your StudentVUE password"
					text="Use this if your school reset it. Raven saves it only if StudentVUE accepts it. Your Raven password doesn't change."
				/>
			</div>
			<form class="stack" onsubmit={saveStudentVuePassword}>
				{#if isDev}
					<div class="field">
						<label class="field-label" for="sv-username">StudentVUE email / username</label>
						<input
							id="sv-username"
							class="input"
							type="text"
							autocomplete="off"
							autocapitalize="off"
							spellcheck="false"
							bind:value={svUsername}
							disabled={svSaving}
						/>
					</div>
				{/if}
				<div class="password-row" class:dev-password-row={isDev}>
					<input
						id="sv-password"
						class="input"
						type="password"
						autocomplete="off"
						aria-label="New StudentVUE password"
						placeholder="New password"
						bind:value={svPassword}
						disabled={svSaving}
						aria-invalid={svError ? 'true' : undefined}
						aria-describedby={svError ? 'sv-error' : undefined}
						required
					/>
					{#if isDev}
						<button type="submit" class="btn btn-dev" disabled={svSaving || !svPassword}>
							{svSaving ? 'Saving…' : 'Update StudentVUE login'}
						</button>
					{:else}
						<button type="submit" class="btn btn-primary" disabled={svSaving || !svPassword}>
							{svSaving ? 'Checking…' : 'Update'}
						</button>
					{/if}
				</div>
				{#if isDev}
					<label class="check-row">
						<input type="checkbox" bind:checked={svSkipVerify} disabled={svSaving} />
						<span>Skip portal check (dev)</span>
					</label>
				{/if}
				{#if svError}
					<div id="sv-error" class="alert-error" role="alert">{svError}</div>
				{/if}
				{#if svStatus}
					<p class="field-hint status-note" role="status">{svStatus}</p>
				{/if}
			</form>
			<p class="field-hint help-hint">
				<a href="/help/studentvue-password?from=settings" class="link">Sign in to StudentVUE with Google?</a>
			</p>
			{#if isDev}
				<div class="dev-row">
					<button type="button" class="btn btn-dev" disabled={svSyncing} onclick={syncStudentVueNow}>
						Sync StudentVUE now
					</button>
					<p class="dev-status" role="status">{svSyncResult}</p>
				</div>
			{/if}
		</section>

		<section class="card stack" aria-labelledby="sessions-h">
			<h2 id="sessions-h" class="type-subtitle">Where you're logged in</h2>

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
			<Modal title="Delete your account?" width="narrow" onClose={closeDelete}>
				<form class="stack" onsubmit={deleteMyAccount}>
					<p class="type-body delete-text">
						This deletes your grades, attendance, saved school logins, class pairings and your edits to
						assignments. It can’t be undone. Nothing changes in StudentVUE or Google Classroom; if you made
						an Apps Script for Raven, you can delete it in your Google account.
					</p>
					<div class="field">
						<label class="field-label" for="delete-password">Your Raven password</label>
						<input
							id="delete-password"
							class="input"
							type="password"
							autocomplete="current-password"
							bind:value={deletePassword}
							disabled={deleting}
							aria-invalid={deleteError ? 'true' : undefined}
							aria-describedby={deleteError ? 'delete-error' : undefined}
							required
						/>
					</div>
					{#if deleteError}
						<div id="delete-error" class="alert-error" role="alert">{deleteError}</div>
					{/if}
					<div class="actions delete-actions">
						<button type="button" class="btn btn-secondary" onclick={closeDelete} disabled={deleting}>Cancel</button>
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
				<div class="dev-row">
					{#each devSteps as s (s.label)}
						<button type="button" class="btn btn-dev" disabled={devBusy} onclick={() => runDev(s.label, s.task)}>
							{s.label}
						</button>
					{/each}
					<a href="/onboarding/studentvue?restart" class="btn btn-dev">Restart onboarding</a>
				</div>
				<p class="dev-status" role="status">{devSummary}</p>
				{#if devOutput}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll it) -->
					<pre class="dev-log" role="region" aria-label="Dev tool output" tabindex="0">{devOutput}</pre>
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

	#classroom,
	#studentvue {
		scroll-margin-top: 64px;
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

	.minga-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.help-hint {
		margin: 0;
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

	.inline-val,
	.title-tip {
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

	.password-row {
		display: flex;
		gap: var(--space-sm);
	}

	.password-row .input {
		flex: 1;
		min-width: 0;
	}

	/* The dev button's longer label goes under the field on phones. */
	@media (max-width: 479px) {
		.dev-password-row {
			flex-direction: column;
		}

		.dev-password-row .input {
			flex: none;
		}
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
	.desktop-only {
		display: none;
	}

	@media (min-width: 768px) {
		.desktop-only {
			display: inline-flex;
		}

		span.desktop-only {
			display: inline;
		}

		.mobile-only {
			display: none;
		}
	}
</style>
