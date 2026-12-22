<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resendVerificationEmail, verifyEmail } from '$lib/api/auth';
	import { ApiError } from '$lib/api/client';
	import { authStore } from '$lib/stores/auth.svelte';
	import { extractOtpDigits, formatCountdown, maskEmail } from '$lib/auth/verifyEmail';
	import AuthShell from '$lib/components/AuthShell.svelte';

	const CODE_LENGTH = 6;
	const RESEND_SECONDS = 30;

	let digits = $state<string[]>(Array.from({ length: CODE_LENGTH }, () => ''));
	let inputs = $state<(HTMLInputElement | null)[]>(Array.from({ length: CODE_LENGTH }, () => null));
	let submitting = $state(false);
	let resending = $state(false);
	let formError = $state<string | null>(null);
	let statusMessage = $state<string | null>(null);
	let secondsLeft = $state(RESEND_SECONDS);
	let timer: ReturnType<typeof setInterval> | null = null;

	const rawEmail = $derived(page.url.searchParams.get('email') ?? authStore.user?.email ?? '');
	const maskedEmail = $derived(rawEmail ? maskEmail(rawEmail) : 'your email');
	const fullCode = $derived(digits.join(''));

	function startCountdown() {
		if (timer) clearInterval(timer);
		secondsLeft = RESEND_SECONDS;
		timer = setInterval(() => {
			if (secondsLeft <= 1) {
				secondsLeft = 0;
				if (timer) {
					clearInterval(timer);
					timer = null;
				}
			} else {
				secondsLeft -= 1;
			}
		}, 1000);
	}

	onMount(() => {
		startCountdown();
	});

	onDestroy(() => {
		if (timer) clearInterval(timer);
	});

	function handleInput(index: number, event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		const parsed = extractOtpDigits(target.value, CODE_LENGTH - index);

		if (parsed.length === 0) {
			digits[index] = '';
			target.value = '';
			return;
		}

		if (parsed.length > 1) {
			for (let offset = 0; offset < parsed.length && index + offset < CODE_LENGTH; offset++) {
				digits[index + offset] = parsed[offset];
			}
			target.value = digits[index];
			const nextIndex = Math.min(CODE_LENGTH - 1, index + parsed.length);
			inputs[nextIndex]?.focus();
			return;
		}

		digits[index] = parsed[0];
		target.value = parsed[0];
		if (index < CODE_LENGTH - 1) {
			inputs[index + 1]?.focus();
		}
	}

	function handleKeydown(index: number, event: KeyboardEvent) {
		if (event.key === 'Backspace' && !digits[index] && index > 0) {
			digits[index - 1] = '';
			inputs[index - 1]?.focus();
		} else if (event.key === 'ArrowLeft' && index > 0) {
			event.preventDefault();
			inputs[index - 1]?.focus();
		} else if (event.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
			event.preventDefault();
			inputs[index + 1]?.focus();
		}
	}

	function handlePaste(index: number, event: ClipboardEvent) {
		const text = event.clipboardData?.getData('text') ?? '';
		const parsed = extractOtpDigits(text, CODE_LENGTH);
		if (parsed.length === 0) return;

		event.preventDefault();
		const start = parsed.length === CODE_LENGTH ? 0 : index;
		for (let offset = 0; offset < parsed.length && start + offset < CODE_LENGTH; offset++) {
			digits[start + offset] = parsed[offset];
		}
		const focusIndex = Math.min(CODE_LENGTH - 1, start + parsed.length - 1);
		inputs[focusIndex]?.focus();
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		formError = null;
		statusMessage = null;

		if (fullCode.length !== CODE_LENGTH) {
			formError = 'Enter the 6-digit verification code.';
			return;
		}

		submitting = true;
		try {
			await verifyEmail({
				...(rawEmail ? { email: rawEmail } : {}),
				code: fullCode
			});
			if (authStore.pendingBackupCodes && authStore.pendingBackupCodes.length > 0) {
				await goto('/backup-codes', { replaceState: true });
			} else {
				await goto('/classes', { replaceState: true });
			}
		} catch (err) {
			formError =
				err instanceof ApiError ? err.message : 'Could not verify your email. Try again.';
		} finally {
			submitting = false;
		}
	}

	async function handleResend() {
		if (secondsLeft > 0 || resending) return;
		formError = null;
		statusMessage = null;
		resending = true;
		try {
			await resendVerificationEmail(rawEmail || undefined);
			statusMessage = 'Sent a new verification email.';
			startCountdown();
		} catch (err) {
			formError =
				err instanceof ApiError ? err.message : 'Could not resend verification email.';
		} finally {
			resending = false;
		}
	}
