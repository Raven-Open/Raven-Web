<script lang="ts">
	import { untrack } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { getAnnouncements, type AnnouncementsResponse } from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { announcementsKey } from '$lib/classroom/cache';
	import { formatDateTime } from '$lib/format';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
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
	async function load() {
		const mine = ++token;
		const key = announcementsKey(courseId);
		const cached = classroomStore.cached<AnnouncementsResponse>(key);
		if (cached) data = cached.value;
		loading = !cached || cached.stale;
		error = null;
		notice = null;
		if (!loading) return;
		try {
			const res = await classroomStore.fetch(key, () => getAnnouncements(courseId));
			if (mine !== token) return;
			data = res;
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			// A failed reload keeps what's already showing.
			if (data) return;
			if (err instanceof ApiError && err.status === 429) {
				notice = 'Classroom is being asked for too much at once. Try again in a minute.';
			} else {
				error = errorMessage(err, 'Could not load announcements.');
			}
		} finally {
			if (mine === token) loading = false;
		}
	}

	// On opening, and again after each Classroom sync.
	$effect(() => {
		void classroomStore.syncVersion;
		untrack(() => void load());
	});

	/** Newest first, using the last edit when there is one. */
	const sorted = $derived.by(() => {
		const stamp = (a: { created_at: string | null; updated_at: string | null }) =>
			Date.parse(a.created_at ?? a.updated_at ?? '') || 0;
		return [...(data?.announcements ?? [])].sort((a, b) => stamp(b) - stamp(a));
	});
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
						<p class="text type-body">{a.text || 'No text'}</p>
						{#if a.materials.length > 0}
							<div class="materials-wrap">
								<p class="materials-label">Attached materials</p>
								<MaterialsList materials={a.materials} label="Attached materials" />
							</div>
						{/if}
						{#if link}
							<p class="open">
								<a href={link} class="link" target="_blank" rel="noopener noreferrer">
									Open in Classroom<span class="sr-only"> (opens in a new tab)</span>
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
</style>
