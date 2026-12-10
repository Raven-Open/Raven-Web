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

		<section id="classroom" class="card row" aria-labelledby="classroom-h">
			<div class="row-text">
				<h2 id="classroom-h" class="type-subtitle">Google Classroom</h2>
				<p class="field-hint" role="status">
					{#if !classroomChecked}
						Checking…
					{:else if classroom?.connected}
						Connected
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
			{:else}
				<a href="/settings/classroom" class="btn btn-secondary btn-sm desktop-only">
					Set up<span class="sr-only"> Google Classroom</span>
				</a>
				<button type="button" class="btn btn-secondary btn-sm mobile-only" disabled>
					Set up<span class="sr-only"> Google Classroom (computer only)</span>
				</button>
			{/if}
		</section>

		<section id="studentvue" class="card stack" aria-labelledby="studentvue-h">
			<div class="title-tip">
				<h2 id="studentvue-h" class="type-subtitle">StudentVUE password</h2>
				<InfoTip
					label="About updating your StudentVUE password"
					text="Use this if your school reset it. Raven saves it only if StudentVUE accepts it. Your Raven password doesn't change."
				/>
			</div>
			<form class="stack" onsubmit={saveStudentVuePassword}>
				<div class="password-row">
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
					<button type="submit" class="btn btn-primary" disabled={svSaving || !svPassword}>
						{svSaving ? 'Checking…' : 'Update'}
					</button>
				</div>
				{#if svError}
					<div id="sv-error" class="alert-error" role="alert">{svError}</div>
				{/if}
				{#if svStatus}
					<p class="field-hint status-note" role="status">{svStatus}</p>
				{/if}
			</form>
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
	{/if}
</div>

<style>
	.settings {
		max-width: 720px;
	}

	#classroom,
	#studentvue {
		scroll-margin-top: 80px;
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