</script>

<svelte:head>
	<title>Verify email — Raven</title>
</svelte:head>

<AuthShell>
	{#snippet headerRight()}
		<a href="/signup" class="link header-link">Use a different email</a>
	{/snippet}

	<section class="card verify-card">
		<div class="mail-badge" aria-hidden="true">
			<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
				<rect x="3" y="5" width="18" height="14" rx="2" />
				<path d="m3 7 9 6 9-6" />
			</svg>
		</div>

		<header class="card-head">
			<h1 class="type-headline">Check your email</h1>
			<p class="type-body muted">
				We sent a verification link to <strong class="email-target">{maskedEmail}</strong>. Open it, or enter the 6-digit code below.
			</p>
		</header>

		<form class="stack" onsubmit={handleSubmit} novalidate>
			{#if formError}
				<div class="alert-error" role="alert">{formError}</div>
			{/if}

			{#if statusMessage}
				<p class="field-hint status-note" role="status" aria-live="polite">{statusMessage}</p>
			{/if}

			<div class="otp-group" role="group" aria-label="6-digit verification code">
				{#each [0, 1, 2] as idx (idx)}
					<input
						bind:this={inputs[idx]}
						type="text"
						inputmode="numeric"
						autocomplete={idx === 0 ? 'one-time-code' : 'off'}
						aria-label={`Digit ${idx + 1}`}
						class="input otp-input type-mono"
						value={digits[idx]}
						oninput={(e) => handleInput(idx, e)}
						onkeydown={(e) => handleKeydown(idx, e)}
						onpaste={(e) => handlePaste(idx, e)}
						disabled={submitting}
					/>
				{/each}
				<span class="otp-sep type-mono" aria-hidden="true">-</span>
				{#each [3, 4, 5] as idx (idx)}
					<input
						bind:this={inputs[idx]}
						type="text"
						inputmode="numeric"
						autocomplete="off"
						aria-label={`Digit ${idx + 1}`}
						class="input otp-input type-mono"
						value={digits[idx]}
						oninput={(e) => handleInput(idx, e)}
						onkeydown={(e) => handleKeydown(idx, e)}
						onpaste={(e) => handlePaste(idx, e)}
						disabled={submitting}
					/>
				{/each}
			</div>

			<button type="submit" class="btn btn-primary btn-block" disabled={submitting}>
				{submitting ? 'Verifying…' : 'Verify email'}
			</button>
		</form>

		{#if secondsLeft > 0}
			<p class="field-hint tabular-nums">
				Resend available in {formatCountdown(secondsLeft)}
			</p>
		{:else}
			<button
				type="button"
				class="link-btn"
				onclick={handleResend}
				disabled={resending}
			>
				{resending ? 'Sending…' : 'Resend verification email'}
			</button>
		{/if}
	</section>
</AuthShell>

<style>
	.header-link {
		font-size: 14px;
		font-weight: 600;
	}

	.verify-card {
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: var(--space-lg);
		padding: var(--space-md);
	}

	@media (min-width: 480px) {
		.verify-card {
			padding: var(--space-lg);
		}
	}

	.mail-badge {
		width: 48px;
		min-height: 48px;
		border-radius: var(--radius-full);
		background-color: color-mix(in srgb, var(--color-primary) 12%, transparent);
		color: var(--color-primary);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.card-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.card-head p {
		margin: 0;
	}

	.muted {
		color: var(--color-on-surface-variant);
	}

	.email-target {
		color: var(--color-on-surface);
		font-weight: 600;
	}

	.stack {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.otp-group {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
	}

	@media (min-width: 480px) {
		.otp-group {
			gap: var(--space-sm);
		}
	}

	/* Cells are 44 px wide when there is room and shrink to fit a 320 px phone (height stays 44 px). */
	.otp-input {
		flex: 0 1 44px;
		width: 44px;
		min-width: 0;
		min-height: 44px;
		padding: 0;
		text-align: center;
	}

	@media (min-width: 480px) {
		.otp-input {
			min-height: 48px;
		}
	}

	.otp-sep {
		flex: none;
		color: var(--color-on-surface-variant);
	}

	.status-note {
		color: var(--color-primary);
		font-weight: 500;
	}

	.link-btn {
		border: none;
		background: transparent;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		padding: 0 8px;
		color: var(--color-primary);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}

	.link-btn:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}
</style>
