<script lang="ts">
	import { onMount } from 'svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { todayStore } from '$lib/stores/today.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import Modal from '$lib/components/Modal.svelte';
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
	import { missingLabel, projectTodayForDate } from '$lib/components/today/helpers';
	import type { DueItemLike } from '$lib/components/today/helpers';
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

	/** Day shown (`YYYY-MM-DD`); changing it replays the directional swipe. */
	const activeDateKey = $derived(selectedDateKey ?? todayDateKey);
	let prevDateKey: string | null = null;
	let dayDirection = $state<1 | -1>(1);
	let dayChanged = $state(false);

	$effect.pre(() => {
		const key = activeDateKey;
		if (!key) return;
		if (prevDateKey !== null && prevDateKey !== key) {
			dayDirection = key > prevDateKey ? 1 : -1;
			dayChanged = true;
		}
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

	$effect(() => {
		uiStore.pageFooter = {
			note: '',
			syncedAt: todayStore.fetchedAt ? new Date(todayStore.fetchedAt).toISOString() : null,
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

	let notATestItem = $state<DueItemLike | null>(null);
	let notATestModal = $state<{ close: () => void } | undefined>();

	const askSignal = $derived(
		notATestItem ? todayStore.data?.test_signals?.[notATestItem.id] : undefined
	);
	const askIsTest = $derived(askSignal?.modal_mode === 'ask_is_test');

	function confirmNotATest() {
		castVote(-1);
	}

	function castVote(vote: -1 | 1) {
		const item = notATestItem;
		if (!item) return;
		notATestModal?.close();
		const markPromise = todayStore.voteTest(item.id, vote);
		const toastId = uiStore.showToast({
			message: vote === 1 ? 'Marked as a test.' : 'Removed Test label.',
			undoLabel: 'Undo',
			onUndo: () => {
				void markPromise.then(
					() => void todayStore.undoNotATest(item.id).catch(() => {}),
					() => {}
				);
			}
		});
		void markPromise.catch(() => {
			uiStore.dismissToast(toastId);
		});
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
				<h1 class="day-heading" class:swipe={dayChanged} class:back={dayDirection < 0}>
					{projected.heading}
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
					<div class="day-content" class:swipe={dayChanged} class:back={dayDirection < 0}>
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
								onNotATestClick={(item) => (notATestItem = item)}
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

{#if notATestItem}
	<Modal
		bind:this={notATestModal}
		title={askIsTest ? 'Is this a test?' : 'Not a test?'}
		width="narrow"
		onClose={() => (notATestItem = null)}
	>
		<div class="nat-body">
			<p class="type-body nat-item">
				<strong>{notATestItem.title}</strong>
				<span class="type-body-sm nat-class">{notATestItem.class_name}</span>
			</p>
			{#if askIsTest}
				<p class="type-body">Does this count as a test or quiz?</p>
				<div class="nat-actions">
					<button type="button" class="btn btn-secondary" onclick={() => castVote(-1)}>No, not a test</button>
					<button type="button" class="btn btn-primary" onclick={() => castVote(1)}>Yes, it's a test</button>
				</div>
			{:else}
				<p class="type-body">
					This removes the Test label for you and helps improve test detection for other students.
				</p>
				<div class="nat-actions">
					<button type="button" class="btn btn-secondary" onclick={() => notATestModal?.close()}>Cancel</button>
					<button type="button" class="btn btn-primary" onclick={confirmNotATest}>Not a test</button>
				</div>
			{/if}
		</div>
	</Modal>
{/if}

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

	.swipe {
		animation: day-swipe var(--duration-enter) var(--ease-enter) both;
	}

	.swipe.back {
		animation-name: day-swipe-back;
	}

	@keyframes day-swipe {
		from {
			opacity: 0;
			transform: translateY(14px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@keyframes day-swipe-back {
		from {
			opacity: 0;
			transform: translateY(-14px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.swipe,
		.swipe.back {
			animation-name: day-fade;
		}
	}

	@keyframes day-fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	.nat-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.nat-item {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
	}

	.nat-class {
		color: var(--color-on-surface-variant);
	}

	.nat-body p {
		margin: 0;
	}

	.nat-actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-sm);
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
