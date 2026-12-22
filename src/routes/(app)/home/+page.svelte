<script lang="ts">
	import { onMount } from 'svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { todayStore } from '$lib/stores/today.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { notificationsStore } from '$lib/stores/notifications.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import type { DuePatternMatchHint } from '$lib/api/ignores';
	import {
		formatIgnoreSimilarToast,
		isIgnorableDueItem,
		resolveSuggestedModeForHint
	} from '$lib/due/ignored';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ChangedTodayRow from '$lib/components/today/ChangedTodayRow.svelte';
	import FlexTimeCard from '$lib/components/today/FlexTimeCard.svelte';
	import {
		dayPageHeading,
		missingLabel,
		projectTodayForDate,
		todaySyncedAt
	} from '$lib/components/today/helpers';
	import { voteTestWithUndo } from '$lib/components/today/testChip';
	import { toSchoolDateKey } from '$lib/components/today/weekAhead';
	import TodayDueList from '$lib/components/today/TodayDueList.svelte';
	import WeekAhead from '$lib/components/today/WeekAhead.svelte';

	const selectedDateKey = $derived(todayStore.selectedDateKey);

	$effect(() => {
		ignoredDueStore.syncUser(authStore.user?.id ?? null);
	});

	let nowMs = $state(Date.now());

	onMount(() => {
		void todayStore.load();
		void notificationsStore.load();

		const updateNow = () => {
			nowMs = Date.now();
		};
		const intervalId = window.setInterval(updateNow, 60_000);
		const onVisibilityChange = () => {
			if (document.visibilityState === 'visible') {
				updateNow();
			}
		};
		document.addEventListener('visibilitychange', onVisibilityChange);

		return () => {
			window.clearInterval(intervalId);
			document.removeEventListener('visibilitychange', onVisibilityChange);
		};
	});

	const todayDateKey = $derived(
		toSchoolDateKey(new Date(Math.max(nowMs, todayStore.fetchedAt ?? 0)).toISOString()) ?? ''
	);
	const data = $derived(todayStore.data);
	const notATestSet = $derived(todayStore.notATestSet);

	/** Day shown (`YYYY-MM-DD`); changing it swaps the content with a short fade, no movement. */
	const activeDateKey = $derived(selectedDateKey ?? todayDateKey);
	let prevDateKey: string | null = null;
	let dayChanged = $state(false);

	$effect.pre(() => {
		const key = activeDateKey;
		if (!key) return;
		if (prevDateKey !== null && prevDateKey !== key) dayChanged = true;
		prevDateKey = key;
	});
	const loadError = $derived(todayStore.error);

	const visibleDueItems = $derived(
		data
			? data.due_items.filter(
					(item) => !(isIgnorableDueItem(item) && ignoredDueStore.isIgnored(item.id))
				)
			: []
	);
	const projected = $derived(
		projectTodayForDate(visibleDueItems, selectedDateKey, todayDateKey, notATestSet, nowMs)
	);
	const todayProjection = $derived(
		projected.isToday
			? projected
			: projectTodayForDate(visibleDueItems, null, todayDateKey, notATestSet, nowMs)
	);
	const earlierMissingCount = $derived((data?.missing_items.length ?? 0) + todayProjection.earlierOverdueCount);
	const missing = $derived(missingLabel(earlierMissingCount));
	const gcError = $derived(data?.sources_status?.classroom === 'error');
	const svError = $derived(data?.sources_status?.studentvue === 'error');
	const partialError = $derived(gcError || svError);
	const partialMessage = $derived(
		gcError && svError
			? "Google Classroom and StudentVUE didn't load."
			: gcError
				? "Google Classroom didn't load. Showing StudentVUE only."
				: "StudentVUE didn't load. Showing Google Classroom only."
	);

	/** When the sources last synced (the older of StudentVUE's and Classroom's), not when Today was fetched. */
	const sourcesSyncedAt = $derived(
		todaySyncedAt(
			{
				connected:
					studentVueStore.lastSyncedAt !== null ||
					authStore.user?.verified_via === 'studentvue' ||
					studentVueStore.courses.some((c) => c.source === 'sv'),
				syncedAt: studentVueStore.lastSyncedAt
			},
			{ connected: classroomStore.connected, syncedAt: classroomStore.lastSyncedAt }
		)
	);

	$effect(() => {
		uiStore.pageFooter = {
			note: '',
			syncedAt: sourcesSyncedAt,
			syncing: todayStore.loading || studentVueStore.syncing || classroomStore.syncing,
			onSync: () => void todayStore.fullSync()
		};
		return () => (uiStore.pageFooter = null);
	});

	function handleSelectDay(dateKey: string) {
		if (dateKey === todayDateKey || dateKey === selectedDateKey) {
			todayStore.setSelectedDate(null);
		} else {
			todayStore.setSelectedDate(dateKey);
		}
	}

	function handleIgnore(item: {
		id: string;
		course_id: string;
		pattern_match?: DuePatternMatchHint | null;
	}) {
		const hint = item.pattern_match;
		const ruleCourseId = hint?.course_id ?? item.course_id;
		const patternSig = hint?.pattern_sig ?? null;
		void ignoredDueStore.ignoreItem({
			id: item.id,
			course_id: ruleCourseId,
			pattern_sig: patternSig
		});

		if (hint && !ignoredDueStore.hasRuleForPattern(hint.course_id, hint.pattern_sig)) {
			const copy = formatIgnoreSimilarToast(hint);
			uiStore.showToast({
				message: copy.message,
				secondaryLabel: copy.actionLabel,
				onSecondary: () => {
					const mode = resolveSuggestedModeForHint(hint, data?.suggested_patterns);
					void ignoredDueStore.savePatternRule(
						hint.course_id,
						hint.pattern_sig,
						mode,
						hint.display_label
					);
				},
				undoLabel: 'Undo',
				onUndo: () => {
					void ignoredDueStore.restoreItem({
						id: item.id,
						course_id: ruleCourseId,
						pattern_sig: patternSig
					});
				}
			});
		} else {
			uiStore.showToast({
				message: 'Ignored assignment.',
				undoLabel: 'Undo',
				onUndo: () => {
					void ignoredDueStore.restoreItem({
						id: item.id,
						course_id: ruleCourseId,
						pattern_sig: patternSig
					});
				}
			});
		}
	}

	/** Tapping a Test chip records the vote at once; the toast offers Undo. */
	function handleTestVote(item: { id: string }, vote: -1 | 1) {
		void voteTestWithUndo(
			{
				voteTest: (id, v) => todayStore.voteTest(id, v),
				undoNotATest: (id) => todayStore.undoNotATest(id),
				showToast: (options) => uiStore.showToast(options),
				dismissToast: (id) => uiStore.dismissToast(id)
			},
			item.id,
			vote
		);
	}

	function retry() {
		void todayStore.load(true);
	}
