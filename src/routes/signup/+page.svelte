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
	import Select from '$lib/components/Select.svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { evaluatePasswordStrength } from '$lib/auth/passwordStrength';
	import {
		blurError,
		defaultDistrictId,
		districtLabel,
		singleDistrict,
		validateEmail,
		validateNewPassword,
		validateRequiredPassword
	} from '$lib/onboarding/helpers';
	import { recordSignupStart, rememberSignupStudentvue, startFirstGrades } from '$lib/onboarding/session';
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
	let keepLoggedIn = $state(true);

	let needsSeparateStudentvue = $state(false);
	let studentvuePassword = $state('');
	let showStudentvuePassword = $state(false);
	let studentvuePasswordInput = $state<HTMLInputElement | null>(null);

	let recaptchaToken = $state('');
	let recaptchaRef = $state<{ reset: () => void } | null>(null);

	// Validate on blur: no error while the first characters are typed; once a field has been left
	// (or a submit was tried) its error follows the value and clears as soon as it's fine.
	let touchedEmail = $state(false);
	let touchedPassword = $state(false);
	let touchedSvPassword = $state(false);
	const emailError = $derived(blurError(touchedEmail, email, validateEmail));
	const passwordError = $derived(blurError(touchedPassword, password, validateNewPassword));
	const svPasswordError = $derived(
		blurError(touchedSvPassword, studentvuePassword, (v) =>
			validateRequiredPassword(v, 'Enter your StudentVUE password.')
		)
	);

	const strength = $derived(evaluatePasswordStrength(password));
	/** One district is shown as a read-only line, not a picker. */
	const onlyDistrict = $derived(singleDistrict(districts));

	let separateStudentvue = $derived(needsSeparateStudentvue || !trySameForStudentvue);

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
			if (!districtId) districtId = defaultDistrictId(res.districts);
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
		touchedEmail = true;
		touchedPassword = true;
		if (separateStudentvue) touchedSvPassword = true;
		const invalidField = validateEmail(email)
			? 'signup-email'
			: validateNewPassword(password)
				? 'signup-password'
				: separateStudentvue && !studentvuePassword
					? 'studentvue-password'
					: null;
		if (invalidField) {
			// The message sits under the field; nothing the student typed is cleared.
			document.getElementById(invalidField)?.focus();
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

		submitting = true;
		const startedAt = Date.now();
		try {
			const res = await signup({
				email: trimmedEmail,
				password,
				district_id: districtId,
				nonce,
				recaptcha_token: recaptchaToken,
				try_same_for_studentvue: !separateStudentvue,
				studentvue_username: separateStudentvue && studentvuePassword ? trimmedEmail : undefined,
				studentvue_password: separateStudentvue && studentvuePassword ? studentvuePassword : undefined,
				keep_logged_in: keepLoggedIn,
				device_label: detectDeviceLabel()
			});

			authStore.setUser({ ...res.user, remaining_backup_codes: res.backup_codes.length }, { persistent: keepLoggedIn });
			authStore.setPendingBackupCodes(res.backup_codes);
			// Grades start loading now, while the student saves their backup codes, and the clock
			// for "signup to first real grades" starts at the submit.
			recordSignupStart(startedAt);
			rememberSignupStudentvue(res.studentvue_connected);
			startFirstGrades(res.user.id, keepLoggedIn);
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
				submitting = false; // A disabled input can't take focus.
				await tick();
				studentvuePasswordInput?.focus();
			} else if (err instanceof ApiError) {
				formError = err.message;
				if (err.code === 'studentvue_required') {
					trySameForStudentvue = false;
					submitting = false; // A disabled input can't take focus.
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

<AuthShell>
	{#snippet headerRight()}
		<span class="header-ask">Already have an account?</span>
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
							label="Why your school email"
							text="For now Raven verifies you by logging in to StudentVUE with it. Once email verification arrives, StudentVUE will be optional."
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
							name="email"
							type="email"
							class="input"
							autocomplete="username"
							bind:value={email}
							onblur={() => (touchedEmail = true)}
							required
							disabled={submitting}
							placeholder="student@yourschool.org"
							aria-invalid={emailError ? 'true' : undefined}
							aria-describedby={emailError ? 'signup-email-error' : undefined}
						/>
					</div>
					{#if emailError}
						<p id="signup-email-error" class="field-error">{emailError}</p>
					{/if}
				</div>

				<div class="field">
					<label for="signup-password" class="field-label">Create a Raven password</label>
					<div class="input-icon-wrap">
						<span class="input-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
								<rect x="4" y="11" width="16" height="10" rx="2" />
								<path d="M8 11V7a4 4 0 0 1 8 0v4" />
							</svg>
						</span>
						<input
							id="signup-password"
							name="password"
							type={showPassword ? 'text' : 'password'}
							class="input password-input"
							autocomplete="new-password"
							bind:value={password}
							onblur={() => (touchedPassword = true)}
							required
							disabled={submitting}
							aria-invalid={passwordError ? 'true' : undefined}
							aria-describedby={passwordError ? 'signup-password-error password-hint' : 'password-hint'}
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
					<div class="strength-row">
						<div class="strength" aria-hidden="true">
							{#each [1, 2, 3, 4] as bar (bar)}
								<span class:filled={strength.score >= bar}></span>
							{/each}
						</div>
						{#if strength.label}
							<span class="strength-label">{strength.label}</span>
						{/if}
					</div>
					{#if passwordError}
						<p id="signup-password-error" class="field-error">{passwordError}</p>
					{/if}
					<p id="password-hint" class="field-hint">At least 8 characters.</p>
				</div>

				<div class="field">
					{#if onlyDistrict}
						<p class="district-line">{districtLabel(onlyDistrict)}</p>
					{:else}
						<label for="signup-district" class="field-label">School district</label>
						<Select
							id="signup-district"
							name="district"
							bind:value={districtId}
							options={districts.map((district) => ({ value: district.id, label: district.name }))}
							disabled={submitting}
						/>
					{/if}
				</div>

				<div class="field">
					<a
						href="/help/studentvue-password?from=signup"
						class="link sv-help-link"
						target="_blank"
						rel="noopener"
					>
						Sign in to StudentVUE with Google? Set a StudentVUE password first →<span class="sr-only"> (opens in a new tab)</span>
					</a>
					{#if !needsSeparateStudentvue}
						<span class="field-label" id="sv-same-label">Is your StudentVUE password the same as this one?</span>
						<div class="segmented" role="group" aria-labelledby="sv-same-label" aria-describedby={trySameForStudentvue ? 'sv-same-hint' : undefined}>
							<button
								type="button"
								class={['seg-btn', trySameForStudentvue && 'active']}
								aria-pressed={trySameForStudentvue}
								disabled={submitting}
								onclick={() => (trySameForStudentvue = true)}
							>
								Yes
							</button>
							<button
								type="button"
								class={['seg-btn', !trySameForStudentvue && 'active']}
								aria-pressed={!trySameForStudentvue}
								disabled={submitting}
								onclick={() => (trySameForStudentvue = false)}
							>
								No
							</button>
						</div>
						{#if trySameForStudentvue}
							<p id="sv-same-hint" class="field-hint">
								Raven tries this password once on StudentVUE. If it works, it's saved encrypted, separate from your Raven password, and only unlocked in memory while syncing.
							</p>
						{/if}
					{/if}

					{#if separateStudentvue}
						<div class="sv-pw-block">
							<div class="label-inline">
								<label for="studentvue-password" class="field-label">StudentVUE password</label>
								<InfoTip
									label="StudentVUE login privacy"
									text="Used with the school email above. Raven saves it encrypted, separate from your Raven password, and uses it only to sync your grades. Delete your account in Settings to remove it."
								/>
							</div>
							<div class="input-icon-wrap">
								<span class="input-icon" aria-hidden="true">
									<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
										<rect x="4" y="11" width="16" height="10" rx="2" />
										<path d="M8 11V7a4 4 0 0 1 8 0v4" />
									</svg>
								</span>
								<input
									bind:this={studentvuePasswordInput}
									id="studentvue-password"
									name="studentvue-password"
									type={showStudentvuePassword ? 'text' : 'password'}
									class="input password-input"
									autocomplete="off"
									data-1p-ignore
									data-lpignore="true"
									data-bwignore
									data-form-type="other"
									placeholder="Enter your StudentVUE password"
									bind:value={studentvuePassword}
									onblur={() => (touchedSvPassword = true)}
									required
									disabled={submitting}
									aria-invalid={svPasswordError ? 'true' : undefined}
									aria-describedby={svPasswordError ? 'studentvue-password-error' : undefined}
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
							{#if svPasswordError}
								<p id="studentvue-password-error" class="field-error">{svPasswordError}</p>
							{/if}
						</div>
					{/if}
				</div>

				<RecaptchaWidget
					bind:this={recaptchaRef}
					siteKey={recaptchaSiteKey}
					onToken={(token) => (recaptchaToken = token)}
				/>

				<label class="check-row keep-check">
					<input type="checkbox" bind:checked={keepLoggedIn} disabled={submitting} />
					<span class="keep-copy">
						<span>Keep me logged in</span>
						<span class="field-hint">Not on a shared computer.</span>
					</span>
				</label>

				<div class="submit-block">
					<button type="submit" class="btn btn-primary btn-block" disabled={submitting}>
						{submitting ? 'Creating account…' : 'Create account'}
					</button>
					<p class="field-hint privacy-note">
						By creating an account you agree to the <a href="/privacy" class="link">Privacy</a> page
					</p>
				</div>
			</form>
		</section>
	{/if}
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

	.district-line {
		margin: 0;
		font-size: 14px;
		color: var(--color-on-surface-variant);
	}

	.strength-row {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin-top: 4px;
	}

	.strength {
		flex: 1;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 4px;
	}

	.strength span {
		height: 4px;
		border-radius: var(--radius-full);
		background-color: var(--color-outline-variant);
	}

	.strength span.filled {
		background-color: var(--color-primary);
	}

	.strength-label {
		font-size: 12px;
		font-weight: 600;
		line-height: 16px;
		color: var(--color-primary);
	}

	.segmented {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 4px;
		padding: 4px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
	}

	.seg-btn {
		min-height: 36px;
		padding: 6px 12px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state);
	}

	.seg-btn:hover:not(:disabled):not(.active) {
		color: var(--color-on-surface);
	}

	.seg-btn.active {
		background-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	.seg-btn:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.sv-pw-block {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding-top: var(--space-xs);
	}

	.sv-help-link {
		font-size: 13px;
		line-height: 19px;
		width: fit-content;
		margin-top: 2px;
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

	.keep-check {
		padding: 2px 0;
	}

	.keep-copy {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.submit-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		padding-top: var(--space-xs);
	}

	.privacy-note {
		text-align: center;
	}

</style>
