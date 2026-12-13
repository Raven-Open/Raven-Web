<script lang="ts">
	import RavenMark from '$lib/components/RavenMark.svelte';
	import ThemeSwitcher from '$lib/components/ThemeSwitcher.svelte';

	const GITHUB_URL = 'https://github.com/Raven-Open';

	const NEEDS = [
		'Your school email and StudentVUE password',
		'Your Minga login, for FlexTime (optional)',
		'A computer for Google Classroom setup, about 5 minutes (optional)',
		'Somewhere to save 10 backup codes'
	] as const;

	const FAQS = [
		{
			q: 'Is it free?',
			a: 'Yes. Raven is free for students, with no ads or paid plans.',
			open: true
		},
		{
			q: 'Is this allowed by my school?',
			a: 'Raven signs in using the credentials you provide, the same way you check StudentVUE, Classroom and Minga yourself.',
			open: false
		},
		{
			q: 'What if I forget my password?',
			a: 'Use one of the 10 backup codes you saved when creating your account to log in and get back in.',
			open: false
		},
		{
			q: 'Can my teachers see what I do in Raven?',
			a: 'No. Teachers never see your Raven account, what-if grade calculations, or your FlexTime choices.',
			open: false
		}
	] as const;
</script>

<svelte:head>
	<title>Raven — Your grades, assignments and FlexTime in one place</title>
</svelte:head>

