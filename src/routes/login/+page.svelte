<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { safeRedirect } from '$lib/auth/redirect';
	import { detectDeviceLabel, login } from '$lib/api/auth';
	import { ApiError } from '$lib/api/client';
	import { authStore } from '$lib/stores/auth.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import {
		blurError,
		normalizeBackupCode,
		validateBackupCode,
		validateEmail,
		validateRequiredPassword
	} from '$lib/onboarding/helpers';

	let email = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let backupCode = $state('');
	let useBackupCode = $state(false);
	let keepLoggedIn = $state(true);

	let submitting = $state(false);
	let formError = $state<string | null>(null);

	// Validate on blur: nothing while typing the first characters; after leaving a field (or a
	// submit try) its error follows the value and clears once it's fine. Fields are never cleared.
	let touchedEmail = $state(false);
	let touchedPassword = $state(false);
	let touchedBackup = $state(false);
	const emailError = $derived(blurError(touchedEmail, email, validateEmail));
	const passwordError = $derived(blurError(touchedPassword, password, validateRequiredPassword));
	const backupError = $derived(blurError(touchedBackup, backupCode, validateBackupCode));

	function toggleMode() {
		useBackupCode = !useBackupCode;
		formError = null;
		// The other field starts fresh: its first blur is what shows an error, not this switch.
		touchedPassword = false;
		touchedBackup = false;
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		formError = null;

		const trimmedEmail = email.trim();
		touchedEmail = true;
		if (useBackupCode) touchedBackup = true;
		else touchedPassword = true;
		const invalidField = validateEmail(email)
			? 'login-email'
			: useBackupCode
				? validateBackupCode(backupCode)
					? 'login-backup'
					: null
				: validateRequiredPassword(password)
					? 'login-password'
					: null;
		if (invalidField) {
			document.getElementById(invalidField)?.focus();
			return;
		}
		const normalizedCode = useBackupCode ? normalizeBackupCode(backupCode) : '';

		submitting = true;
		try {
			const res = await login({
				email: trimmedEmail,
				...(useBackupCode ? { backup_code: normalizedCode } : { password }),
				keep_logged_in: keepLoggedIn,
				device_label: detectDeviceLabel()
			});
			authStore.setUser({ ...res.user, remaining_backup_codes: res.remaining_backup_codes }, { persistent: keepLoggedIn });
			if (res.backup_code_used) {
				authStore.setNotice(`Backup code accepted. ${res.remaining_backup_codes} left.`);
			}
			await goto(safeRedirect(page.url.searchParams.get('redirect')) ?? '/classes', { replaceState: true });
		} catch (err) {
			formError =
				err instanceof ApiError ? err.message : 'Unable to log in. Try again.';
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>Log in — Raven</title>
</svelte:head>

<AuthShell>
	{#snippet headerRight()}
		<span class="header-ask">New here?</span>
		<a href="/signup" class="link header-link">Sign up</a>
	{/snippet}

	<section class="card auth-card">
		<h1 class="type-headline">Log in to Raven</h1>

		<form class="stack" onsubmit={handleSubmit} novalidate>
			{#if formError}
				<div class="alert-error" role="alert">{formError}</div>
			{/if}

			<div class="field">
				<label for="login-email" class="field-label">Email</label>
				<div class="input-icon-wrap">
					<span class="input-icon" aria-hidden="true">
						<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
							<rect x="3" y="5" width="18" height="14" rx="2" />
							<path d="m3 7 9 6 9-6" />
						</svg>
					</span>
					<input
						id="login-email"
						name="email"
						type="email"
						class="input"
						autocomplete="username"
						placeholder="student@yourschool.org"
						bind:value={email}
						onblur={() => (touchedEmail = true)}
						required
						disabled={submitting}
						aria-invalid={emailError ? 'true' : undefined}
						aria-describedby={emailError ? 'login-email-error' : undefined}
					/>
				</div>
				{#if emailError}
					<p id="login-email-error" class="field-error">{emailError}</p>
				{/if}
			</div>

			{#if useBackupCode}
				<div class="field">
					<label for="login-backup" class="field-label">Backup code</label>
					<div class="input-icon-wrap">
						<span class="input-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
								<circle cx="7.5" cy="15.5" r="4.5" />
								<path d="m21 2-9.6 9.6" />
								<path d="m15.5 7.5 3 3L22 7l-3-3" />
							</svg>
						</span>
						<input
							id="login-backup"
							name="backup-code"
							type="text"
							class="input type-mono"
							autocomplete="one-time-code"
							autocapitalize="characters"
							spellcheck="false"
							placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
							aria-describedby={backupError ? 'login-backup-error backup-hint' : 'backup-hint'}
							aria-invalid={backupError ? 'true' : undefined}
							bind:value={backupCode}
							onblur={() => (touchedBackup = true)}
							disabled={submitting}
						/>
					</div>
					{#if backupError}
						<p id="login-backup-error" class="field-error">{backupError}</p>
					{/if}
					<p id="backup-hint" class="field-hint">Each backup code works once.</p>
					<p class="field-hint backup-recovery-hint">
						Lost your codes too? Email
						<a href="mailto:developer@raven.chronosirius.xyz" class="link">developer@raven.chronosirius.xyz</a>.
					</p>
					<button type="button" class="link-btn" onclick={toggleMode} disabled={submitting}>
						Use your password instead
					</button>
				</div>
			{:else}
				<div class="field">
					<label for="login-password" class="field-label">Password</label>
					<div class="input-icon-wrap">
						<span class="input-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
								<rect x="4" y="11" width="16" height="10" rx="2" />
								<path d="M8 11V7a4 4 0 0 1 8 0v4" />
							</svg>
						</span>
						<input
							id="login-password"
							name="password"
							type={showPassword ? 'text' : 'password'}
							class="input password-input"
							autocomplete="current-password"
							bind:value={password}
							onblur={() => (touchedPassword = true)}
							required
							disabled={submitting}
							aria-invalid={passwordError ? 'true' : undefined}
							aria-describedby={passwordError ? 'login-password-error' : undefined}
						/>
						<button
							type="button"
							class="icon-end-btn"
							aria-pressed={showPassword}
							aria-label={showPassword ? 'Hide password' : 'Show password'}
							onclick={() => (showPassword = !showPassword)}
						>
							{#if showPassword}
								<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-2.66 3.74M1 1l22 22" />
								</svg>
							{:else}
								<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
									<circle cx="12" cy="12" r="3" />
								</svg>
							{/if}
						</button>
					</div>
					{#if passwordError}
						<p id="login-password-error" class="field-error">{passwordError}</p>
					{/if}
					<button type="button" class="link-btn" onclick={toggleMode} disabled={submitting}>
						Forgot your password? Use a backup code
					</button>
				</div>
			{/if}

			<label class="check-row compact-check">
				<input type="checkbox" bind:checked={keepLoggedIn} disabled={submitting} />
				<span>Keep me logged in</span>
			</label>

			<button type="submit" class="btn btn-primary btn-block" disabled={submitting}>
				{submitting ? 'Logging in…' : 'Log in'}
			</button>
		</form>
	</section>
</AuthShell>

<style>
	.header-link {
		font-size: 14px;
		font-weight: 600;
	}

	.header-ask {
		display: none;
		font-size: 13px;
		color: var(--color-on-surface-variant);
	}

	@media (min-width: 560px) {
		.header-ask {
			display: inline;
		}
	}

	.field-error {
		margin: 0;
		font-size: 13px;
		line-height: 19px;
		color: var(--color-error);
	}

	.backup-recovery-hint {
		overflow-wrap: anywhere;
	}

	.auth-card {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding: var(--space-md);
	}

	@media (min-width: 480px) {
		.auth-card {
			padding: var(--space-lg);
			gap: var(--space-lg);
		}
	}

	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.password-input {
		padding-right: 42px;
	}

	.icon-end-btn {
		position: absolute;
		right: 4px;
		width: 36px;
		min-height: 36px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}

	.icon-end-btn:hover {
		color: var(--color-on-surface);
	}

	.compact-check {
		min-height: 36px;
		padding: 2px 0;
		align-items: center;
	}

	.compact-check input[type='checkbox'] {
		margin: 0;
	}

	.link-btn {
		align-self: flex-start;
		text-align: left;
		border: none;
		background: transparent;
		min-height: 24px;
		padding: 0;
		color: var(--color-primary);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
</style>
