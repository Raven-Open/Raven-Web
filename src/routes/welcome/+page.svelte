<script lang="ts">
	import AuthShell from '$lib/components/AuthShell.svelte';
</script>

<svelte:head>
	<title>Welcome — Raven</title>
</svelte:head>

<AuthShell footerLabel="Welcome" maxWidth="wide">
	{#snippet headerRight()}
		<a href="/login" class="btn btn-secondary btn-sm header-login">Log in</a>
	{/snippet}

	<div class="hero">
		<h1 class="type-display hero-title">One calm planner for school</h1>

		<div class="cards">
			<article class="card feature-card">
				<div class="feature-head">
					<div class="feature-icon accent-primary" aria-hidden="true">
						<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
							<path d="M5 19V9M12 19V5M19 19v-7" />
						</svg>
					</div>
					<div class="feature-copy">
						<h2 class="type-title">StudentVUE</h2>
						<p class="type-body muted">See your grades, what-if scores, and attendance.</p>
						<p class="type-body-sm muted bullet">Uses your school login</p>
					</div>
				</div>
				<a href="/signup" class="btn btn-primary btn-block">Create account</a>
			</article>

			<article class="card feature-card">
				<div class="feature-head">
					<div class="feature-icon" aria-hidden="true">
						<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
							<rect x="3" y="4" width="18" height="14" rx="2" />
							<path d="M8 20h8M12 18v2M7 9h10M7 13h6" />
						</svg>
					</div>
					<div class="feature-copy">
						<h2 class="type-title">Google Classroom</h2>
						<p class="type-body muted">See your classes, announcements, and assignments in one place.</p>
						<p class="type-body-sm muted bullet">Connect from Settings after signup</p>
					</div>
				</div>
				<a href="/login" class="btn btn-secondary btn-block">Log in</a>
			</article>
		</div>

		<div class="install-strip">
			<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
			</svg>
			<p class="type-body-sm muted">
				Install Raven on your phone or computer via <strong>Add to Home Screen</strong> — push notifications coming soon.
			</p>
		</div>
	</div>
</AuthShell>

<style>
	.header-login {
		min-height: 36px;
		padding: 6px 14px;
	}

	.hero {
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-lg);
	}

	.hero-title {
		text-align: center;
		text-wrap: balance;
	}

	.cards {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--space-md);
	}

	@media (min-width: 680px) {
		.cards {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	.feature-card {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: var(--space-md);
		padding: var(--space-md);
	}

	@media (min-width: 680px) {
		.feature-card {
			padding: var(--space-lg);
		}
	}

	.feature-head {
		display: flex;
		align-items: flex-start;
		gap: var(--space-md);
	}

	@media (min-width: 680px) {
		.feature-head {
			flex-direction: column;
			gap: var(--space-md);
		}
	}

	.feature-icon {
		width: 40px;
		height: 40px;
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.accent-primary {
		color: var(--color-primary);
	}

	.feature-copy {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.feature-copy p {
		margin: 0;
	}

	.muted {
		color: var(--color-on-surface-variant);
	}

	.bullet::before {
		content: '• ';
	}

	.install-strip {
		width: 100%;
		max-width: 640px;
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding: 10px 14px;
		border-radius: var(--radius-md);
		border: 1px dashed var(--color-outline-variant);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface);
	}

	:global(:root[data-theme='dark']) .install-strip {
		background-color: var(--color-surface-container-low);
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .install-strip {
			background-color: var(--color-surface-container-low);
		}
	}

	.install-strip svg {
		flex-shrink: 0;
	}

	.install-strip p {
		margin: 0;
	}
</style>
