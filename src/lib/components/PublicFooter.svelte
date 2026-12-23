<script lang="ts">
	/**
	 * The one footer of the signed-out pages. `welcome` adds the builder's credit, drops the About
	 * link (that page is About) and lines the content up with the welcome page's column.
	 */
	let { welcome = false }: { welcome?: boolean } = $props();
</script>

<footer class="public-footer">
	<div class={['footer-inner', welcome && 'column']}>
		<nav aria-label="Footer links" class="footer-links">
			<a href="/privacy">Privacy</a>
			<span aria-hidden="true">·</span>
			{#if !welcome}
				<a href="/welcome">About</a>
				<span aria-hidden="true">·</span>
			{/if}
			<a href="mailto:developer@raven.chronosirius.xyz">Contact</a>
		</nav>
		<span>
			{#if welcome}Built by a Pleasanton high school student.{/if}
			Not affiliated with your school, Edupoint, Google or Minga.
		</span>
	</div>
</footer>

<style>
	.public-footer {
		padding-block: 12px;
		background-color: var(--color-card);
		border-top: 1px solid var(--color-outline-variant);
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.footer-inner {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-xs);
		padding-inline: var(--space-md);
	}

	.column {
		width: 100%;
		max-width: 1120px;
		margin: 0 auto;
		padding-inline: var(--page-margin);
	}

	.footer-links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs);
	}

	.footer-links a {
		color: inherit;
		text-decoration: none;
		transition: color var(--duration-state) var(--ease-state);
	}

	.footer-links a:hover {
		color: var(--color-on-surface);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	@media (pointer: coarse) {
		.footer-links a {
			display: inline-flex;
			align-items: center;
			min-height: 44px;
			padding-inline: var(--space-xs);
		}
	}

	@media (min-width: 640px) {
		.footer-inner {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-md);
		}

		.footer-inner:not(.column) {
			padding-inline: var(--space-lg);
		}
	}

	@media print {
		.public-footer {
			display: none;
		}
	}
</style>
