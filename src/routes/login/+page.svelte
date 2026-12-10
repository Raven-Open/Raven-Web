<script lang="ts">
	import { goto } from '$app/navigation';
	import { detectDeviceLabel, login } from '$lib/api/auth';
	import { ApiError } from '$lib/api/client';
	import { authStore } from '$lib/stores/auth.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';

	let email = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let backupCode = $state('');
	let useBackupCode = $state(false);
	let keepLoggedIn = $state(true);

	let submitting = $state(false);
	let formError = $state<string | null>(null);

	const BACKUP_CODE_PATTERN = /^[A-Z0-9]{5}(-[A-Z0-9]{5}){3}$/;

	function normalizeBackupCode(raw: string): string {
		const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
		if (compact.length !== 20) return raw.trim().toUpperCase();
		return compact.match(/.{5}/g)!.join('-');
	}

	function toggleMode() {
		useBackupCode = !useBackupCode;
		formError = null;
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		formError = null;

		const trimmedEmail = email.trim();
		if (!trimmedEmail) {
			formError = 'Enter your email address.';
			return;
		}

		let normalizedCode = '';
		if (useBackupCode) {
			normalizedCode = normalizeBackupCode(backupCode);
			if (!BACKUP_CODE_PATTERN.test(normalizedCode)) {
				formError = 'Enter a backup code in the format XXXXX-XXXXX-XXXXX-XXXXX.';
				return;
			}
		} else if (!password) {
			formError = 'Enter your password.';
			return;
		}

		submitting = true;
		try {
			const res = await login({
				email: trimmedEmail,
				...(useBackupCode ? { backup_code: normalizedCode } : { password }),
				keep_logged_in: keepLoggedIn,
				device_label: detectDeviceLabel()
			});
			authStore.setUser({ ...res.user, remaining_backup_codes: res.remaining_backup_codes });
			if (res.backup_code_used) {
				authStore.setNotice(`Backup code accepted. ${res.remaining_backup_codes} left.`);
			}
			await goto('/classes', { replaceState: true });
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

<AuthShell footerLabel="Log in">
	{#snippet headerRight()}
		<span class="header-prompt type-body-sm">New here?</span>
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
						type="email"
						class="input"
						autocomplete="username"
						placeholder="student@yourschool.org"
						bind:value={email}
						required
						disabled={submitting}
						aria-invalid={formError && !email.trim() ? 'true' : undefined}
					/>
				</div>
			</div>

			{#if useBackupCode}
				<div class="field">
					<label for="login-backup" class="field-label">Backup code</label>
					<input
						id="login-backup"
						type="text"
						class="input type-mono"
						autocomplete="off"
						autocapitalize="characters"
						spellcheck="false"
						placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
						aria-describedby="backup-hint"
						bind:value={backupCode}
						disabled={submitting}
					/>
					<p id="backup-hint" class="field-hint">Each backup code works once.</p>
				</div>
			{:else}
				<div class="field">
					<div class="label-row">
						<label for="login-password" class="field-label">Password</label>
						<span class="coming-pill">Reset coming soon</span>
					</div>
					<div class="input-icon-wrap">
						<span class="input-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
								<rect x="4" y="11" width="16" height="10" rx="2" />
								<path d="M8 11V7a4 4 0 0 1 8 0v4" />
							</svg>
						</span>
						<input
							id="login-password"
							type={showPassword ? 'text' : 'password'}
							class="input password-input"
							autocomplete="current-password"
							bind:value={password}
							required
							disabled={submitting}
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
				</div>
			{/if}

			<label class="check-row compact-check">
				<input type="checkbox" bind:checked={keepLoggedIn} disabled={submitting} />
				<span class="type-body">Keep me logged in on this device</span>
			</label>

			<button type="submit" class="btn btn-primary btn-block" disabled={submitting}>
				{submitting ? 'Logging in…' : 'Log in'}
			</button>
		</form>

		<div class="divider" aria-hidden="true">
			<span></span>
			<em>or</em>
			<span></span>
		</div>

		<button type="button" class="passkey-btn" disabled>
			<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<circle cx="9" cy="7" r="4" />
				<path d="M3 21v-2a4 4 0 0 1 4-4h4M16 11l2 2 4-4" />
			</svg>
			<span>Use a passkey</span>
			<span class="coming-pill">Coming soon</span>
		</button>

		<div class="backup-fallback">
			<span class="type-body-sm muted">{useBackupCode ? 'Remembered your password?' : 'Lost your device?'}</span>
			<button type="button" class="link-btn" onclick={toggleMode} disabled={submitting}>
				{useBackupCode ? 'Use my password instead' : 'Use a backup code'}
			</button>
		</div>
	</section>
</AuthShell>

<style>
	.header-prompt {
		display: none;
		color: var(--color-on-surface-variant);
	}

	@media (min-width: 480px) {
		.header-prompt {
			display: inline;
		}
	}

	.header-link {
		font-size: 14px;
		font-weight: 600;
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

	.label-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.password-input {
		padding-right: 42px;
	}

	.icon-end-btn {
		position: absolute;
		right: 4px;
		width: 36px;
		height: 36px;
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

	.divider {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		color: var(--color-on-surface-variant);
		font-size: 12px;
	}

	.divider span {
		flex: 1;
		height: 1px;
		background-color: var(--color-outline-variant);
	}

	.divider em {
		font-style: normal;
	}

	.passkey-btn {
		width: 100%;
		min-height: 44px;
		padding: 8px 14px;
		border-radius: var(--radius-md);
		border: 1px dashed var(--color-outline-variant);
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-sm);
		cursor: not-allowed;
	}

	.backup-fallback {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		text-align: center;
	}

	.muted {
		color: var(--color-on-surface-variant);
	}

	.link-btn {
		border: none;
		background: transparent;
		padding: 4px 6px;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 4px;
		cursor: pointer;
	}

	.link-btn:hover {
		color: var(--color-on-surface-variant);
	}
</style>
