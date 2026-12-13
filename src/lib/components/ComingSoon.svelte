<script lang="ts">
	let { title, text }: { title: string; text: string } = $props();
</script>

<div class="center">
	<section class="card soon">
		<span class="pill">Coming soon</span>
		<h2 class="type-title">{title}</h2>
		<p class="type-body muted">{text}</p>
		<a href="/classes" class="btn btn-secondary">Go to your classes</a>
	</section>
</div>

<style>
	/* The height left between the top bar and the phone's bottom nav. */
	.center {
		display: grid;
		place-items: center;
		min-height: calc(100dvh - var(--topbar-h) - var(--bottom-nav-h) - 2 * var(--space-md));
	}

	@media (min-width: 1024px) {
		.center {
			min-height: calc(100dvh - var(--topbar-h) - 2 * var(--space-lg));
		}
	}

	.soon {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-sm);
		width: 100%;
		max-width: 520px;
		text-align: center;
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
