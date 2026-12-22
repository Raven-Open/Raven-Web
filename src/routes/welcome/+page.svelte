<script lang="ts">
	import RavenMark from '$lib/components/RavenMark.svelte';
	import ThemeSwitcher from '$lib/components/ThemeSwitcher.svelte';
	import SampleWhatIf from '$lib/components/welcome/SampleWhatIf.svelte';

	const CONTACT_EMAIL = 'developer@raven.chronosirius.xyz';
</script>

<svelte:head>
	<title>Raven — Grades, assignments, and FlexTime in one place</title>
	<meta
		name="description"
		content="A privacy-first student companion that brings StudentVUE grades, Google Classroom work, and Minga FlexTime into one place."
	/>
</svelte:head>

<div class="welcome-shell">
	<header class="top-header">
		<div class="container header-inner">
			<a href="/welcome" class="brand" aria-label="Raven home">
				<RavenMark size={30} />
				<span class="brand-name">Raven</span>
			</a>
			<nav class="header-actions" aria-label="Account">
				<ThemeSwitcher />
				<a href="/login" class="btn btn-secondary btn-header">Log in</a>
				<a href="/signup" class="btn btn-primary btn-header">Create account</a>
			</nav>
		</div>
	</header>

	<main id="main-content" class="welcome-main" tabindex="-1">
		<!-- Hero with live interactive What-If preview -->
		<section class="band hero-band">
			<div class="container hero-grid">
				<div class="hero-copy">
					<h1 class="type-display hero-title">
						Grades, assignments, and FlexTime in one place.
					</h1>
					<p class="type-body hero-sub">
						Connect StudentVUE, Google Classroom, and Minga in a single fast app built for Pleasanton high school students.
					</p>
					<div class="hero-cta">
						<a href="/signup" class="btn btn-primary">Create account</a>
						<a href="/login" class="btn btn-secondary">Log in</a>
					</div>
				</div>

				<div class="hero-preview">
					<SampleWhatIf />
				</div>
			</div>
		</section>

		<!-- Three plain bullets -->
		<section class="band" aria-labelledby="what-raven-does">
			<div class="container section-stack">
				<h2 id="what-raven-does" class="type-headline section-title">What Raven does</h2>
				<ul class="bullet-list">
					<li class="bullet-item">
						<span class="bullet-mark" aria-hidden="true"></span>
						<p class="type-body bullet-text">
							Official StudentVUE grades with live what-if and target-score math, plus optional grade blur in class.
						</p>
					</li>
					<li class="bullet-item">
						<span class="bullet-mark" aria-hidden="true"></span>
						<p class="type-body bullet-text">
							Today and Due lists that merge StudentVUE and Google Classroom in one view.
						</p>
					</li>
					<li class="bullet-item">
						<span class="bullet-mark" aria-hidden="true"></span>
						<div class="bullet-copy">
							<p class="type-body bullet-text">
								FlexTime auto-signup for Minga. Notifications never show scores.
							</p>
							<div class="notif-sample" aria-label="Example notification">
								<span class="notif-dot" aria-hidden="true"></span>
								<span class="notif-title">Raven</span>
								<span class="notif-body">New grade posted in AP Chemistry</span>
							</div>
						</div>
					</li>
				</ul>
			</div>
		</section>

		<!-- What you need + Privacy -->
		<section class="band band-last" aria-labelledby="what-you-need">
			<div class="container two-col">
				<div class="info-block">
					<h2 id="what-you-need" class="type-headline section-title">What you need</h2>
					<div class="info-prose">
						<p class="type-body">
							Signup takes a Pleasanton StudentVUE password. If you normally sign in with Google, set a StudentVUE password first using the
							<a href="/help/studentvue-password" class="link">StudentVUE password guide</a>.
						</p>
						<p class="type-body">
							Google Classroom and Minga are optional. Connect them later whenever you want.
						</p>
					</div>
				</div>

				<div id="privacy" class="info-block">
					<h2 class="type-headline section-title">Privacy in plain words</h2>
					<div class="info-prose">
						<ul class="privacy-lines">
							<li class="type-body">
								Grades, attendance and your StudentVUE and Minga passwords are encrypted. Raven's server unlocks the passwords only in memory while syncing.
							</li>
							<li class="type-body">
								Raven reads your class list, Classroom structure and assignment edits so reminders work. Edits you make to an assignment are shared by default so they can help classmates once suggestions are live. Turn sharing off per assignment.
							</li>
							<li class="type-body">
								Classroom work stays on Google. Your browser keeps a copy so pages open fast, and keeps your grades too only if you choose Keep me logged in.
							</li>
							<li class="type-body">
								No ads or third-party analytics. The only third-party script is Google reCAPTCHA on the sign-up page. Delete your account any time in Settings.
							</li>
						</ul>
						<a href="/privacy" class="inline-action-link">Read full privacy details</a>
					</div>
				</div>
			</div>
		</section>
	</main>

	<footer class="welcome-footer">
		<div class="container footer-inner">
			<p class="type-body-sm footer-credit">
				Built by a Pleasanton high school student. Not affiliated with your school, Edupoint, Google, or Minga.
			</p>
			<nav aria-label="Footer links" class="footer-links">
				<a href="/privacy" class="footer-link">Privacy</a>
				<a href={`mailto:${CONTACT_EMAIL}`} class="footer-link">{CONTACT_EMAIL}</a>
			</nav>
		</div>
	</footer>
