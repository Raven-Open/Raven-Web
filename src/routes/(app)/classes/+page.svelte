<script lang="ts">
	import { ApiError } from '$lib/api/client';
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore as store } from '$lib/stores/studentvue.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { accentVar } from '$lib/classes/accent';
	import { formatDateTime, formatPercent } from '$lib/format';

	type Source = 'all' | 'sv' | 'gc';

	let query = $state('');
	let source = $state<Source>('all');
	let syncError = $state<string | null>(null);
	let loadError = $state<string | null>(null);
	let syncNote = $state('');

	const filters: { value: Source; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'sv', label: 'StudentVUE' },
		{ value: 'gc', label: 'Classroom' }
	];

	const visible = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return store.courses.filter((c) => {
			if (source !== 'all' && c.source !== source) return false;
			if (!q) return true;
			return [c.name, c.teacher, c.room, c.period].some((v) => v?.toLowerCase().includes(q));
		});
	});

	const syncedLabel = $derived(formatDateTime(store.lastSyncedAt));

	async function reload() {
		loadError = null;
		try {
			await store.refresh();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = errorMessage(err, 'Could not load your classes.');
		}
	}

	async function syncNow() {
		syncError = null;
		syncNote = '';
		try {
			const count = await store.sync();
			syncNote = `Synced ${count} ${count === 1 ? 'class' : 'classes'}.`;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 429) {
				// Not a failure: the server just wants a minute between syncs.
				syncNote = 'You just synced. Give it a minute, then try again.';
				return;
			}
			syncError = errorMessage(err, 'Sync did not finish. Try again in a moment.');
		}
	}

	$effect(() => {
		// First visit straight to /classes: the shell has usually loaded these already.
		if (!store.loaded && !store.loading && !loadError) void reload();
	});
</script>

<svelte:head>
	<title>Classes — Raven</title>
</svelte:head>

