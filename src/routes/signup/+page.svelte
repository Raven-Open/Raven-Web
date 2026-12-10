<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import {
		detectDeviceLabel,
		getSignupChallenge,
		signup,
		type District
	} from '$lib/api/auth';
	import { ApiError } from '$lib/api/client';
	import { authStore } from '$lib/stores/auth.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import RecaptchaWidget from '$lib/components/RecaptchaWidget.svelte';

	let loadingChallenge = $state(true);
	let challengeError = $state<string | null>(null);
	let districts = $state<District[]>([]);
	let nonce = $state('');
	let recaptchaSiteKey = $state<string | null>(null);

	let email = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let districtId = $state('');

	let trySameForStudentvue = $state(true);
	let trySameForMinga = $state(false);
	let keepLoggedIn = $state(true);

	let needsSeparateStudentvue = $state(false);
	let studentvuePassword = $state('');
	let showStudentvuePassword = $state(false);
	let studentvuePasswordInput = $state<HTMLInputElement | null>(null);

	let recaptchaToken = $state('');
	let recaptchaRef = $state<{ reset: () => void } | null>(null);

	/** The separate StudentVUE panel shows when asked for, or when "try same" is off. */
	let separateStudentvue = $derived(needsSeparateStudentvue || !trySameForStudentvue);

	let submitting = $state(false);
	let formError = $state<string | null>(null);

	// Rejections that happen before the server spends the nonce or the CAPTCHA
	// token, so the form can be corrected and resubmitted as is. Any other
	// failure has used both: the nonce must be replaced and the widget reset.
	const BEFORE_CHALLENGE_SPENT = new Set([
		'invalid_email',
		'invalid_password',
		'invalid_input',
		'unknown_district',
		'district_unsupported',
		'studentvue_required',
		'studentvue_email_required',
		'rate_limited'
	]);

	async function loadChallenge() {
		loadingChallenge = true;
		challengeError = null;
		try {
			const res = await getSignupChallenge();
			nonce = res.nonce;
			recaptchaSiteKey = res.recaptcha_site_key;
			districts = res.districts;
			if (!districtId && res.districts.length > 0) {
				const pleasanton = res.districts.find((d) =>
					d.name.toLowerCase().includes('pleasanton')
				);
				districtId = (pleasanton ?? res.districts[0]).id;
			}
		} catch (err) {
			challengeError =
				err instanceof Error ? err.message : 'Unable to load signup form. Try again.';
		} finally {
			loadingChallenge = false;
		}
	}

	/** Fetches a fresh nonce (and site key) without touching the form. */
	async function refreshNonce() {
		try {
			const res = await getSignupChallenge();
			nonce = res.nonce;
			recaptchaSiteKey = res.recaptcha_site_key;
		} catch {
			// Keep the old nonce; the next submit reports invalid_nonce and retries this.
		}
	}

	onMount(() => {
		loadChallenge();
	});

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		formError = null;

		const trimmedEmail = email.trim();
		if (!trimmedEmail) {
			formError = 'Enter your email address.';
			return;
		}
		if ([...password].length < 8) {
			formError = 'Use a password with at least 8 characters.';
			return;
		}
		if (!districtId) {
			formError = 'Select your school district.';
			return;
		}
		if (recaptchaSiteKey && !recaptchaToken) {
			formError = 'Complete the verification check before continuing.';
			return;
		}
		if (separateStudentvue && !studentvuePassword) {
			formError = 'Enter your StudentVUE password to connect your account.';
			return;
		}

		submitting = true;
		try {
			const res = await signup({
				email: trimmedEmail,
				password,
				district_id: districtId,
				nonce,
				recaptcha_token: recaptchaToken,
				try_same_for_studentvue: !separateStudentvue,
				// In v1 the StudentVUE login is the signup email.
				studentvue_username: separateStudentvue ? trimmedEmail : undefined,
				studentvue_password: separateStudentvue ? studentvuePassword : undefined,
				try_same_for_minga: trySameForMinga,
				keep_logged_in: keepLoggedIn,
				device_label: detectDeviceLabel()
			});

			authStore.setUser({ ...res.user, remaining_backup_codes: res.backup_codes.length });
			authStore.setPendingBackupCodes(res.backup_codes);
			await goto('/backup-codes');
		} catch (err) {
			if (err instanceof ApiError && err.status === 422 && err.code === 'studentvue_credentials_needed') {
				if (err.nextNonce) {
					nonce = err.nextNonce;
				}
				needsSeparateStudentvue = true;
				formError =
					err.message ||
					'Your Raven password did not work on StudentVUE. Enter your StudentVUE login below.';
				recaptchaRef?.reset();
				await tick();
				studentvuePasswordInput?.focus();
			} else if (err instanceof ApiError) {
				formError = err.message;
				if (err.code === 'studentvue_required') {
					trySameForStudentvue = false;
					await tick();
					studentvuePasswordInput?.focus();
				}
				if (!BEFORE_CHALLENGE_SPENT.has(err.code)) {
					recaptchaRef?.reset();
					if (err.nextNonce) {
						nonce = err.nextNonce;
					} else {
						await refreshNonce();
					}
				}
			} else {
				formError = 'Unable to create your account. Try again.';
				recaptchaRef?.reset();
				await refreshNonce();
			}
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>Create account — Raven</title>
</svelte:head>

<AuthShell
	title="Create your Raven account"
	subtitle="Connect your school account to verify your email and sync classes."
	showThemeSwitcher={true}
>
	{#if loadingChallenge}
		<div class="card">
			<p class="type-body" role="status" aria-live="polite">Loading signup options...</p>
		</div>
	{:else if challengeError}
		<div class="card stack">
			<div class="alert-error" role="alert">{challengeError}</div>
			<button type="button" class="btn btn-primary" onclick={loadChallenge}>Try again</button>
		</div>
	{:else}
		<form class="card stack" onsubmit={handleSubmit} novalidate>
			{#if formError}
				<div class="alert-error" role="alert" aria-live="polite">{formError}</div>
			{/if}

			<div class="v1-note" role="note">
				<span class="v1-tag">v1 only</span>
				<span>
					StudentVUE is currently required to verify your account (using your school email), because
					Raven doesn’t send verification emails yet. StudentVUE will become optional once email
					verification is added.
				</span>
			</div>

			<div class="field">
				<label for="signup-email" class="field-label">School email (your StudentVUE login)</label>
				<input
					id="signup-email"
					type="email"
					class="input"
					autocomplete="email"
					bind:value={email}
					required
					disabled={submitting}
					placeholder="student@yourschool.org"
				/>
			</div>

			<div class="field">
				<label for="signup-password" class="field-label">Password</label>
				<div class="password-wrap">
					<input
						id="signup-password"
						type={showPassword ? 'text' : 'password'}
						class="input password-input"
						autocomplete="new-password"
						minlength={8}
						bind:value={password}
						required
						disabled={submitting}
						placeholder="At least 8 characters"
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
				<p class="field-hint">Use at least 8 characters. Saved separately from school logins.</p>
			</div>

			<div class="field">
				<label for="signup-district" class="field-label">School district</label>
				<select
					id="signup-district"
					class="select"
					bind:value={districtId}
					required
					disabled={submitting}
				>
					{#each districts as district (district.id)}
						<option value={district.id}>{district.name}</option>
					{/each}
				</select>
				<p class="field-hint hint-inline">
					<span class="v1-tag">v1 only</span>
					<span>Pleasanton Unified is the only supported district right now. More districts will be added later.</span>
				</p>
			</div>

			{#if !needsSeparateStudentvue}
				<div class="checks-group">
					<label class="check-row">
						<input
							type="checkbox"
							bind:checked={trySameForStudentvue}
							disabled={submitting}
						/>
						<span>
							<span class="check-title">Try my Raven email &amp; password on StudentVUE</span>
							<span class="field-hint">Checks once; only saved if it works.</span>
						</span>
					</label>

					<label class="check-row">
						<input type="checkbox" bind:checked={trySameForMinga} disabled={submitting} />
						<span>
							<span class="check-title check-title-row">
								Try my Raven email &amp; password on Minga
								<span class="v1-tag">Coming later</span>
							</span>
							<span class="field-hint">Not active in v1 — Minga FlexTime auto-signup is planned for a later update.</span>
						</span>
					</label>
				</div>
			{/if}

			{#if separateStudentvue}
				<div class="studentvue-panel">
					<h2 class="type-subtitle">StudentVUE login</h2>
					<p class="field-hint">
						Your StudentVUE credentials are encrypted and kept separate from your Raven password.
					</p>

					<div class="field">
						<label for="sv-username" class="field-label">StudentVUE username</label>
						<input
							id="sv-username"
							type="email"
							class="input"
							autocomplete="username"
							value={email.trim()}
							readonly
							aria-describedby="sv-username-hint"
						/>
						<p id="sv-username-hint" class="field-hint hint-inline">
							<span class="v1-tag">v1 only</span>
							<span>
								Pleasanton StudentVUE uses your school email, so this must match the email above for
								now. Separate usernames will work once email verification is added.
							</span>
						</p>
					</div>

					<div class="field">
						<label for="sv-password" class="field-label">StudentVUE password</label>
						<div class="password-wrap">
							<input
								bind:this={studentvuePasswordInput}
								id="sv-password"
								type={showStudentvuePassword ? 'text' : 'password'}
								class="input password-input"
								autocomplete="off"
								bind:value={studentvuePassword}
								required
								disabled={submitting}
							/>
							<button
								type="button"
								class="toggle-visibility"
								aria-pressed={showStudentvuePassword}
								aria-label={showStudentvuePassword ? 'Hide StudentVUE password' : 'Show StudentVUE password'}
								onclick={() => (showStudentvuePassword = !showStudentvuePassword)}
							>
								{showStudentvuePassword ? 'Hide' : 'Show'}
							</button>
						</div>
					</div>
				</div>
			{/if}

			<RecaptchaWidget
				bind:this={recaptchaRef}
				siteKey={recaptchaSiteKey}
				onToken={(token) => (recaptchaToken = token)}
			/>

			<label class="check-row">
				<input type="checkbox" bind:checked={keepLoggedIn} disabled={submitting} />
				<span>
					<span class="check-title">Keep me logged in on this device</span>
					<span class="field-hint">Keeps your session active for background sync (push notifications are planned later).</span>
				</span>
			</label>

			<button type="submit" class="btn btn-primary btn-block" disabled={submitting}>
				{submitting ? 'Creating account...' : 'Create account'}
			</button>

			<p class="type-body-sm footer-link">
				Already have an account? <a href="/login" class="link">Log in</a>
			</p>
		</form>
	{/if}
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

	.checks-group {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		padding-top: var(--space-xs);
		border-top: 1px solid var(--color-outline-variant);
	}

	.check-title {
		display: block;
		font-size: 14px;
		font-weight: 500;
		color: var(--color-on-surface);
	}

	.check-title-row {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	.hint-inline {
		display: flex;
		align-items: flex-start;
		gap: 6px;
	}

	.studentvue-panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding: var(--space-md);
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
	}

	.footer-link {
		margin: 0;
		text-align: center;
		color: var(--color-on-surface-variant);
	}
</style>
