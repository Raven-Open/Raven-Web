<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { version as appVersion } from '$app/environment';
	import { goto } from '$app/navigation';
	import { getMe, getSessions, resetNextSteps, revokeSession, type SessionInfo } from '$lib/api/auth';
	import type { MingaStatus } from '$lib/api/minga';
	import { getStudentVueCredentials, type StudentVueCredentialInfo } from '$lib/api/studentvue';
	import { getDevVersion } from '$lib/api/dev';
	import { ApiError } from '$lib/api/client';
	import { errorMessage, goToLogin, redirectIfUnauthorized, userError } from '$lib/auth/guard';
	import { authStore } from '$lib/stores/auth.svelte';
	import { getClassroomStatus, refreshClassroomCourses, type ClassroomStatus } from '$lib/api/classroom';
	import { getCourseMatching } from '$lib/api/matching';
	import { VERSION_STORAGE_KEY } from '$lib/pwa/updater';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { studentVueState } from '$lib/settings/connections';
	import { uiStore } from '$lib/stores/ui.svelte';
	import MingaSettings from '$lib/components/flextime/MingaSettings.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import SettingsStatus from '$lib/components/SettingsStatus.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import NotificationsControl from '$lib/components/NotificationsControl.svelte';
	import ThemeSwitcher from '$lib/components/ThemeSwitcher.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import ShortcutsModal from '$lib/components/ShortcutsModal.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';

	let sessions = $state<SessionInfo[]>([]);
	let loading = $state(true);
	/** Loading the page failed. Revoke and log out errors go inside the Sessions card. */
	let error = $state<string | null>(null);
	let sessionError = $state<string | null>(null);
	let status = $state('');
	let confirmingAll = $state(false);
	let busyId = $state<string | null>(null);
	let loggingOut = $state(false);
	let classroom = $state<ClassroomStatus | null>(null);
	let classroomChecked = $state(false);
	let mingaStatus = $state<MingaStatus | null>(null);
	let svInfo = $state<StudentVueCredentialInfo | null>(null);
	let shortcutsOpen = $state(false);
	let mingaChecked = $state(false);
	let logoutEverywhereBtn = $state<HTMLButtonElement | null>(null);
	let cancelLogoutEverywhereBtn = $state<HTMLButtonElement | null>(null);

	/** The confirm replaces the trigger, so focus moves into it (Cancel, the safe choice) and back out. */
	async function askLogOutEverywhere() {
		confirmingAll = true;
		await tick();
		cancelLogoutEverywhereBtn?.focus();
	}

	async function cancelLogOutEverywhere() {
		confirmingAll = false;
		await tick();
		logoutEverywhereBtn?.focus();
	}

	let blurError = $state<string | null>(null);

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

	const isDev = $derived(authStore.user?.is_dev === true);
	/** Connected, but Raven's script was updated and has to be redeployed. */
	const classroomUpdate = $derived(classroom?.connected === true && classroom.needs_setup === true);
	const sv = $derived(studentVueState(studentVueStore.workerNeedsRelogin));
	/** Which alerts the connections can send, for the Notifications hint; `null` until Minga's status is known. */
	const alerts = $derived(
		mingaChecked ? { grades: true, flextime: mingaStatus?.connected === true } : null
	);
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
			error = userError(err, "Couldn't load settings. Check your connection, then try again.");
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

	// Only for the account line under StudentVUE; a failed read just leaves the line out.
	onMount(async () => {
		try {
			svInfo = await getStudentVueCredentials();
		} catch {
			svInfo = null;
		}
	});

	async function revoke(session: SessionInfo) {
		busyId = session.id;
		sessionError = null;
		status = '';
		try {
			await revokeSession(session.id);
			sessions = sessions.filter((s) => s.id !== session.id);
			status = 'Session revoked.';
		} catch (err) {
			sessionError = userError(err, "Couldn't revoke that session. Try again.");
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
		sessionError = null;
		try {
			if (everywhere) await authStore.logoutAll();
			else await authStore.logout();
			await goto('/welcome', { replaceState: true });
		} catch (err) {
			sessionError = userError(err, "Couldn't log out. Try again.");
			loggingOut = false;
			confirmingAll = false;
		}
	}
</script>

<svelte:head>
	<title>Settings — Raven</title>
</svelte:head>

<div class="settings">
	{#if error}
		<div class="alert-error" role="alert">{error}</div>
	{/if}

	{#if loading && !authStore.user}
		<Skeleton variant="card" count={3} label="Loading settings" />
	{:else if authStore.user}
		<div class="groups">
			<section class="group" aria-labelledby="display-g">
				<h2 id="display-g" class="type-title">Display and privacy</h2>
				<div class="stack">
					<section class="card row appearance-row" aria-labelledby="appearance-h">
						<h3 id="appearance-h" class="type-subtitle">Appearance</h3>
						<ThemeSwitcher variant="segmented" labelledby="appearance-h" />
					</section>

					<section class="card stack" aria-labelledby="blur-h">
						<div class="row blur-row">
							<div class="row-text">
								<h3 id="blur-h" class="type-subtitle">Blur grades</h3>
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

					<NotificationsControl variant="setting" {alerts} />

					<!-- Only where there is a keyboard to press `?` on. -->
					<section class="card row shortcuts-row" aria-labelledby="shortcuts-h">
						<div class="row-text">
							<h3 id="shortcuts-h" class="type-subtitle">Keyboard shortcuts</h3>
							<p class="field-hint">Press ? on any page.</p>
						</div>
						<button type="button" class="btn btn-secondary btn-sm" aria-haspopup="dialog" onclick={() => (shortcutsOpen = true)}>
							View<span class="sr-only"> keyboard shortcuts</span>
						</button>
					</section>
				</div>
			</section>

			<section class="group" aria-labelledby="connections-g">
				<h2 id="connections-g" class="type-title">Connections</h2>
				<div class="stack">
					<section id="classroom" class="card row" aria-labelledby="classroom-h">
						<div class="row-text">
							<h3 id="classroom-h" class="type-subtitle">Google Classroom</h3>
							<SettingsStatus warn={classroomUpdate}>
								{#if !classroomChecked}
									Checking…
								{:else if classroomUpdate}
									Update required
								{:else if classroom?.connected}
									Connected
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

					<MingaSettings
						onStatus={(s) => {
							mingaStatus = s;
							mingaChecked = true;
						}}
					/>

					<section id="studentvue" class="card row" aria-labelledby="studentvue-h">
						<div class="row-text">
							<h3 id="studentvue-h" class="type-subtitle">StudentVUE</h3>
							<SettingsStatus warn={sv.warn}>{sv.label}</SettingsStatus>
							{#if svInfo?.username}
								<p class="field-hint account">{svInfo.username}</p>
							{/if}
						</div>
						<a href="/settings/studentvue" data-sveltekit-preload-data="hover" class="btn btn-secondary btn-sm">
							Manage<span class="sr-only"> StudentVUE</span>
						</a>
					</section>
				</div>
			</section>

			<section class="group" aria-labelledby="account-g">
				<h2 id="account-g" class="type-title">Account and devices</h2>
				<div class="stack">
					<section class="card stack" aria-labelledby="account-h">
						<h3 id="account-h" class="type-subtitle">Account</h3>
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

					<section class="card stack" aria-labelledby="sessions-h">
						<h3 id="sessions-h" class="type-subtitle">Where you're logged in</h3>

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

						{#if sessionError}
							<div class="alert-error" role="alert">{sessionError}</div>
						{/if}
						{#if status}
							<p class="field-hint status-note" role="status">{status}</p>
						{/if}

						{#if confirmingAll}
							<div class="confirm" role="group" aria-labelledby="logout-all-h">
								<h4 id="logout-all-h" class="type-label">Log out everywhere?</h4>
								<p class="field-hint">
									{sessions.length > 1 ? `Signs you out on all ${sessions.length} devices` : 'Signs you out'} and turns
									off notifications on them.
								</p>
								<div class="actions">
									<button type="button" class="btn btn-danger" disabled={loggingOut} onclick={() => logOut(true)}>
										{loggingOut ? 'Logging out…' : 'Log out everywhere'}
									</button>
									<button
										type="button"
										class="btn btn-secondary"
										bind:this={cancelLogoutEverywhereBtn}
										disabled={loggingOut}
										onclick={cancelLogOutEverywhere}
									>
										Cancel
									</button>
								</div>
							</div>
						{:else}
							<div class="actions">
								<button type="button" class="btn btn-secondary" disabled={loggingOut} onclick={() => logOut(false)}>
									{loggingOut ? 'Logging out…' : 'Log out'}
								</button>
								<button
									type="button"
									class="btn btn-danger"
									bind:this={logoutEverywhereBtn}
									disabled={loggingOut}
									onclick={askLogOutEverywhere}
								>
									Log out everywhere
								</button>
							</div>
						{/if}
					</section>

					<section class="card row" aria-labelledby="delete-h">
						<div class="row-text">
							<h3 id="delete-h" class="type-subtitle">Delete account</h3>
							<p class="field-hint">Permanently removes your account and everything Raven stored for you.</p>
						</div>
						<button type="button" class="btn btn-danger btn-sm" aria-haspopup="dialog" onclick={() => (deleteOpen = true)}>
							Delete<span class="sr-only"> account</span>
						</button>
					</section>
				</div>
			</section>
		</div>

		{#if shortcutsOpen}
			<ShortcutsModal onClose={() => (shortcutsOpen = false)} />
		{/if}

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
						<a href="/dev/flags" data-sveltekit-preload-data="tap" class="btn btn-dev">Feature flags</a>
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
	.settings {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	/* Groups stack on phones; on wide windows they sit in two columns, in reading order. */
	.groups {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-xl);
		align-items: start;
	}

	@media (min-width: 1100px) {
		.groups {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	.group {
		display: flex;
		flex-direction: column;
		gap: var(--space-compact);
		min-width: 0;
	}

	/* Only a keyboard can press ?, so the row is for fine pointers. */
	.row.shortcuts-row {
		display: none;
	}

	@media (hover: hover) and (pointer: fine) {
		.row.shortcuts-row {
			display: flex;
		}
	}

	.appearance-row {
		flex-wrap: wrap;
	}

	.account {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.confirm {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-md);
	}

	.confirm h4,
	.confirm p {
		margin: 0;
	}

	.blur-row .switch {
		flex-shrink: 0;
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