<div class="page-header">
	<div>
		<h1 class="type-headline">Classes</h1>
		<p class="type-body page-sub tabular-nums">
			{#if syncedLabel}
				Last synced {syncedLabel}
			{:else}
				Not synced yet
			{/if}
		</p>
	</div>
	<button type="button" class="btn btn-primary" disabled={store.syncing || store.cooling} onclick={syncNow}>
		{store.syncing ? 'Syncing…' : store.cooling ? 'Just synced' : 'Sync now'}
	</button>
</div>

{#if authStore.notice}
	<div class="alert-info notice">
		<span role="status">{authStore.notice}</span>
		<button type="button" class="btn btn-secondary btn-sm" onclick={() => authStore.dismissNotice()}>
			Dismiss
		</button>
	</div>
{/if}

{#if syncError}
	<div class="alert-error notice" role="alert">{syncError}</div>
{/if}
<p class="type-body-sm muted sync-note" role="status">{syncError ? '' : syncNote}</p>

<div class="toolbar">
	<div class="field search">
		<label class="field-label" for="class-search">Search classes</label>
		<input
			id="class-search"
			class="input"
			type="search"
			placeholder="Name, teacher, or room"
			autocomplete="off"
			bind:value={query}
		/>
	</div>
	<div class="field">
		<span class="field-label" id="source-label">Source</span>
		<div class="segmented" role="group" aria-labelledby="source-label">
			{#each filters as f (f.value)}
				<button type="button" aria-pressed={source === f.value} onclick={() => (source = f.value)}>
					{f.label}
				</button>
			{/each}
		</div>
	</div>
</div>

{#if loadError}
	<div class="card stack">
		<div class="alert-error" role="alert">{loadError}</div>
		<div><button type="button" class="btn btn-secondary" onclick={reload}>Try again</button></div>
	</div>
{:else if !store.loaded}
	<p class="type-body muted" role="status">Loading your classes…</p>
{:else if store.courses.length === 0}
	<section class="card empty" aria-labelledby="empty-h">
		<h2 id="empty-h" class="type-title">No classes yet</h2>
		<p class="type-body muted">
			{#if store.lastSyncedAt}
				StudentVUE didn't return any classes for this term.
			{:else}
				Raven hasn't pulled your classes from StudentVUE yet. Sync now to get started.
			{/if}
		</p>
		<button type="button" class="btn btn-primary" disabled={store.syncing || store.cooling} onclick={syncNow}>
			{store.syncing ? 'Syncing…' : store.cooling ? 'Just synced' : 'Sync now'}
		</button>
	</section>
{:else if visible.length === 0}
	<section class="card empty">
		<h2 class="type-title">No matching classes</h2>
		<p class="type-body muted">Try a different search or source.</p>
	</section>
{:else}
	<ul class="grid" aria-label="Your classes">
		{#each visible as course (course.id)}
			<li class="course" style:--accent={accentVar(course.name)}>
				<span class="marker" aria-hidden="true"></span>
				<div class="course-head">
					<h2 class="type-subtitle course-name">
						<a href={`/classes/${encodeURIComponent(course.id)}`} class="course-link">{course.name}</a>
					</h2>
					<span class="badge">{course.source === 'sv' ? 'StudentVUE' : 'Classroom'}</span>
				</div>
				<p class="meta type-body-sm muted">
					{[course.period ? `Period ${course.period}` : null, course.teacher, course.room ? `Room ${course.room}` : null]
						.filter(Boolean)
						.join(' · ') || 'No schedule details'}
				</p>

				<div class="readout">
					{#if course.percent !== null || course.mark}
						<span class="grade tabular-nums">{formatPercent(course.percent, 1)}</span>
						{#if course.mark}<span class="mark">{course.mark}</span>{/if}
					{:else}
						<span class="grade none" aria-label="No grade yet">—</span>
						<span class="muted type-body-sm">No grade yet</span>
					{/if}
				</div>

				<div class="badges">
					{#if course.missing_count > 0}
						<span class="badge badge-error">{course.missing_count} missing</span>
					{/if}
					{#if course.upcoming_count > 0}
						<span class="badge">{course.upcoming_count} upcoming</span>
					{/if}
					{#if course.google_classroom_url}
						<a
							class="link classroom-link"
							href={course.google_classroom_url}
							target="_blank"
							rel="noopener noreferrer"
						>
							Open in Classroom<span class="sr-only"> (opens in a new tab)</span>
						</a>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		margin-bottom: var(--space-md);
	}

	.sync-note {
		margin: 0;
	}

	.sync-note:not(:empty) {
		margin-bottom: var(--space-md);
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-md);
		margin-bottom: var(--space-lg);
	}

	.search {
		flex: 1 1 240px;
		max-width: 420px;
	}

	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		gap: var(--space-md);
	}

	.course {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-lg) var(--space-lg) var(--space-md);
		background-color: var(--color-surface-container-lowest);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		overflow: hidden;
		transition: border-color var(--duration-state) var(--ease-state);
	}

	.course:hover {
		border-color: var(--color-outline);
	}

	.course:focus-within {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.marker {
		position: absolute;
		inset: 0 0 auto 0;
		height: 4px;
		background-color: var(--accent);
	}

	.course-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.course-name {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	/* The title link stretches over the whole card; the Classroom link sits above it. */
	.course-link {
		color: inherit;
		text-decoration: none;
	}

	.course-link::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	.course-link:focus-visible {
		outline: none;
	}

	.meta {
		margin: 0;
	}

	.readout {
		display: flex;
		align-items: baseline;
		gap: var(--space-sm);
		margin-top: var(--space-xs);
	}

	.grade {
		font-family: var(--font-display);
		font-size: 32px;
		font-weight: 700;
		line-height: 40px;
		letter-spacing: -0.25px;
	}

	.grade.none {
		color: var(--color-on-surface-variant);
	}

	.mark {
		font-family: var(--font-display);
		font-size: 18px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		min-height: 24px;
	}

	.classroom-link {
		position: relative;
		z-index: 1;
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		margin-left: auto;
		font-size: 13px;
	}
</style>
