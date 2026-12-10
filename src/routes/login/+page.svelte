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

<AuthShell title="Log in to Raven" subtitle="Welcome back." showThemeSwitcher={true}>
	<form class="card stack" onsubmit={handleSubmit} novalidate>
		{#if formError}
			<div class="alert-error" role="alert">{formError}</div>
		{/if}

		<div class="field">
			<label for="login-email" class="field-label">Email</label>
			<input
				id="login-email"
				type="email"
				class="input"
				autocomplete="username"
				bind:value={email}
				required
				disabled={submitting}
				aria-invalid={formError && !email.trim() ? 'true' : undefined}
			/>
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
				<p id="backup-hint" class="field-hint">
					Each backup code works once.
				</p>
			</div>
		{:else}
			<div class="field">
				<label for="login-password" class="field-label">Password</label>
				<div class="password-wrap">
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
						class="toggle-visibility"
						aria-pressed={showPassword}
						aria-label={showPassword ? 'Hide password' : 'Show password'}
						onclick={() => (showPassword = !showPassword)}
					>
						{showPassword ? 'Hide' : 'Show'}
					</button>
				</div>
			</div>
		{/if}

		<label class="check-row">
			<input type="checkbox" bind:checked={keepLoggedIn} disabled={submitting} />
			<span>
				<span class="check-title">Keep me logged in on this device</span>
				<span class="field-hint">Keeps your session active for background sync (push notifications are planned later).</span>
			</span>
		</label>

		<button type="submit" class="btn btn-primary btn-block" disabled={submitting}>
			{submitting ? 'Logging in...' : 'Log in'}
		</button>

		<button type="button" class="btn btn-ghost btn-block" onclick={toggleMode} disabled={submitting}>
			{useBackupCode ? 'Use my password instead' : 'Use a backup code'}
		</button>

		<p class="v1-note">
			<span class="v1-tag">v1 only</span>
			<span>
				Password reset and passkey login aren’t available yet — keep your backup codes safe to
				recover your account.
			</span>
		</p>

		<p class="type-body-sm footer-link">
			New to Raven? <a href="/signup" class="link">Create account</a>
		</p>
	</form>
</AuthShell>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.password-wrap {
		position: relative;
		display: flex;
		align-items: center;
	}

	.password-input {
		padding-right: 68px;
	}

	.toggle-visibility {
		position: absolute;
		right: 4px;
		min-height: 36px;
		min-width: 54px;
		padding: 4px 10px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-primary);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}

	.toggle-visibility:hover {
		background-color: var(--color-surface-container);
	}

	.check-title {
		display: block;
		font-size: 14px;
		font-weight: 500;
		color: var(--color-on-surface);
	}

	.footer-link {
		margin: 0;
		text-align: center;
		color: var(--color-on-surface-variant);
	}
</style>
