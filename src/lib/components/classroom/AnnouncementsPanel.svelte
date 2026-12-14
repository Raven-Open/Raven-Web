<script lang="ts">
	import { untrack } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { getAnnouncements, type AnnouncementsResponse, type GcAnnouncement } from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { announcementsKey } from '$lib/classroom/cache';
	import {
		describeLinkPreview,
		extractUrlsFromText,
		tokenizeTextWithLinks,
		type LinkPreview
	} from '$lib/classroom/linkPreview';
	import { formatDateTime } from '$lib/format';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import LinkPreviewCard from './LinkPreviewCard.svelte';
	import MaterialsList from './MaterialsList.svelte';
	import { safeHttpUrl } from './helpers';

	/** Raven's course id; the API maps it to the Classroom course. */
	let { courseId }: { courseId: string } = $props();

	let data = $state<AnnouncementsResponse | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);

	let token = 0;

	/** Shows what's cached at once, and asks Classroom only if that's missing or old. */
	async function load(id = courseId) {
		const mine = ++token;
		const key = announcementsKey(id);
		const cached = classroomStore.cached<AnnouncementsResponse>(key);
		data = cached ? cached.value : null;
		loading = !cached || cached.stale;
		error = null;
		notice = null;
		if (!loading) return;
		try {
			const res = await classroomStore.fetch(key, () => getAnnouncements(id));
			if (mine !== token) return;
			data = res;
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			// A failed reload keeps what's already showing.
			if (data) {
				uiStore.showStaleToast("Couldn't refresh announcements — showing saved copy.");
				return;
			}
			if (err instanceof ApiError && err.status === 429) {
				notice = 'Classroom is being asked for too much at once. Try again in a minute.';
			} else {
				error = errorMessage(err, 'Could not load announcements.');
			}
		} finally {
			if (mine === token) loading = false;
		}
	}

	// On opening, when switching classes, and again after each Classroom sync.
	$effect(() => {
		const id = courseId;
		void classroomStore.syncVersion;
		untrack(() => void load(id));
	});

	/** Newest first, using the last edit when there is one. */
	const sorted = $derived.by(() => {
		const stamp = (a: { created_at: string | null; updated_at: string | null }) =>
			Date.parse(a.created_at ?? a.updated_at ?? '') || 0;
		return [...(data?.announcements ?? [])].sort((a, b) => stamp(b) - stamp(a));
	});

	function inlinePreviews(a: GcAnnouncement): LinkPreview[] {
		if (!a.text) return [];
		const excluded = new Set<string>();
		const alt = safeHttpUrl(a.alternate_link);
		if (alt) excluded.add(alt);
		for (const m of a.materials) {
			const href = safeHttpUrl(m.url);
			if (href) excluded.add(href);
		}
		const previews: LinkPreview[] = [];
		for (const url of extractUrlsFromText(a.text)) {
			if (excluded.has(url)) continue;
			const preview = describeLinkPreview(url);
			if (preview) previews.push(preview);
		}
		return previews;
	}
</script>

{#if loading && !data}
	<Skeleton variant="card" count={3} label="Loading announcements" />
{:else if error || notice}
	<div role={error ? 'alert' : 'status'}>
		<EmptyState
			offline
			message="Announcements aren't available right now"
			detail={error ?? notice ?? undefined}
			actionLabel="Try again"
			onAction={load}
		/>
	</div>
{:else if data}
	{#if sorted.length === 0}
		<EmptyState message="No announcements yet" detail="Your teacher hasn't posted any yet." />
	{:else}
		<ol class="list">
			{#each sorted as a (a.id)}
				{@const link = safeHttpUrl(a.alternate_link)}
				{@const stamp = a.created_at ?? a.updated_at}
				{@const tokens = a.text ? tokenizeTextWithLinks(a.text) : []}
				{@const previews = inlinePreviews(a)}
				<li class="card stack">
					<article class="stack" aria-label={`Announcement from ${formatDateTime(stamp) || 'Classroom'}`}>
						{#if stamp}
							<p class="when tabular-nums">
								<time datetime={stamp}>{formatDateTime(stamp)}</time>
								{#if a.updated_at && a.created_at && a.updated_at !== a.created_at}
									<span>· edited {formatDateTime(a.updated_at)}</span>
								{/if}
							</p>
						{/if}
						<p class="text type-body">
							{#if tokens.length > 0}
								{#each tokens as tok, i (i)}
									{#if tok.type === 'link'}
										<a href={tok.href} class="inline-link" target="_blank" rel="noopener noreferrer">{tok.value}<span class="sr-only"> (opens in a new tab)</span></a>
									{:else}
										{tok.value}
									{/if}
								{/each}
							{:else}
								No text
							{/if}
						</p>
						{#if previews.length > 0}
							<ul class="link-previews" aria-label="Links in announcement">
								{#each previews as preview (preview.href)}
									<li><LinkPreviewCard {preview} /></li>
								{/each}
							</ul>
						{/if}
						{#if a.materials.length > 0}
							<div class="materials-wrap">
								<p class="materials-label">Attached materials</p>
								<MaterialsList materials={a.materials} label="Attached materials" />
							</div>
						{/if}
						{#if link}
							<p class="open">
								<a href={link} class="link open-link" target="_blank" rel="noopener noreferrer">
									Open in Classroom <span aria-hidden="true">↗</span><span class="sr-only"> (opens in a new tab)</span>
								</a>
							</p>
						{/if}
					</article>
				</li>
			{/each}
		</ol>
	{/if}
{/if}

<style>
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	@media (min-width: 640px) {
		.list {
			gap: var(--space-md);
		}
	}

	.when {
		margin: 0;
		font-size: 11px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	@media (min-width: 640px) {
		.when {
			font-size: 12px;
		}
	}

	.text {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.inline-link {
		color: var(--color-primary);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.inline-link:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: 2px;
	}

	.link-previews {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
		gap: var(--space-sm);
	}

	.link-previews li {
		display: flex;
		min-width: 0;
	}

	.materials-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.materials-label {
		margin: 0;
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.open {
		margin: 0;
	}

	.open-link {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		font-size: 12px;
		line-height: 1.25;
		font-weight: 500;
		padding: 4px 8px;
		margin: -6px 0 -6px -8px;
		min-height: 44px;
	}

	@media (min-width: 640px) {
		.open-link {
			font-size: 13px;
			padding: 0;
			margin-left: 0;
			min-height: auto;
		}
	}
</style>
