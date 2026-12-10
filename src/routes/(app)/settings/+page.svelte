<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { getSessions, revokeSession, type SessionInfo } from '$lib/api/auth';
	import { ApiError } from '$lib/api/client';
	import { authStore } from '$lib/stores/auth.svelte';
	import { getClassroomStatus, type ClassroomStatus } from '$lib/api/classroom';
	import { updateStudentVuePassword } from '$lib/api/studentvue';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { themeStore } from '$lib/stores/theme.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import ThemeSwitcher from '$lib/components/ThemeSwitcher.svelte';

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

	const dateFormat = new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	function fmt(value: string | null | undefined): string {
		if (!value) return 'Never';
		const d = new Date(value);
		return Number.isNaN(d.getTime()) ? value : dateFormat.format(d);
	}

	function verifiedLabel(via: string | null): string {
		if (!via) return 'Not verified';
		if (via === 'studentvue') return 'StudentVUE login';
		if (via === 'email') return 'Email';
		return via.replace(/_/g, ' ');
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
				await goto('/login', { replaceState: true });
				return;
			}
			await loadSessions();
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				authStore.setUser(null);
				await goto('/login', { replaceState: true });
				return;
			}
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

	async function saveStudentVuePassword(event: SubmitEvent) {
		event.preventDefault();
		if (!svPassword || svSaving) return;
		svSaving = true;
		svError = null;
		svStatus = '';
		try {
			await updateStudentVuePassword(svPassword);
			svPassword = '';
			svStatus = 'StudentVUE password updated. Background sync is resuming.';
			// The worker clears the banner flag once its own login succeeds.
			studentVueStore.workerNeedsRelogin = false;
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				authStore.setUser(null);
				await goto('/login', { replaceState: true });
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

<div class="settings">
	<div class="stack">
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
				<h2 id="account-h" class="type-title">Account</h2>
				<dl class="summary">
					<div>
						<dt>Email</dt>
						<dd>{authStore.user.email}</dd>
					</div>
					<div>
						<dt>Verified via</dt>
						<dd>{verifiedLabel(authStore.user.verified_via)}</dd>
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
								text="Grades, attendance, and school credentials are encrypted at rest. Strict mode coming soon."
							/>
						</dd>
					</div>
				</dl>
			</section>

			<section class="card appearance-card" aria-labelledby="appearance-h">
				<div>
					<h2 id="appearance-h" class="type-title">Appearance</h2>
					<p class="field-hint">
						{themeStore.preference === 'system'
							? `Following system (${themeStore.resolved})`
							: themeStore.resolved === 'dark'
								? 'Dark mode'
								: 'Light mode'}
					</p>
				</div>
				<div class="appearance-actions">
					{#if themeStore.preference !== 'system'}
						<button type="button" class="btn btn-ghost btn-sm" onclick={() => themeStore.setTheme('system')}>
							Use system
						</button>
					{/if}
					<ThemeSwitcher />
				</div>
			</section>

			<section id="studentvue" class="card stack" aria-labelledby="studentvue-h">
				<h2 id="studentvue-h" class="type-title">StudentVUE credentials</h2>
				<p class="field-hint">
					If your school reset your StudentVUE password, enter the new one here. Raven checks it with
					StudentVUE first and only saves it if it works. It doesn't change your Raven password.
				</p>
				<form class="stack" onsubmit={saveStudentVuePassword}>
					<div class="field">
						<label for="sv-password" class="field-label">New StudentVUE password</label>
						<input
							id="sv-password"
							class="input"
							type="password"
							autocomplete="off"
							bind:value={svPassword}
							disabled={svSaving}
							aria-invalid={svError ? 'true' : undefined}
							aria-describedby={svError ? 'sv-error' : undefined}
							required
						/>
					</div>
					{#if svError}
						<div id="sv-error" class="alert-error" role="alert">{svError}</div>
					{/if}
					{#if svStatus}
						<p class="field-hint status-note" role="status">{svStatus}</p>
					{/if}
					<div class="actions">
						<button type="submit" class="btn btn-primary" disabled={svSaving || !svPassword}>
							{svSaving ? 'Checking with StudentVUE…' : 'Update StudentVUE password'}
						</button>
					</div>
				</form>
			</section>

			<section id="classroom" class="card stack" aria-labelledby="classroom-h">
				<div class="card-title-row">
					<h2 id="classroom-h" class="type-title">Google Classroom</h2>
					{#if classroom?.connected}
						<span class="badge badge-primary">Connected</span>
					{:else if classroomChecked && classroom}
						<span class="badge">Not connected</span>
					{/if}
				</div>
				{#if !classroomChecked}
					<p class="field-hint" role="status">Checking your connection…</p>
				{:else if classroom?.connected}
					<p class="field-hint">
						Raven is reading your classes, classwork and announcements from Google Classroom.
					</p>
				{:else if classroom}
					<p class="field-hint">
						Connect Google Classroom to see classwork and announcements. Raven works with StudentVUE on its own
						without it.
					</p>
				{:else}
					<p class="field-hint">Couldn't check your Google Classroom connection right now.</p>
				{/if}
				<div class="actions">
					<a href="/settings/classroom" class="btn btn-secondary">
						{classroom?.connected ? 'Manage Google Classroom' : 'Set up Google Classroom'}
					</a>
				</div>
			</section>

			<section class="card stack" aria-labelledby="sessions-h">
				<h2 id="sessions-h" class="type-title">Active sessions</h2>
				<p class="field-hint">Devices currently logged in to your account.</p>

				<ul class="sessions">
					{#each sessions as session (session.id)}
						<li class="session">
							<div class="session-main">
								<div class="session-name">
									<span class="type-label">{session.device_label || 'Unknown device'}</span>
									{#if session.is_current}
										<span class="badge">This device</span>
									{/if}
								</div>
								<dl class="session-meta tabular-nums">
									<div><dt>Created</dt><dd>{fmt(session.created_at)}</dd></div>
									<div><dt>Last seen</dt><dd>{fmt(session.last_seen_at)}</dd></div>
									<div><dt>Expires</dt><dd>{fmt(session.expires_at)}</dd></div>
								</dl>
							</div>
							{#if !session.is_current}
								<button
									type="button"
									class="btn btn-secondary btn-sm"
									disabled={busyId === session.id}
									aria-label={`Revoke session on ${session.device_label || 'unknown device'}`}
									onclick={() => revoke(session)}
								>
									{busyId === session.id ? 'Revoking...' : 'Revoke'}
								</button>
							{/if}
						</li>
					{:else}
						<li class="field-hint">No other sessions.</li>
					{/each}
				</ul>
			</section>

			<section class="card stack" aria-labelledby="logout-h">
				<h2 id="logout-h" class="type-title">Log out</h2>
				<div class="actions">
					<button type="button" class="btn btn-secondary" disabled={loggingOut} onclick={() => logOut(false)}>
						Log out
					</button>
					<button type="button" class="btn btn-danger" disabled={loggingOut} onclick={() => logOut(true)}>
						Log out everywhere
					</button>
				</div>
				<p class="field-hint">Logging out everywhere ends every session, including this one.</p>
			</section>

		{/if}
	</div>
</div>

<style>
	.settings {
		max-width: 720px;
	}

	#classroom,
	#studentvue {
		scroll-margin-top: 80px;
	}

	.card-title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.card-title-row h2 {
		margin: 0;
	}

	.status-note {
		color: var(--color-primary);
		font-weight: 500;
	}

	.summary {
		margin: 0;
		display: grid;
		gap: var(--space-sm);
	}

	.summary dt,
	.session-meta dt {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.summary dd,
	.session-meta dd {
		margin: 0;
		font-size: 14px;
		overflow-wrap: anywhere;
	}

	.inline-val {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.appearance-card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.appearance-actions {
		display: flex;
		align-items: center;
		gap: var(--space-xs);
		flex-shrink: 0;
	}

	.sessions {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}

	.session {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-sm);
		padding: var(--space-md) 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.session-main {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}

	.session-name {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.session-meta {
		margin: 0;
		display: grid;
		gap: 2px var(--space-lg);
	}

	.badge {
		padding: 2px 8px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-primary);
		color: var(--color-primary);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.2px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	@media (min-width: 640px) {
		.summary {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.session {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
		}

		.session-meta {
			grid-template-columns: repeat(3, auto);
		}
	}
</style>
