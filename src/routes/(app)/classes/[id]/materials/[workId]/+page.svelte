<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/client';
	import {
		getClasswork,
		type ClassworkResponse,
		type GcClassworkItemWithPartial
	} from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { classworkKey } from '$lib/classroom/cache';
	import {
		describeLinkPreview,
		extractUrlsFromText,
		tokenizeTextWithLinks,
		type LinkPreview
	} from '$lib/classroom/linkPreview';
	import LinkPreviewCard from '$lib/components/classroom/LinkPreviewCard.svelte';
	import MaterialsList from '$lib/components/classroom/MaterialsList.svelte';
	import { safeHttpUrl } from '$lib/components/classroom/helpers';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { formatDateTime } from '$lib/format';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { itemTitleTransitionName, resolveClassColorVar } from '$lib/styles/classColors';

	const courseId = $derived(page.params.id ?? '');
	const workId = $derived(page.params.workId ?? '');

	let data = $state<ClassworkResponse | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notFound = $state(false);
	let token = 0;

	const item = $derived<GcClassworkItemWithPartial | null>(
		data?.items.find((i) => i.id === workId) ?? null
	);
	const topicName = $derived.by(() => {
		if (!item?.topic_id || !data) return null;
		return data.topics.find((t) => t.topic_id === item.topic_id)?.name ?? null;
	});
	const title = $derived(item?.partial?.title_override || item?.title || '');
	const description = $derived(item?.partial?.description || item?.description || '');
	const classroomLink = $derived(safeHttpUrl(item?.alternate_link));
	const stamp = $derived(item?.created_at ?? item?.updated_at ?? null);
	const materials = $derived([
		...(item?.materials ?? []),
		...(item?.partial?.added_links ?? []).map((l) => ({
			title: l.title,
			url: l.url,
			material_type: 'link'
		}))
	]);

	const home = $derived.by(() => {
		const courses = studentVueStore.courses;
		const row = courses.find((c) => c.id === courseId);
		const paired =
			row?.source === 'gc'
				? courses.find((c) => c.source === 'sv' && row.linked_course_ids?.includes(c.id))
				: undefined;
		return paired ?? row ?? null;
	});
	const backHref = $derived(`/classes/${encodeURIComponent(home?.id ?? courseId)}?tab=classwork`);
	const accentVar = $derived(
		home ? resolveClassColorVar(home.id, home.name, privacyStore.classColors) : null
	);

	const tokens = $derived(description ? tokenizeTextWithLinks(description) : []);
	const inlinePreviews = $derived.by<LinkPreview[]>(() => {
		if (!description) return [];
		const excluded = new Set<string>();
		if (classroomLink) excluded.add(classroomLink);
		for (const m of materials) {
			const href = safeHttpUrl(m.url);
			if (href) excluded.add(href);
		}
		const out: LinkPreview[] = [];
		for (const url of extractUrlsFromText(description)) {
			if (excluded.has(url)) continue;
			const preview = describeLinkPreview(url);
			if (preview) out.push(preview);
		}
		return out;
	});

	async function load(c: string, w: string) {
		const mine = ++token;
		error = null;
		notFound = false;
		const key = classworkKey(c);
		const cached = classroomStore.cached<ClassworkResponse>(key);
		if (cached) {
			data = cached.value;
			const hit = cached.value.items.some((i) => i.id === w);
			if (hit && !cached.stale) {
				loading = false;
				return;
			}
			loading = !hit;
		} else {
			data = null;
			loading = true;
		}
		try {
			const res = await classroomStore.fetch(key, () => getClasswork(c));
			if (mine !== token) return;
			data = res;
			if (!res.items.some((i) => i.id === w)) {
				notFound = true;
			}
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			if (data && data.items.some((i) => i.id === w)) {
				uiStore.showStaleToast("Couldn't refresh material — showing saved copy.");
				return;
			}
			if (err instanceof ApiError && err.status === 404) notFound = true;
			else error = errorMessage(err, 'Could not load this material.');
		} finally {
			if (mine === token) loading = false;
		}
	}

	$effect(() => {
		const c = courseId;
		const w = workId;
		if (!c || !w) return;
		void classroomStore.syncVersion;
		untrack(() => void load(c, w));
	});

	$effect(() => {
		if (title) {
			uiStore.crumbLeaf = title;
		}
		return () => {
			uiStore.crumbLeaf = null;
		};
	});
</script>