</div>

<style>
	.welcome-shell {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background-color: var(--color-background);
		color: var(--color-on-background);
	}

	.container {
		width: 100%;
		max-width: 1120px;
		margin: 0 auto;
		padding-inline: var(--page-margin);
	}

	.top-header {
		position: sticky;
		top: 0;
		z-index: 30;
		background-color: var(--color-card);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.header-inner {
		min-height: 60px;
		padding-block: var(--space-sm);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 44px;
		padding-right: var(--space-xs);
		text-decoration: none;
		color: var(--color-on-surface);
	}

	.brand-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 16px;
		line-height: 1.2;
	}

	.header-actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.btn-header {
		min-height: 44px;
		padding: 0 var(--space-compact);
		font-size: 13px;
		white-space: nowrap;
	}

	@media (min-width: 640px) {
		.btn-header {
			padding: 0 var(--space-md);
			font-size: 14px;
		}
	}

	.welcome-main {
		flex: 1;
	}

	.welcome-main:focus {
		outline: none;
	}

	.band {
		padding-block: var(--space-xl);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	@media (min-width: 768px) {
		.band {
			padding-block: var(--space-section);
		}
	}

	.hero-band {
		padding-block: var(--space-lg);
	}

	@media (min-width: 768px) {
		.hero-band {
			padding-block: var(--space-section);
		}
	}

	.band-last {
		border-bottom: none;
	}

	h1,
	h2,
	p,
	ul {
		margin: 0;
	}

	/* Hero */
	.hero-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-xl);
		align-items: start;
	}

	@media (min-width: 1024px) {
		.hero-grid {
			grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
			align-items: center;
			gap: var(--space-section);
		}
	}

	.hero-copy {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-md);
		min-width: 0;
	}

	.hero-title {
		text-wrap: balance;
		max-width: 18ch;
	}

	.hero-sub {
		max-width: 46ch;
		color: var(--color-on-surface-variant);
	}

	.hero-cta {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding-top: var(--space-xs);
	}

	@media (min-width: 480px) {
		.hero-cta {
			width: auto;
			flex-direction: row;
			flex-wrap: wrap;
		}
	}

	.hero-preview {
		min-width: 0;
		width: 100%;
	}

	/* Three plain bullets */
	.section-stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
	}

	.section-title {
		text-wrap: balance;
	}

	.bullet-list {
		list-style: none;
		padding: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-lg);
	}

	@media (min-width: 768px) {
		.bullet-list {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: var(--space-xl);
		}
	}

	.bullet-item {
		display: flex;
		align-items: flex-start;
		gap: var(--space-compact);
		min-width: 0;
	}

	.bullet-mark {
		width: 6px;
		height: 6px;
		border-radius: var(--radius-full);
		background-color: var(--color-primary);
		margin-top: 9px;
		flex-shrink: 0;
	}

	.bullet-copy {
		display: flex;
		flex-direction: column;
		gap: var(--space-compact);
		min-width: 0;
	}

	.bullet-text {
		color: var(--color-on-surface);
		max-width: 40ch;
	}

	.notif-sample {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs) var(--space-sm);
		padding: var(--space-sm) var(--space-compact);
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-card);
		font-family: var(--font-sans);
		font-size: 13px;
		line-height: 1.35;
		color: var(--color-on-surface);
		max-width: 100%;
	}

	.notif-dot {
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		background-color: var(--color-primary);
		flex-shrink: 0;
	}

	.notif-title {
		font-weight: 600;
		color: var(--color-on-surface);
	}

	.notif-body {
		color: var(--color-on-surface-variant);
	}

	/* What you need + Privacy */
	.two-col {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-xl);
	}

	@media (min-width: 768px) {
		.two-col {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-section);
		}
	}

	.info-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	.info-prose {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-compact);
		max-width: 58ch;
		color: var(--color-on-surface-variant);
	}

	.privacy-lines {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.inline-action-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		color: var(--color-primary);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	@media (hover: hover) and (pointer: fine) {
		.inline-action-link:hover {
			text-decoration-thickness: 2px;
		}
	}

	/* Footer */
	.welcome-footer {
		border-top: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
	}

	.footer-inner {
		padding-block: var(--space-lg);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-lg);
	}

	.footer-credit {
		color: var(--color-on-surface-variant);
	}

	.footer-links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm) var(--space-md);
	}

	.footer-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
		text-decoration: underline;
		text-underline-offset: 3px;
		overflow-wrap: anywhere;
	}

	@media (hover: hover) and (pointer: fine) {
		.footer-link:hover {
			color: var(--color-on-surface);
		}
	}
</style>
