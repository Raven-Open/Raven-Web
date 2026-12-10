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
	import InfoTip from '$lib/components/InfoTip.svelte';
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

	let separateStudentvue = $derived(needsSeparateStudentvue || !trySameForStudentvue);

	let strengthLevel = $derived.by(() => {
		const len = [...password].length;
		if (len === 0) return 0;
		let score = len >= 8 ? 1 : 0;
		if (len >= 12) score += 1;
		if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
		if (/[0-9]|[^A-Za-z0-9]/.test(password)) score += 1;
		return Math.min(4, Math.max(len > 0 ? 1 : 0, score));
	});

	let submitting = $state(false);
	let formError = $state<string | null>(null);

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

	async function refreshNonce() {
		try {
			const res = await getSignupChallenge();
			nonce = res.nonce;
			recaptchaSiteKey = res.recaptcha_site_key;
		} catch {
			// Keep old nonce; next submit reports invalid_nonce and retries.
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

<AuthShell footerLabel="Sign up">
	{#snippet headerRight()}
		<span class="header-prompt type-body-sm">Already have an account?</span>
		<a href="/login" class="link header-link">Log in</a>
	{/snippet}

	{#if loadingChallenge}
		<section class="card auth-card">
			<p class="type-body muted" role="status" aria-live="polite">Loading signup options…</p>
		</section>
	{:else if challengeError}
		<section class="card auth-card">
			<div class="alert-error" role="alert">{challengeError}</div>
			<button type="button" class="btn btn-primary" onclick={loadChallenge}>Try again</button>
		</section>
	{:else}
		<section class="card auth-card">
			<h1 class="type-headline">Create your account</h1>

			<form class="stack" onsubmit={handleSubmit} novalidate>
				{#if formError}
					<div class="alert-error" role="alert" aria-live="polite">{formError}</div>
				{/if}

				<div class="field">
					<div class="label-inline">
						<label for="signup-email" class="field-label">School email</label>
						<InfoTip
							label="Why school email is needed right now"
							text="StudentVUE verifies your account using your school email for now. Standalone email verification is coming soon, after which StudentVUE will be optional."
						/>
					</div>
					<div class="input-icon-wrap">
						<span class="input-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
								<rect x="3" y="5" width="18" height="14" rx="2" />
								<path d="m3 7 9 6 9-6" />
							</svg>
						</span>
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
					<p class="field-hint">Verified via StudentVUE for now — email verification coming soon.</p>
				</div>

				<div class="field">
					<label for="signup-password" class="field-label">Password</label>
					<div class="input-icon-wrap">
						<span class="input-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
								<rect x="4" y="11" width="16" height="10" rx="2" />
								<path d="M8 11V7a4 4 0 0 1 8 0v4" />
							</svg>
						</span>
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
					<div class="strength-bars" aria-hidden="true">
						{#each [1, 2, 3, 4] as step (step)}
							<span class:filled={strengthLevel >= step}></span>
						{/each}
					</div>
					<p class="field-hint">At least 8 characters. Kept separate from school logins.</p>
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
					<p class="field-hint">More districts coming soon.</p>
				</div>

				{#if !needsSeparateStudentvue}
					<div class="checks-group">
						<label class="check-row compact-check">
							<input
								type="checkbox"
								bind:checked={trySameForStudentvue}
								disabled={submitting}
							/>
							<span>
								<span class="check-title">Try my Raven password on StudentVUE</span>
								<span class="field-hint">Checked once; only saved if it works.</span>
							</span>
						</label>

						<label class="check-row compact-check">
							<input type="checkbox" bind:checked={trySameForMinga} disabled={submitting} />
							<span>
								<span class="check-title check-title-row">
									Try on Minga
									<span class="coming-pill">Coming soon</span>
								</span>
							</span>
						</label>
					</div>
				{/if}

				{#if separateStudentvue}
					<div class="studentvue-panel">
						<div class="label-inline">
							<h2 class="type-subtitle">StudentVUE login</h2>
							<InfoTip
								label="StudentVUE login privacy"
								text="Encrypted in your vault and kept separate from your Raven password. Separate usernames coming soon."
							/>
						</div>

						<div class="field">
							<label for="sv-username" class="field-label">StudentVUE email</label>
							<input
								id="sv-username"
								type="email"
								class="input"
								autocomplete="username"
								value={email.trim()}
								readonly
							/>
						</div>

						<div class="field">
							<label for="sv-password" class="field-label">StudentVUE password</label>
							<div class="input-icon-wrap">
								<span class="input-icon" aria-hidden="true">
									<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
										<rect x="4" y="11" width="16" height="10" rx="2" />
										<path d="M8 11V7a4 4 0 0 1 8 0v4" />
									</svg>
								</span>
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
									class="icon-end-btn"
									aria-pressed={showStudentvuePassword}
									aria-label={showStudentvuePassword ? 'Hide StudentVUE password' : 'Show StudentVUE password'}
									onclick={() => (showStudentvuePassword = !showStudentvuePassword)}
								>
									{#if showStudentvuePassword}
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
					</div>
				{/if}

				<RecaptchaWidget
					bind:this={recaptchaRef}
					siteKey={recaptchaSiteKey}
					onToken={(token) => (recaptchaToken = token)}
				/>

				<label class="check-row compact-check">
					<input type="checkbox" bind:checked={keepLoggedIn} disabled={submitting} />
					<span class="type-body">Keep me logged in on this device</span>
				</label>

				<button type="submit" class="btn btn-primary btn-block" disabled={submitting}>
					{submitting ? 'Creating account…' : 'Create account'}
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
				<span>Sign up with a passkey</span>
				<span class="coming-pill">Coming soon</span>
			</button>
		</section>
	{/if}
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

	.muted {
		color: var(--color-on-surface-variant);
	}

	.label-inline {
		display: flex;
		align-items: center;
		gap: 4px;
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

	.strength-bars {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 4px;
		padding-top: 2px;
	}

	.strength-bars span {
		height: 4px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-variant);
		transition: background-color var(--duration-state) var(--ease-state);
	}

	.strength-bars span.filled {
		background-color: var(--color-primary);
	}

	.checks-group {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-top: var(--space-xs);
		border-top: 1px solid var(--color-outline-variant);
	}

	.compact-check {
		min-height: 36px;
		padding: 4px 0;
	}

	.check-title {
		display: block;
		font-size: 14px;
		font-weight: 500;
		color: var(--color-on-surface);
	}

	.check-title-row {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.studentvue-panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md);
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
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
</style>