<svelte:head>
	<title>{title ? `${title} · Raven` : 'Material · Raven'}</title>
</svelte:head>

<div class="page">
	{#if loading && !item}
		<Skeleton variant="card" count={2} label="Loading material" />
	{:else if error}
		<div role="alert">
			<EmptyState
				offline
				message="Material isn't available right now"
				detail={error}
				actionLabel="Try again"
				onAction={() => load(courseId, workId)}
			/>
		</div>
	{:else if notFound || !item}
		<EmptyState
			message="Material not found"
			detail="It may have been removed in Google Classroom."
			actionLabel="Back to classwork"
			onAction={() => void goto(backHref)}
		/>
	{:else}
		<header class="head">
			<div class="head-top">
				<span class="type-icon-lg" aria-hidden="true">
					<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
						<path d="M6 4h11a1 1 0 0 1 1 1v15l-6-3-6 3V5a1 1 0 0 1 1-1Z" />
					</svg>
				</span>
				<div class="head-text">
					<h1 class="title" style:view-transition-name={itemTitleTransitionName('material', workId)}>{title}</h1>
					<p class="meta">
						{#if home}
							<span class="class-chip">
								{#if accentVar}
									<span class="class-dot" style:background-color={accentVar} aria-hidden="true"></span>
								{/if}
								<span>{home.name}</span>
							</span>
						{/if}
						{#if topicName}
							<span>· {topicName}</span>
						{/if}
						{#if stamp}
							<span class="tabular-nums">
								· Posted <time datetime={stamp}>{formatDateTime(stamp)}</time>
							</span>
						{/if}
						{#if item.updated_at && item.created_at && item.updated_at !== item.created_at}
							<span class="tabular-nums">· edited {formatDateTime(item.updated_at)}</span>
						{/if}
					</p>
				</div>
			</div>

			{#if classroomLink}
				<div class="head-actions">
					<a
						class="btn btn-secondary"
						href={classroomLink}
						target="_blank"
						rel="noopener noreferrer"
					>
						Open in Classroom <span aria-hidden="true">↗</span>
						<span class="sr-only"> (opens in new tab)</span>
					</a>
				</div>
			{/if}
		</header>

		{#if description}
			<section class="card desc-card" aria-label="Description">
				<p class="description type-body">
					{#each tokens as tok, i (i)}
						{#if tok.type === 'link'}
							<a href={tok.href} class="inline-link" target="_blank" rel="noopener noreferrer">{tok.value}<span class="sr-only"> (opens in a new tab)</span></a>
						{:else}
							{tok.value}
						{/if}
					{/each}
				</p>
				{#if inlinePreviews.length > 0}
					<ul class="link-previews" aria-label="Links in description">
						{#each inlinePreviews as preview (preview.href)}
							<li><LinkPreviewCard {preview} /></li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		{#if materials.length > 0}
			<section class="attachments" aria-labelledby="material-attachments-h">
				<h2 id="material-attachments-h" class="section-heading">Attachments</h2>
				<MaterialsList {materials} label="Attached materials" />
			</section>
		{:else if !description}
			<EmptyState message="No description or attachments" />
		{/if}
	{/if}
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		max-width: 960px;
		width: 100%;
	}

	.head {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding-bottom: var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	@media (min-width: 640px) {
		.head {
			flex-direction: row;
			align-items: flex-start;
			justify-content: space-between;
		}
	}

	.head-top {
		display: flex;
		align-items: flex-start;
		gap: var(--space-md);
		min-width: 0;
	}

	.type-icon-lg {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		min-height: 44px;
		flex-shrink: 0;
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container);
		color: var(--color-on-surface-variant);
	}

	.head-text {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.title {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(22px, 3vw, 28px);
		font-weight: 700;
		line-height: 1.2;
		color: var(--color-on-surface);
		text-wrap: balance;
		overflow-wrap: anywhere;
	}

	.meta {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs);
		font-size: 13px;
		line-height: 1.4;
		color: var(--color-on-surface-variant);
	}

	.class-chip {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
	}

	.class-dot {
		width: 8px;
		min-height: 8px;
		border-radius: var(--radius-full);
		flex-shrink: 0;
	}

	.head-actions {
		display: flex;
		flex-shrink: 0;
	}

	.desc-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.description {
		margin: 0;
		max-width: 65ch;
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

	.attachments {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.section-heading {
		margin: 0;
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 600;
		color: var(--color-on-surface);
	}
</style>