</script>

<svelte:head>
	<title>{projected.heading} — Raven</title>
</svelte:head>

<div class="today">
	<header class="today-header">
		<div class="header-row">
			{#key activeDateKey}
				<h1 class="day-heading" class:fade={dayChanged}>
					{dayPageHeading(projected, todayDateKey)}
				</h1>
			{/key}
			{#if !projected.isToday}
				<button
					type="button"
					class="btn btn-ghost btn-sm back-today-btn"
					onclick={() => todayStore.setSelectedDate(null)}
				>
					Back to Today
				</button>
			{/if}
		</div>
	</header>

	{#if !data && !loadError}
		<Skeleton variant="row" count={4} label="Loading Today" />
	{:else if !data}
		<EmptyState message={loadError ?? "Couldn't load Today."} actionLabel="Try again" onAction={retry} />
	{:else}
		<div class="today-grid">
			<div class="today-main">
				{#if partialError}
					<div class="inline-notice" role="alert">
						<p class="type-body-sm notice-text">{partialMessage}</p>
						<button type="button" class="btn btn-secondary btn-sm retry-btn" onclick={retry}>
							Try again
						</button>
					</div>
				{/if}

				{#key activeDateKey}
					<div class="day-content" class:fade={dayChanged}>
						{#if projected.isClear && !partialError}
							<EmptyState message={projected.summary} />
						{:else if !projected.isClear}
							<div class="summary type-body">
								<span class="summary-text">{projected.summary}</span>
								<a class="all" href="/classes/due" data-sveltekit-preload-data="hover" data-sveltekit-preload-code="viewport">See all due</a>
							</div>
							<TodayDueList
								groups={projected.groups}
								onIgnore={projected.isToday ? handleIgnore : undefined}
								notATestIds={notATestSet}
								testSignals={todayStore.data?.test_signals}
								onTestVote={handleTestVote}
							/>
						{/if}
					</div>
				{/key}

				{#if missing}
					<a class="missing type-body-sm" href={(data?.missing_items.length ?? 0) > 0 ? '/classes/due#missing' : '/classes/due'} data-sveltekit-preload-data="hover">{missing}</a>
				{/if}

				<ChangedTodayRow items={notificationsStore.items} />
			</div>

			<aside class="today-side" aria-label="FlexTime and week ahead">
				<FlexTimeCard
					flextime={data.flextime}
					mingaStatus={data.sources_status?.minga ?? 'ok'}
					onRetry={retry}
				/>
				<WeekAhead
					items={visibleDueItems}
					notATestIds={notATestSet}
					testSignals={todayStore.data?.test_signals}
					selectedDateKey={selectedDateKey}
					onSelectDay={handleSelectDay}
				/>
			</aside>
		</div>
	{/if}
</div>

<style>
	.today {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		width: 100%;
		min-width: 0;
	}

	.today-header {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.header-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
		min-height: 44px;
	}

	.back-today-btn {
		min-height: 44px;
		padding-inline: var(--space-sm);
	}

	.day-heading {
		margin: 0;
		font-family: var(--font-display);
		font-size: 28px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.015em;
	}

	.day-content {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	/* Frequent action: the new day fades in, no slide. */
	.fade {
		animation: day-fade 120ms var(--ease-enter) both;
	}

	@keyframes day-fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.fade {
			animation: none;
		}
	}

	.today-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-lg);
		align-items: start;
		min-width: 0;
	}

	@media (min-width: 900px) {
		.today-grid {
			grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr);
			gap: var(--space-xl);
		}
	}

	.today-main,
	.today-side {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	.inline-notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: var(--space-compact) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-left: 3px solid var(--color-error);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
	}

	.notice-text {
		margin: 0;
		color: var(--color-on-surface);
	}

	.retry-btn {
		min-height: 44px;
	}

	.summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-height: 48px;
		color: var(--color-on-surface);
		font-variant-numeric: tabular-nums;
	}

	.summary-text {
		min-width: 0;
	}

	.all {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		flex-shrink: 0;
		color: var(--color-primary);
		font-weight: 600;
		text-decoration: none;
		/* Keeps its full width; the summary wraps instead. */
		white-space: nowrap;
	}

	.all:hover {
		text-decoration: underline;
	}

	.missing {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		min-height: 48px;
		color: var(--color-primary);
		font-weight: 600;
		text-decoration: none;
	}

	.missing:hover {
		text-decoration: underline;
	}
</style>