<div class="welcome-shell">
	<header class="top-header">
		<div class="container header-inner">
			<a href="/welcome" class="brand" aria-label="Raven home">
				<RavenMark size={32} />
				<span class="brand-name">Raven</span>
			</a>
			<div class="header-actions">
				<ThemeSwitcher />
				<a href="/login" class="btn btn-secondary btn-sm">Log in</a>
			</div>
		</div>
	</header>

	<main id="main-content" class="welcome-main" tabindex="-1">
		<!-- 1. Hero -->
		<section class="band">
			<div class="container hero-grid">
				<div class="hero-copy">
					<h1 class="type-display hero-title">
						Your grades, assignments and FlexTime in one place.
					</h1>
					<p class="type-body hero-sub muted">
						Raven connects StudentVUE, Google Classroom and Minga so you can stop checking three apps. Made for Pleasanton students.
					</p>
					<div class="hero-cta">
						<a href="/signup" class="btn btn-primary">Create free account</a>
						<a href="/login" class="btn btn-secondary">Log in</a>
					</div>
					<a href="#privacy" class="privacy-anchor">
						How Raven keeps your info private →
					</a>
				</div>

				<!-- Product preview: laptop + phone -->
				<div class="preview-stage" aria-hidden="true">
					<div class="laptop-frame">
						<div class="laptop-chrome">
							<div class="chrome-dots">
								<span></span><span></span><span></span>
							</div>
							<span class="chrome-url tabular-nums">raven.chronosirius.xyz/classes</span>
							<span class="chrome-spacer"></span>
						</div>

						<div class="laptop-body">
							<aside class="mini-sidebar">
								<div class="mini-side-top">
									<div class="mini-brand">
										<RavenMark size={20} />
										<span>Raven</span>
									</div>
									<div class="mini-nav">
										<div class="mini-nav-item">
											<span>Home</span>
											<span class="mini-soon">Soon</span>
										</div>
										<div class="mini-nav-item active">Classes</div>
										<div class="mini-nav-item">Attendance</div>
										<div class="mini-nav-item">FlexTime</div>
									</div>
								</div>
								<div class="mini-side-bottom">
									<div class="mini-install">Install app</div>
									<div class="mini-nav-item">Settings</div>
									<div class="mini-user">
										<span class="mini-avatar">M</span>
										<div class="mini-user-text">
											<span class="mini-user-name">maya.lin</span>
											<span class="mini-user-domain">@pleasantonusd.net</span>
										</div>
									</div>
								</div>
							</aside>

							<div class="mini-main">
								<div class="mini-page-title">Classes</div>
								<div class="mini-classes-grid">
									<div class="mini-class-card" style:--accent="var(--color-class-bio)">
										<div>
											<span class="mini-class-icon">
												<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v5l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" /></svg>
											</span>
											<p class="mini-class-name">AP Biology</p>
											<p class="mini-class-meta">Period 2 · Ms. Alvarez · Room 204</p>
										</div>
										<div class="mini-class-foot tabular-nums">
											<span class="mini-missing">1 missing</span>
											<span class="mini-grade">94.2% · A</span>
										</div>
									</div>

									<div class="mini-class-card" style:--accent="var(--color-class-history)">
										<div>
											<span class="mini-class-icon">
												<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3" /></svg>
											</span>
											<p class="mini-class-name">US History</p>
											<p class="mini-class-meta">Period 3 · Mr. Bennett · Room 118</p>
										</div>
										<div class="mini-class-foot tabular-nums">
											<span class="mini-upcoming">2 upcoming</span>
											<span class="mini-grade">91.0% · A-</span>
										</div>
									</div>

									<div class="mini-class-card" style:--accent="var(--color-class-math)">
										<div>
											<span class="mini-class-icon">
												<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17c2 0 2.8-1 2.8-2.8V10c0-2 1-3.3 3.2-3M9 11h6" /></svg>
											</span>
											<p class="mini-class-name">Algebra II</p>
											<p class="mini-class-meta">Period 4 · Mrs. Patel · Room 302</p>
										</div>
										<div class="mini-class-foot tabular-nums">
											<span></span>
											<span class="mini-grade">88.4% · B+</span>
										</div>
									</div>

									<div class="mini-class-card" style:--accent="var(--color-class-art)">
										<div>
											<div class="mini-class-top-row">
												<span class="mini-class-icon">
													<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor" /><circle cx="17.5" cy="10.5" r=".5" fill="currentColor" /><circle cx="8.5" cy="7.5" r=".5" fill="currentColor" /><circle cx="6.5" cy="12.5" r=".5" fill="currentColor" /><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6Z" /></svg>
												</span>
												<span class="mini-source-pill">StudentVUE</span>
											</div>
											<p class="mini-class-name">Studio Art</p>
											<p class="mini-class-meta">Period 5 · Mr. Okafor · Room 105</p>
										</div>
										<div class="mini-class-foot tabular-nums">
											<span></span>
											<span class="mini-grade">98.0% · A</span>
										</div>
									</div>
								</div>
							</div>
						</div>
					</div>

					<!-- Overlapping phone frame -->
					<div class="phone-frame">
						<div class="phone-notch"><span></span></div>
						<div class="phone-top">
							<div class="phone-brand">
								<RavenMark size={16} />
								<span>Classes</span>
							</div>
							<span class="phone-synced tabular-nums">Synced 10:42 AM</span>
						</div>
						<div class="phone-body">
							<div class="mini-class-card" style:--accent="var(--color-class-bio)">
								<div>
									<p class="mini-class-name">AP Biology</p>
									<p class="mini-class-meta">Period 2 · Ms. Alvarez · Room 204</p>
								</div>
								<div class="mini-class-foot tabular-nums">
									<span class="mini-missing">1 missing</span>
									<span class="mini-grade">94.2% · A</span>
								</div>
							</div>
							<div class="mini-class-card" style:--accent="var(--color-class-art)">
								<div>
									<div class="mini-class-top-row">
										<p class="mini-class-name">Studio Art</p>
										<span class="mini-source-pill">StudentVUE</span>
									</div>
									<p class="mini-class-meta">Period 5 · Mr. Okafor · Room 105</p>
								</div>
								<div class="mini-class-foot tabular-nums">
									<span></span>
									<span class="mini-grade">98.0% · A</span>
								</div>
							</div>
						</div>
						<div class="phone-tabs">
							<span class="active">Classes</span>
							<span>Attendance</span>
							<span>FlexTime</span>
							<span>Settings</span>
						</div>
					</div>
				</div>
			</div>
		</section>

		<!-- 2. What Raven does -->
		<section class="band">
			<div class="container section-block">
				<h2 class="type-headline section-title">What Raven does</h2>
				<div class="features-grid">
					<!-- Grades -->
					<article class="card feature-card">
						<div class="feature-copy">
							<h3 class="type-title">Grades that make sense</h3>
							<p class="type-body muted">
								Every score, plus a what-if calculator: "What do I need on the final?"
							</p>
						</div>
						<div class="mini-widget grade-widget" style:--accent="var(--color-class-bio)">
							<div class="grade-head">
								<span class="type-subtitle">AP Biology</span>
								<span class="grade-score tabular-nums">94.2% · A</span>
							</div>
							<div class="grade-rows">
								<div class="grade-row">
									<span class="muted">Microscope Lab</span>
									<span class="tabular-nums">14 / 15</span>
								</div>
								<div class="grade-row">
									<span class="muted">Unit 4 Quiz</span>
									<span class="tabular-nums">38 / 40</span>
								</div>
							</div>
							<div class="whatif-bar">
								<span>What do I need on the final?</span>
								<span class="whatif-val tabular-nums">78% for A</span>
							</div>
						</div>
					</article>

					<!-- Assignments -->
					<article class="card feature-card">
						<div class="feature-copy">
							<h3 class="type-title">Every assignment, one list</h3>
							<p class="type-body muted">
								Classroom work with due dates next to the StudentVUE grade.
							</p>
						</div>
						<div class="mini-widget list-widget">
							<div class="assign-row">
								<span class="assign-bar" style:background-color="var(--color-class-bio)"></span>
								<div class="assign-info">
									<p class="assign-title">Enzyme Kinetics Lab</p>
									<p class="assign-meta">AP Biology · Due Thu</p>
								</div>
								<span class="assign-pill tabular-nums">94%</span>
							</div>
							<div class="assign-row">
								<span class="assign-bar" style:background-color="var(--color-class-math)"></span>
								<div class="assign-info">
									<p class="assign-title">Problem Set 6.2</p>
									<p class="assign-meta">Algebra II · Due Fri</p>
								</div>
								<span class="assign-pill tabular-nums">88%</span>
							</div>
							<div class="assign-row">
								<span class="assign-bar" style:background-color="var(--color-class-history)"></span>
								<div class="assign-info">
									<p class="assign-title">DBQ Outline</p>
									<p class="assign-meta">US History · Turned in</p>
								</div>
								<span class="assign-pill tabular-nums">91%</span>
							</div>
						</div>
					</article>

					<!-- FlexTime -->
					<article class="card feature-card">
						<div class="feature-copy">
							<h3 class="type-title">FlexTime on autopilot</h3>
							<p class="type-body muted">
								Pick a first choice and backups, and Raven signs you up when registration opens.
							</p>
						</div>
						<div class="mini-widget flex-widget">
							<div class="flex-meta">
								<span>Wednesday, Dec 16 · ACCESS</span>
								<span class="tabular-nums">12:46 pm</span>
							</div>
							<div class="flex-card">
								<div class="flex-left">
									<span class="flex-check" aria-hidden="true">
										<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
											<circle cx="12" cy="12" r="9.5" />
											<path d="m8.5 12.2 2.3 2.3 4.7-5" />
										</svg>
									</span>
									<div>
										<p class="assign-title">Signed up · Melby's ACCESS</p>
										<p class="assign-meta">Rm 214 · Default first choice</p>
									</div>
								</div>
								<span class="auto-pill">Auto</span>
							</div>
						</div>
					</article>

					<!-- Notifications -->
					<article class="card feature-card">
						<div class="feature-copy">
							<h3 class="type-title">Notifications</h3>
							<p class="type-body muted">Grade posted, FlexTime opened.</p>
						</div>
						<div class="mini-widget list-widget">
							<div class="notif-row">
								<span class="notif-dot" style:background-color="var(--color-primary)"></span>
								<div class="notif-body">
									<div class="notif-head">
										<span class="assign-title">AP Biology</span>
										<span class="assign-meta tabular-nums">10m</span>
									</div>
									<p class="assign-meta">Grade posted: Microscope Checklist (14/15)</p>
								</div>
							</div>
							<div class="notif-row">
								<span class="notif-dot" style:background-color="var(--color-class-bio)"></span>
								<div class="notif-body">
									<div class="notif-head">
										<span class="assign-title">FlexTime</span>
										<span class="assign-meta tabular-nums">1h</span>
									</div>
									<p class="assign-meta">Registration opened · Melby's ACCESS confirmed</p>
								</div>
							</div>
						</div>
					</article>
				</div>
			</div>
		</section>

		<!-- 3. What you'll need -->
		<section class="band">
			<div class="container split-grid">
				<div class="split-head">
					<h2 class="type-headline">What you'll need</h2>
					<p class="type-body muted">
						You can connect StudentVUE first and add Classroom or Minga whenever you're ready.
					</p>
				</div>
				<div class="card needs-card">
					<ul class="needs-list">
						{#each NEEDS as item (item)}
							<li>
								<svg class="check-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<circle cx="12" cy="12" r="9.5" />
									<path d="m8.5 12.2 2.3 2.3 4.7-5" />
								</svg>
								<span class="type-body">{item}</span>
							</li>
						{/each}
					</ul>
				</div>
			</div>
		</section>

		<!-- 4. Privacy, in plain words -->
		<section id="privacy" class="band">
			<div class="container section-block">
				<h2 class="type-headline section-title">Privacy, in plain words</h2>
				<div class="privacy-grid">
					<div class="card privacy-pill-card">
						<span class="privacy-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
						</span>
						<p class="type-body">Grades and passwords are encrypted.</p>
					</div>

					<div class="card privacy-pill-card">
						<span class="privacy-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-2.66 3.74M1 1l22 22" /></svg>
						</span>
						<p class="type-body">We never sell your data.</p>
					</div>

					<div class="card privacy-pill-card">
						<span class="privacy-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></svg>
						</span>
						<p class="type-body">Raven only reads Classroom. It can't turn in work.</p>
					</div>

					<div class="card privacy-pill-card">
						<span class="privacy-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
						</span>
						<p class="type-body">Delete your account any time.</p>
					</div>
				</div>

				<a href="/privacy" class="link privacy-link">Read the privacy page →</a>
			</div>
		</section>

		<!-- 5. Who made this -->
		<section class="band">
			<div class="container">
				<div class="card maker-card">
					<div class="maker-copy">
						<h2 class="type-title">Who made this</h2>
						<p class="type-body muted">
							Built by a Pleasanton student. Not affiliated with PUSD, Edupoint, Google or Minga.
						</p>
					</div>
					<a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
						<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
						</svg>
						<span>View the code on GitHub</span>
					</a>
				</div>
			</div>
		</section>

		<!-- 6. FAQ -->
		<section id="faq" class="band band-last">
			<div class="container faq-grid">
				<div class="split-head">
					<h2 class="type-headline">Questions</h2>
				</div>
				<div class="card faq-list">
					{#each FAQS as item (item.q)}
						<details class="faq-item" open={item.open}>
							<summary class="faq-summary">
								<span class="type-subtitle">{item.q}</span>
								<svg class="faq-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<path d="m6 9 6 6 6-6" />
								</svg>
							</summary>
							<p class="type-body muted faq-answer">{item.a}</p>
						</details>
					{/each}
				</div>
			</div>
		</section>
	</main>

	<footer class="welcome-footer">
		<div class="container footer-inner">
			<nav aria-label="Footer links" class="footer-links">
				<a href="/privacy">Privacy</a>
				<span aria-hidden="true">·</span>
				<a href="#faq">About</a>
				<span aria-hidden="true">·</span>
				<a href="mailto:developer@raven.chronosirius.xyz">Contact</a>
				<span aria-hidden="true">·</span>
				<a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
			</nav>
			<p class="type-body-sm muted footer-note">
				Not affiliated with your school, Edupoint, Google or Minga.
			</p>
		</div>
	</footer>
</div>

<style>
	.welcome-shell {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background-color: var(--color-background);
	}

	.container {
		width: 100%;
		max-width: 1120px;
		margin: 0 auto;
		padding-inline: var(--space-md);
	}

	@media (min-width: 640px) {
		.container {
			padding-inline: var(--space-lg);
		}
	}

	.top-header {
		position: sticky;
		top: 0;
		z-index: 30;
		background-color: color-mix(in srgb, var(--color-card) 95%, transparent);
		backdrop-filter: blur(6px);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.header-inner {
		min-height: 56px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	@media (min-width: 640px) {
		.header-inner {
			min-height: 64px;
		}
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		text-decoration: none;
		color: var(--color-on-surface);
	}

	.brand-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 16px;
		line-height: 24px;
	}

	.header-actions {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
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
			padding-block: 64px;
		}
	}

	.band-last {
		border-bottom: none;
	}

	.muted {
		color: var(--color-on-surface-variant);
	}

	h2,
	h3,
	p {
		margin: 0;
	}

	/* Hero */
	.hero-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-xl);
		align-items: center;
	}

	@media (min-width: 1024px) {
		.hero-grid {
			grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
		}
	}

	.hero-copy {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-md);
	}

	.hero-title {
		text-wrap: balance;
	}

	.hero-sub {
		max-width: 440px;
	}

	.hero-cta {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding-top: var(--space-xs);
	}

	@media (min-width: 640px) {
		.hero-cta {
			width: auto;
			flex-direction: row;
			flex-wrap: wrap;
		}
	}

	.privacy-anchor {
		display: inline-flex;
		align-items: center;
		min-height: 24px;
		font-size: 13px;
		font-weight: 600;
		color: var(--color-primary);
		text-decoration: none;
		padding-top: var(--space-xs);
	}

	.privacy-anchor:hover {
		text-decoration: underline;
		text-underline-offset: 4px;
	}

	/* Product preview */
	.preview-stage {
		position: relative;
		padding-bottom: 24px;
	}

	.laptop-frame {
		width: 88%;
		border-radius: var(--radius-lg);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-card);
		overflow: hidden;
	}

	@media (min-width: 640px) {
		.laptop-frame {
			width: 100%;
		}
	}

	.laptop-chrome {
		height: 28px;
		padding: 0 12px;
		border-bottom: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.chrome-dots {
		display: flex;
		gap: 5px;
	}

	.chrome-dots span {
		width: 7px;
		height: 7px;
		border-radius: var(--radius-full);
		background-color: var(--color-outline-variant);
	}

	.chrome-url {
		font-size: 10px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.chrome-spacer {
		width: 24px;
	}

	.laptop-body {
		display: flex;
		min-height: 260px;
	}

	@media (min-width: 640px) {
		.laptop-body {
			min-height: 320px;
		}
	}

	.mini-sidebar {
		display: none;
	}

	@media (min-width: 640px) {
		.mini-sidebar {
			width: 148px;
			flex-shrink: 0;
			border-right: 1px solid var(--color-outline-variant);
			background-color: var(--color-card);
			padding: 10px;
			display: flex;
			flex-direction: column;
			justify-content: space-between;
			gap: 12px;
		}
	}

	.mini-side-top,
	.mini-side-bottom {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.mini-brand {
		display: flex;
		align-items: center;
		gap: 6px;
		font-family: var(--font-display);
		font-size: 12px;
		font-weight: 600;
		padding: 2px 4px;
	}

	.mini-nav {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.mini-nav-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 4px 8px;
		border-radius: var(--radius-sm);
		font-size: 11px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.mini-nav-item.active {
		background-color: color-mix(in srgb, var(--color-primary) 13%, transparent);
		color: var(--color-on-surface);
	}

	.mini-soon {
		padding: 1px 4px;
		border-radius: 4px;
		background-color: var(--color-surface-container);
		font-size: 9px;
		font-weight: 500;
	}

	.mini-install {
		padding: 4px 8px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-outline-variant);
		font-size: 10px;
		font-weight: 600;
	}

	.mini-user {
		padding: 5px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-outline-variant);
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.mini-avatar {
		width: 18px;
		height: 18px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 9px;
		font-weight: 600;
		flex-shrink: 0;
	}

	.mini-user-text {
		min-width: 0;
		display: flex;
		flex-direction: column;
		line-height: 1.15;
	}

	.mini-user-name {
		font-size: 10px;
		font-weight: 600;
	}

	.mini-user-domain {
		font-size: 8px;
		color: var(--color-on-surface-variant);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.mini-main {
		flex: 1;
		padding: 12px;
		background-color: var(--color-background);
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.mini-page-title {
		font-family: var(--font-display);
		font-size: 13px;
		font-weight: 700;
	}

	.mini-classes-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}

	.mini-class-card {
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		border-top: 2px solid var(--accent);
		background-color: var(--color-card);
		padding: 8px;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 6px;
	}

	.mini-class-top-row {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 4px;
	}

	.mini-class-icon {
		width: 22px;
		height: 22px;
		border-radius: 5px;
		background-color: color-mix(in srgb, var(--accent) 14%, transparent);
		color: var(--accent);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 4px;
	}

	.mini-source-pill {
		padding: 1px 5px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		font-size: 8px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
	}

	.mini-class-name {
		font-family: var(--font-display);
		font-size: 11px;
		font-weight: 600;
	}

	.mini-class-meta {
		font-size: 9px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
	}

	.mini-class-foot {
		padding-top: 5px;
		border-top: 1px solid var(--color-outline-variant);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		font-size: 9px;
		font-weight: 600;
	}

	.mini-missing {
		color: var(--color-error);
	}

	.mini-upcoming {
		color: var(--color-on-surface-variant);
		font-weight: 400;
	}

	/* Overlapping phone */
	.phone-frame {
		position: absolute;
		right: 0;
		bottom: 0;
		width: 170px;
		border-radius: var(--radius-lg);
		border: 2px solid var(--color-outline);
		background-color: var(--color-background);
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}

	@media (min-width: 640px) {
		.phone-frame {
			width: 204px;
		}
	}

	.phone-notch {
		height: 16px;
		background-color: var(--color-card);
		border-bottom: 1px solid var(--color-outline-variant);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.phone-notch span {
		width: 36px;
		height: 4px;
		border-radius: var(--radius-full);
		background-color: var(--color-outline-variant);
	}

	.phone-top {
		padding: 5px 8px;
		background-color: var(--color-card);
		border-bottom: 1px solid var(--color-outline-variant);
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.phone-brand {
		display: flex;
		align-items: center;
		gap: 5px;
		font-family: var(--font-display);
		font-size: 10px;
		font-weight: 700;
	}

	.phone-synced {
		font-size: 8px;
		color: var(--color-on-surface-variant);
	}

	.phone-body {
		padding: 6px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.phone-tabs {
		height: 30px;
		background-color: var(--color-card);
		border-top: 1px solid var(--color-outline-variant);
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		align-items: center;
		text-align: center;
		font-size: 8px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.phone-tabs .active {
		color: var(--color-primary);
	}

	/* Features */
	.section-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
	}

	.features-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-lg);
	}

	@media (min-width: 768px) {
		.features-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	.feature-card {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: var(--space-lg);
	}

	.feature-copy {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.mini-widget {
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-background);
		overflow: hidden;
	}

	.grade-widget {
		border-top: 2px solid var(--accent);
		padding: var(--space-md);
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.grade-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.grade-score {
		font-family: var(--font-display);
		font-size: 18px;
		font-weight: 700;
	}

	.grade-rows {
		border-top: 1px solid var(--color-outline-variant);
		padding-top: 4px;
		display: flex;
		flex-direction: column;
	}

	.grade-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-block: 6px;
		font-size: 13px;
		font-weight: 500;
	}

	.grade-row + .grade-row {
		border-top: 1px solid color-mix(in srgb, var(--color-outline-variant) 60%, transparent);
	}

	.whatif-bar {
		padding: 6px 10px;
		border-radius: var(--radius-sm);
		background-color: color-mix(in srgb, var(--color-primary) 10%, transparent);
		border: 1px solid color-mix(in srgb, var(--color-primary) 25%, transparent);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		font-size: 12px;
		font-weight: 600;
	}

	.whatif-val {
		color: var(--color-primary);
		flex-shrink: 0;
	}

	.list-widget > * + * {
		border-top: 1px solid var(--color-outline-variant);
	}

	.assign-row {
		padding: 10px 12px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.assign-bar {
		width: 4px;
		height: 26px;
		border-radius: var(--radius-full);
		flex-shrink: 0;
	}

	.assign-info {
		flex: 1;
		min-width: 0;
	}

	.assign-title {
		font-size: 13px;
		font-weight: 600;
		color: var(--color-on-surface);
	}

	.assign-meta {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.assign-pill {
		padding: 2px 8px;
		border-radius: var(--radius-sm);
		background-color: var(--color-surface-container-high);
		font-size: 12px;
		font-weight: 600;
		flex-shrink: 0;
	}

	.flex-widget {
		padding: var(--space-md);
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.flex-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.flex-card {
		padding: 10px 12px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-card);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.flex-left {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.flex-check {
		width: 34px;
		height: 34px;
		border-radius: var(--radius-sm);
		background-color: color-mix(in srgb, var(--color-class-bio) 15%, transparent);
		color: var(--color-class-bio);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		animation: flexCheckPop 520ms var(--ease-enter) 250ms both;
	}

	@keyframes flexCheckPop {
		0% {
			opacity: 0;
			transform: scale(0.72);
		}
		60% {
			opacity: 1;
			transform: scale(1.08);
		}
		100% {
			opacity: 1;
			transform: scale(1);
		}
	}

	.auto-pill {
		padding: 2px 8px;
		border-radius: var(--radius-full);
		background-color: color-mix(in srgb, var(--color-primary) 12%, transparent);
		color: var(--color-primary);
		font-size: 11px;
		font-weight: 600;
		flex-shrink: 0;
	}

	.notif-row {
		padding: 10px 12px;
		display: flex;
		align-items: flex-start;
		gap: var(--space-sm);
	}

	.notif-dot {
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		margin-top: 5px;
		flex-shrink: 0;
	}

	.notif-body {
		flex: 1;
		min-width: 0;
	}

	.notif-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	/* Split sections */
	.split-grid,
	.faq-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-lg);
		align-items: start;
	}

	@media (min-width: 1024px) {
		.split-grid {
			grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
		}

		.faq-grid {
			grid-template-columns: minmax(0, 4fr) minmax(0, 8fr);
		}
	}

	.split-head {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.needs-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.needs-list li {
		display: flex;
		align-items: flex-start;
		gap: var(--space-sm);
		padding-block: 10px;
	}

	.needs-list li:first-child {
		padding-top: 0;
	}

	.needs-list li:last-child {
		padding-bottom: 0;
	}

	.needs-list li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.check-icon {
		flex-shrink: 0;
		margin-top: 2px;
		color: var(--color-primary);
	}

	/* Privacy summary */
	.privacy-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-md);
	}

	@media (min-width: 640px) {
		.privacy-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	.privacy-pill-card {
		padding: var(--space-md);
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.privacy-icon {
		width: 36px;
		min-height: 36px;
		border-radius: var(--radius-md);
		background-color: color-mix(in srgb, var(--color-primary) 12%, transparent);
		color: var(--color-primary);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.privacy-link {
		width: fit-content;
		font-weight: 600;
	}

	/* Maker */
	.maker-card {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-md);
	}

	@media (min-width: 640px) {
		.maker-card {
			flex-direction: row;
			align-items: center;
		}
	}

	.maker-copy {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	/* FAQ */
	.faq-list {
		padding: 0;
		overflow: hidden;
	}

	.faq-item {
		padding: var(--space-md);
	}

	.faq-item + .faq-item {
		border-top: 1px solid var(--color-outline-variant);
	}

	.faq-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		cursor: pointer;
		list-style: none;
	}

	.faq-summary::-webkit-details-marker {
		display: none;
	}

	.faq-chevron {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
		transition: transform var(--duration-state) var(--ease-state);
	}

	.faq-item[open] .faq-chevron {
		transform: rotate(180deg);
	}

	.faq-answer {
		padding-top: var(--space-sm);
	}

	/* Footer */
	.welcome-footer {
		background-color: var(--color-card);
		border-top: 1px solid var(--color-outline-variant);
		padding-block: var(--space-md);
	}

	.footer-inner {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-xs);
	}

	@media (min-width: 640px) {
		.footer-inner {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-md);
		}
	}

	.footer-links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.footer-links a {
		color: inherit;
		text-decoration: none;
	}

	.footer-links a:hover {
		color: var(--color-on-surface);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
</style>
