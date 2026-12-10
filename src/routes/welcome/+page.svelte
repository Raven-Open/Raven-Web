<script lang="ts">
	import AuthShell from '$lib/components/AuthShell.svelte';
</script>

<svelte:head>
	<title>Welcome — Raven</title>
</svelte:head>

<AuthShell>
	<div class="hero">
		<h1 class="type-display hero-title">One calm planner for school</h1>
		<div class="cta">
			<a href="/signup" class="btn btn-primary">Create account</a>
			<a href="/login" class="btn btn-secondary">Log in</a>
		</div>
	</div>

	<ul class="card features">
		<li style:--accent="var(--color-class-math)">
			<span class="feature-icon" aria-hidden="true">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
					<path d="M5 19V9M12 19V5M19 19v-7" />
				</svg>
			</span>
			<div>
				<h2 class="type-subtitle">Grades and attendance</h2>
				<p class="type-body-sm">From StudentVUE. You sign up with your school login.</p>
			</div>
		</li>
		<li style:--accent="var(--color-class-bio)">
			<span class="feature-icon" aria-hidden="true">
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
					<rect x="3" y="4" width="18" height="14" rx="2" />
					<path d="M8 20h8M12 18v2M7 9h10M7 13h6" />
				</svg>
			</span>
			<div>
				<h2 class="type-subtitle">Classwork and announcements</h2>
				<p class="type-body-sm">From Google Classroom, if you connect it later.</p>
			</div>
		</li>
	</ul>
</AuthShell>

<style>
	.hero {
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-lg);
		margin-bottom: var(--space-md);
	}

	.hero-title {
		text-align: center;
		text-wrap: balance;
	}

	.cta {
		width: 100%;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-sm);
	}

	@media (min-width: 480px) {
		.cta {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			max-width: 360px;
		}
	}

	.features {
		width: 100%;
		list-style: none;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.features li {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.features li + li {
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.features p {
		margin: 0;
		color: var(--color-on-surface-variant);
	}

	.feature-icon {
		width: 40px;
		height: 40px;
		border-radius: var(--radius-md);
		background-color: color-mix(in srgb, var(--accent) 14%, transparent);
		color: var(--accent);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}
</style>
