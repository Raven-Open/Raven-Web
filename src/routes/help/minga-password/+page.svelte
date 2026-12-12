<script lang="ts">
	import { page } from '$app/state';
	import { helpBack, MINGA_EMAIL_URL } from '$lib/onboarding/helpers';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import '$lib/styles/app.css';

	const from = $derived(page.url.searchParams.get('from'));
	const back = $derived(helpBack('minga', from));
	const connecting = $derived(from !== 'settings' && from !== 'flextime');

	const steps = [
		{
			text: 'Open Minga and tap <b>Sign in with email and password</b>, then <b>Forgot password?</b>',
			image: '/help/1-signin-email.png',
			alt: 'Minga sign-in screen showing Sign in with email and password and Forgot password?'
		},
		{
			text: 'Enter your school email and tap <b>Reset Password</b>.',
			image: '/help/2-forgot-password.png',
			alt: 'Minga Forgot Password form with the Reset Password button'
		},
		{
			text: 'Open the email from Minga, follow its link and set a password on <b>Create account password</b>, then click <b>Next</b>.',
			image: '/help/3-create-password.png',
			alt: 'Minga Create account password screen'
		}
	];
</script>

<svelte:head>
	<title>Create a Minga password — Raven</title>
</svelte:head>

<AuthShell maxWidth="medium">
	{#snippet headerRight()}
		<a href={back.href} class="link back">{back.label}</a>
	{/snippet}

	<section class="card panel" aria-labelledby="mp-h">
		<header class="head">
			{#if connecting}<p class="type-label eyebrow">Connect Minga</p>{/if}
			<h1 id="mp-h" class="type-headline">Create a Minga password</h1>
			<p class="type-body muted">
				Raven can’t use Sign in with Google. Create a Minga password for Raven to use. Signing in to Minga with Google keeps working.
			</p>
		</header>

		<div class="open">
			<a href={MINGA_EMAIL_URL} class="btn btn-primary" target="_blank" rel="noopener noreferrer">
				Open Minga<span class="sr-only"> (opens in a new tab)</span>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<path d="M14 4h6v6M20 4 10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
				</svg>
			</a>
			<p class="field-hint">If Minga opens its home page instead, log out of Minga and open this again.</p>
		</div>

		<ol class="steps">
			{#each steps as step, i (step.image)}
				<li>
					<p class="line"><span class="n tabular-nums" aria-hidden="true">{i + 1}</span><span>{@html step.text}</span></p>
					<img src={step.image} alt={step.alt} loading="lazy" />
				</li>
			{/each}
			<li>
				<p class="line"><span class="n tabular-nums" aria-hidden="true">4</span><span>Come back here and connect.</span></p>
			</li>
		</ol>

		<p class="alert-info">The email can take a few minutes. Check spam if it doesn’t arrive.</p>

		<footer class="foot">
			<a href={back.href} class="btn btn-secondary">{back.label}</a>
			{#if connecting}
				<a href={back.href} class="btn btn-primary">I’ve set my password</a>
			{/if}
		</footer>
	</section>
</AuthShell>

<style>
	.back {
		font-size: 14px;
		font-weight: 600;
	}

	.panel {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		padding: var(--space-lg);
	}

	.head {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.head h1,
	.head p,
	.open p {
		margin: 0;
	}

	.eyebrow {
		color: var(--color-on-surface-variant);
	}

	.open {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-xs);
	}

	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
	}

	.steps li {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.line {
		display: flex;
		gap: var(--space-sm);
		align-items: flex-start;
		margin: 0;
		font-size: 14px;
		line-height: 21px;
	}

	.n {
		flex-shrink: 0;
		display: inline-grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		font-size: 12px;
		font-weight: 600;
	}

	img {
		width: 100%;
		max-width: 360px;
		height: auto;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
	}

	.alert-info {
		margin: 0;
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-sm);
	}
</style>
