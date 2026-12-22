<script lang="ts">
	import { page } from '$app/state';
	import {
		districtPasswordHelpUrl,
		helpBack,
		PLEASANTON_PASSWORD_HELP_URL
	} from '$lib/onboarding/helpers';
	import { screenshot } from '$lib/onboarding/screenshots';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import '$lib/styles/app.css';

	const from = $derived(page.url.searchParams.get('from'));
	const back = $derived(helpBack('studentvue', from));
	const beforeSignup = $derived(from !== 'settings');
	const continueLabel = $derived(from === 'onboarding' ? 'Continue to StudentVUE' : 'Continue to sign up');

	const moreOptions = screenshot('help/studentvue-more-options');

	let pasted = $state('');
	let pasteError = $state<string | null>(null);

	function openPasted(event: SubmitEvent) {
		event.preventDefault();
		const url = districtPasswordHelpUrl(pasted);
		if (!url) {
			pasteError = 'Paste a link from your district’s StudentVUE site.';
			return;
		}
		pasteError = null;
		window.open(url, '_blank', 'noopener,noreferrer');
	}
</script>

<svelte:head>
	<title>Create a StudentVUE password — Raven</title>
</svelte:head>

<AuthShell maxWidth="medium">
	<!-- Before signup the way back is "Continue to…" at the end, so the header doesn't repeat it. -->
	{#snippet headerRight()}
		{#if !beforeSignup}
			<a href={back.href} class="link back">{back.label}</a>
		{/if}
	{/snippet}

	<section class="card panel" aria-labelledby="svp-h">
		<header class="head">
			{#if beforeSignup}<p class="type-label eyebrow">Before you sign up</p>{/if}
			<h1 id="svp-h" class="type-headline">Create a StudentVUE password</h1>
			<p class="type-body muted">
				Raven can’t use Sign in with Google. Create a StudentVUE password for Raven to use. You can keep using Google to sign in to StudentVUE afterwards.
			</p>
		</header>

		<div>
			<a
				href={PLEASANTON_PASSWORD_HELP_URL}
				class="btn btn-primary"
				target="_blank"
				rel="noopener noreferrer"
			>
				Open Pleasanton’s password page<span class="sr-only"> (opens in a new tab)</span>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<path d="M14 4h6v6M20 4 10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
				</svg>
			</a>
		</div>

		<section class="block" aria-labelledby="svp-manual-h">
			<h2 id="svp-manual-h" class="type-title">Steps for Pleasanton</h2>
			<div class="manual">
				<ol class="steps">
					<li><span class="n tabular-nums" aria-hidden="true">1</span><span>Go to your StudentVUE login page (log out first if you need to).</span></li>
					<li><span class="n tabular-nums" aria-hidden="true">2</span><span>Open <strong>More Options</strong>.</span></li>
					<li><span class="n tabular-nums" aria-hidden="true">3</span><span>Click <strong>Forgot Password</strong>. It doesn’t matter if you never had one.</span></li>
				</ol>
				<picture>
					<source type="image/webp" srcset={moreOptions.webp} />
					<img
						src={moreOptions.src}
						alt="StudentVUE login page with More Options open, showing the Forgot Password link"
						width={moreOptions.width}
						height={moreOptions.height}
						loading="lazy"
					/>
				</picture>
			</div>
		</section>

		<p class="alert-info">
			You’ll get an email with a link to set your password. It can take a few minutes. No email? Wait a while and try again; some students needed a few tries over a couple of days.
		</p>

		<section class="block" aria-labelledby="svp-other-h">
			<h2 id="svp-other-h" class="type-title">Other district? Find it automatically</h2>
			<form class="stack tight" onsubmit={openPasted} novalidate>
				<div class="field">
					<label for="district-link" class="field-label">Paste any link from your district’s StudentVUE site</label>
					<div class="row">
						<input
							id="district-link"
							type="url"
							class="input"
							inputmode="url"
							autocomplete="off"
							placeholder="https://[district]-psv.edupoint.com/Home_PXP2.aspx"
							bind:value={pasted}
							aria-invalid={pasteError ? 'true' : undefined}
							aria-describedby={pasteError ? 'district-link-error' : undefined}
						/>
						<button type="submit" class="btn btn-secondary">Open</button>
					</div>
					{#if pasteError}
						<p id="district-link-error" class="field-error" role="alert">{pasteError}</p>
					{/if}
				</div>
			</form>
		</section>

		{#if beforeSignup}
			<footer class="foot">
				<a href={back.href} class="btn btn-secondary">{continueLabel}</a>
			</footer>
		{/if}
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
	.block h2 {
		margin: 0;
	}

	.eyebrow {
		color: var(--color-on-surface-variant);
	}

	.block {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.tight {
		gap: var(--space-sm);
	}

	.row {
		display: flex;
		gap: var(--space-sm);
	}

	.row .input {
		flex: 1;
		min-width: 0;
	}

	.field-error {
		margin: 0;
		font-size: 12px;
		color: var(--color-error);
	}

	.manual {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-md);
		align-items: start;
	}

	@media (min-width: 640px) {
		.manual {
			grid-template-columns: minmax(0, 1fr) minmax(0, 220px);
		}
	}

	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		font-size: 14px;
		line-height: 21px;
	}

	.steps li {
		display: flex;
		gap: var(--space-sm);
		align-items: flex-start;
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
		display: block;
		width: 100%;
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
		justify-content: flex-end;
		gap: var(--space-sm);
	}
</style>
