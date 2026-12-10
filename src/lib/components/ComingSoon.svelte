<script lang="ts">
	let { title, text }: { title: string; text: string } = $props();
</script>

<section class="card soon">
	<span class="pill">Coming soon</span>
	<h2 class="type-title">{title}</h2>
	<p class="type-body muted">{text}</p>
	<a href="/classes" class="btn btn-secondary">Go to your classes</a>
</section>

<style>
	.soon {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-sm);
		max-width: 520px;
	}

	h2,
	p {
		margin: 0;
	}

	.pill {
		padding: 2px 10px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		font-size: 12px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}
</style>
