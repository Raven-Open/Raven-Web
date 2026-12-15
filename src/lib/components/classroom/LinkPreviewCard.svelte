<script lang="ts">
	import type { LinkPreview } from '$lib/classroom/linkPreview';

	let { preview }: { preview: LinkPreview } = $props();

	let imgFailed = $state(false);

	$effect(() => {
		void preview.thumbnailUrl;
		imgFailed = false;
	});

	const showThumb = $derived(Boolean(preview.thumbnailUrl) && !imgFailed);
	const meta = $derived(
		preview.siteLabel.toLowerCase() === preview.hostname.toLowerCase()
			? preview.siteLabel
			: `${preview.siteLabel} · ${preview.hostname}`
	);
</script>

<a
	href={preview.href}
	class="preview-card"
	target="_blank"
	rel="noopener noreferrer"
>
	<span class="media" aria-hidden="true">
		{#if showThumb}
			<img
				src={preview.thumbnailUrl}
				alt=""
				loading="lazy"
				referrerpolicy="no-referrer"
				onerror={() => (imgFailed = true)}
			/>
		{:else}
			<span class="icon-tile">
				<svg
					viewBox="0 0 24 24"
					width="20"
					height="20"
					fill="none"
					stroke="currentColor"
					stroke-width="1.75"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					{#if preview.kind === 'youtube'}
						<rect x="3" y="5.5" width="18" height="13" rx="3" />
						<path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor" stroke="none" />
					{:else if preview.kind === 'doc' || preview.kind === 'pdf'}
						<path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 12.5h5M10 16h5" />
					{:else if preview.kind === 'slides'}
						<rect x="3.5" y="5" width="17" height="12" rx="2" />
						<path d="M8 20h8M12 17v3M8 10h8M8 13.5h5" />
					{:else if preview.kind === 'sheets'}
						<rect x="4" y="4.5" width="16" height="15" rx="2" />
						<path d="M4 9.5h16M4 14.5h16M10 9.5v10" />
					{:else if preview.kind === 'form'}
						<rect x="5" y="3.5" width="14" height="17" rx="2" />
						<path d="M8.5 9h7M8.5 13h7M8.5 17h4" />
					{:else if preview.kind === 'drive'}
						<path d="M12 4 4.5 17l3 3h9l3-3Z" />
						<path d="M4.5 17h15M8.25 10.5l7.5 0" />
					{:else}
						<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.6-5.6l-1.2 1.2M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.6 5.6l1.2-1.2" />
					{/if}
				</svg>
			</span>
		{/if}
	</span>

	<span class="body">
		<span class="title">{preview.title}</span>
		<span class="meta">{meta}</span>
	</span>

	<span class="ext" aria-hidden="true">
		<svg
			viewBox="0 0 24 24"
			width="16"
			height="16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M7 17 17 7M8 7h9v9" />
		</svg>
	</span>
	<span class="sr-only"> (opens in a new tab)</span>
</a>

<style>
	.preview-card {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
		min-height: 60px;
		padding: var(--space-xs) var(--space-sm) var(--space-xs) var(--space-xs);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
		color: var(--color-on-surface);
		text-decoration: none;
		transition:
			background-color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.preview-card:hover {
			background-color: var(--color-surface-container-high);
		}
	}

	.preview-card:active {
		transform: scale(var(--press-scale));
	}

	.preview-card:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	@media (prefers-reduced-motion: reduce) {
		.preview-card:active {
			transform: none;
		}
	}

	.media {
		flex-shrink: 0;
		width: 72px;
		min-height: 54px;
		aspect-ratio: 4 / 3;
		border-radius: var(--radius-sm);
		overflow: hidden;
		background-color: var(--color-surface-container-high);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.media img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.icon-tile {
		width: 100%;
		height: 100%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--color-on-surface-variant);
	}

	.body {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		flex: 1 1 0%;
	}

	.title {
		font-size: 13px;
		font-weight: 600;
		line-height: 1.3;
		color: var(--color-on-surface);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}

	.meta {
		font-size: 12px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ext {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--color-on-surface-variant);
	}
</style>
