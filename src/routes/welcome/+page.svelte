<script lang="ts">
	import AuthShell from '$lib/components/AuthShell.svelte';
</script>

<svelte:head>
	<title>Welcome — Raven</title>
</svelte:head>

<AuthShell
	title="Your classes, grades, and schedule in one calm place."
	subtitle="Raven brings Google Classroom and StudentVUE together without ads or tracking."
	showThemeSwitcher={true}
>
	<div class="stack">
		<section class="card cta-card" aria-label="Get started">
			<div class="cta-actions">
				<a href="/signup" class="btn btn-primary btn-block">Create account</a>
				<a href="/login" class="btn btn-secondary btn-block">Log in</a>
			</div>
		</section>

		<section class="card-muted pwa-card" aria-label="Install app">
			<h2 class="type-subtitle">Install Raven on your device</h2>
			<p class="type-body-sm pwa-text">
				Raven works as an installable web app. On iPhone, tap <strong>Share</strong> and choose
				<strong>Add to Home Screen</strong> to install Raven (push notifications are planned later).
			</p>
		</section>
	</div>
</AuthShell>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.cta-actions {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.pwa-card {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.pwa-text {
		margin: 0;
		color: var(--color-on-surface-variant);
	}
</style>
