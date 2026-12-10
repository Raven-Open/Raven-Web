<script lang="ts">
	import AuthShell from '$lib/components/AuthShell.svelte';
</script>

<svelte:head>
	<title>Welcome — Raven</title>
</svelte:head>

<AuthShell maxWidth="wide" footer="Welcome">
	{#snippet headerRight()}
		<a href="/login" class="btn btn-secondary btn-sm">Log in</a>
	{/snippet}

	<h1 class="type-display hero-title">One calm planner for school</h1>

	<ul class="sources">
		<li class="card" style:--accent="var(--color-class-bio)">
			<span class="source-icon" aria-hidden="true">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">
					<path d="M5 19V10M12 19V5M19 19v-7" />
				</svg>
			</span>
			<h2 class="type-title">StudentVUE</h2>
			<p class="type-body">See your grades, scores, and attendance.</p>
			<p class="note">Uses your school login</p>
		</li>
		<li class="card" style:--accent="var(--color-class-math)">
			<span class="source-icon" aria-hidden="true">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
					<rect x="3" y="4" width="18" height="16" rx="2" />
					<circle cx="12" cy="10.5" r="2.5" />
					<path d="M7.5 17c.8-2 2.5-3 4.5-3s3.7 1 4.5 3" />
				</svg>
			</span>
			<h2 class="type-title">Google Classroom</h2>
			<p class="type-body">See your classes, announcements, and assignments in one planner.</p>
			<p class="note">Optional · about 2 minutes, with a short guide</p>
		</li>
	</ul>

	<a href="/signup" class="btn btn-primary cta">Create account</a>
</AuthShell>

<style>
	.hero-title {
		text-align: center;
		text-wrap: balance;
		margin-bottom: var(--space-md);
	}

	.sources {
		width: 100%;
		max-width: 760px;
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
		gap: var(--space-lg);
	}

	.sources li {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-sm);
		padding: var(--space-lg);
	}

	h2,
	p {
		margin: 0;
	}

	.sources p {
		color: var(--color-on-surface-variant);
	}

	.source-icon {
		width: 40px;
		height: 40px;
		border-radius: var(--radius-md);
		background-color: color-mix(in srgb, var(--accent) 14%, transparent);
		color: var(--accent);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		margin-bottom: var(--space-xs);
	}

	.note {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: auto;
		padding-top: var(--space-sm);
		font-size: 13px;
	}

	.note::before {
		content: '';
		flex-shrink: 0;
		width: 6px;
		height: 6px;
		border-radius: var(--radius-full);
		background-color: var(--accent);
	}

	.cta {
		margin-top: var(--space-md);
		min-width: min(100%, 280px);
	}
</style>
