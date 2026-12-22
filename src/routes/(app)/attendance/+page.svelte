<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import Select from '$lib/components/Select.svelte';
	import { getAttendance, type AttendanceResponse } from '$lib/api/studentvue';
	import { readLastUser } from '$lib/auth/lastUser';
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { redirectIfUnauthorized, userError } from '$lib/auth/guard';
	import { resolveClassColorVar, resolveClassColorVarByName } from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { formatDate, formatPercent } from '$lib/format';
	import {
		getCachedAttendanceForTerm,
		readAttendanceCache,
		writeAttendanceCache
	} from '$lib/attendance/cache';
	import {
		aggregateAttendanceByClass,
		classifyAttendanceMark,
		formatAttendanceMarkLabel,
		groupAttendanceByDay,
		summarizeAttendanceDay,
		summarizeTardyBreakdown
	} from '$lib/attendance/helpers';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { restoreScrollOnBack } from '$lib/navigation/restore';

	const userId = $derived(authStore.user?.id ?? '');
	const persistent = $derived(authStore.persistent);

	const lastUser = authStore.user ? null : readLastUser();
	const initialUserId = authStore.user?.id ?? lastUser?.userId ?? '';
	const initialPersistent = authStore.user ? authStore.persistent : (lastUser?.persistent ?? false);
	const initialCache = initialUserId ? readAttendanceCache(initialUserId, initialPersistent) : null;
	const initialData = getCachedAttendanceForTerm(initialCache, null);

	let data = $state<AttendanceResponse | null>(initialData);
	let cachedAt = $state<number | null>(initialData ? (initialCache?.cachedAt ?? null) : null);
	let loading = $state(initialData === null);
	let refreshing = $state(false);
	let loadError = $state<string | null>(null);
	let termChoice = $state<string | null>(initialData?.active_term ?? null);
	let openDays = $state<Record<string, boolean>>({});
	let hydratedForUser = '';
	let token = 0;

	const syncedIso = $derived(cachedAt !== null ? new Date(cachedAt).toISOString() : null);

	async function load(term: string | null) {
		const mine = ++token;
		const cache = userId ? readAttendanceCache(userId, persistent) : null;
		const cachedForTerm = term !== null ? getCachedAttendanceForTerm(cache, term) : null;
		if (cachedForTerm) {
			if (cachedForTerm.active_term !== data?.active_term) openDays = {};
			data = cachedForTerm;
			termChoice = cachedForTerm.active_term;
			cachedAt = cache?.cachedAt ?? cachedAt;
		}
		const hasShown = data !== null && (term === null || cachedForTerm !== null);
		if (hasShown) refreshing = true;
		else loading = true;
		loadError = null;
		try {
			const res = await getAttendance(term);
			if (mine !== token) return;
			if (res.active_term !== data?.active_term) openDays = {};
			const now = Date.now();
			data = res;
			termChoice = res.active_term;
			cachedAt = now;
			if (userId) {
				writeAttendanceCache(userId, persistent, res, {
					isDefaultTerm: term === null,
					now
				});
			}
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			if (data) {
				uiStore.showStaleToast("Couldn't refresh attendance — showing saved copy.");
				return;
			}
			loadError = userError(err, "Couldn't load attendance. Try again.");
		} finally {
			if (mine === token) {
				loading = false;
				refreshing = false;
			}
		}
	}

	async function handleSync() {
		if (refreshing || loading || studentVueStore.syncing) return;
		const prevVer = studentVueStore.syncVersion;
		await studentVueStore.manualSync();
		// If manualSync was on cooldown (didn't bump syncVersion), still refresh attendance from vault.
		if (studentVueStore.syncVersion === prevVer) {
			await load(termChoice);
		}
	}

	let lastSyncVersion = studentVueStore.syncVersion;
	$effect(() => {
		const ver = studentVueStore.syncVersion;
		if (ver !== lastSyncVersion) {
			lastSyncVersion = ver;
			untrack(() => void load(termChoice));
		}
	});

	$effect(() => {
		const id = userId;
		if (!id) return;
		if (id === hydratedForUser) return;
		hydratedForUser = id;
		const cache = readAttendanceCache(id, persistent);
		const cached = getCachedAttendanceForTerm(cache, null);
		if (cached) {
			data = cached;
			termChoice = cached.active_term;
			cachedAt = cache?.cachedAt ?? null;
			loading = false;
		}
		void load(null);
	});

	$effect(() => {
		uiStore.pageFooter = {
			note: '',
			syncedAt: syncedIso,
			syncing: refreshing || loading || studentVueStore.syncing,
			onSync: () => void handleSync()
		};
	});

	onDestroy(() => {
		token += 1;
		uiStore.pageFooter = null;
	});

	$effect(() => {
		if (!data) return;
		restoreScrollOnBack('/attendance');
	});

	const hasData = $derived(
		data !== null &&
			(data.records.length > 0 ||
				data.by_class.length > 0 ||
				data.summary.absences > 0 ||
				data.summary.tardies > 0 ||
				(data.summary.days_present ?? 0) > 0)
	);

	const dayGroups = $derived(data ? groupAttendanceByDay(data.records) : []);
	const tardyBreakdown = $derived(data ? summarizeTardyBreakdown(data.records) : { excused: 0, unexcused: 0 });
	const byClassRows = $derived(
		data
			? aggregateAttendanceByClass(data.by_class, data.records, studentVueStore.courses)
			: []
	);
</script>

<svelte:head>
	<title>Attendance — Raven</title>
</svelte:head>

<div class="att-page">
	{#if data && data.terms.length > 1}
		<div class="toolbar">
			<Select
				id="term"
				ariaLabel="Term"
				class="term-select"
				value={termChoice ?? ''}
				options={data.terms.map((t) => ({ value: t, label: t }))}
				disabled={loading}
				onchange={(v) => load(v)}
			/>
		</div>
	{/if}

	{#if loadError}
		<div class="card stack">
			<div class="alert-error" role="alert">{loadError}</div>
			<div><button type="button" class="btn btn-secondary" onclick={() => load(termChoice)}>Try again</button></div>
		</div>
	{:else if loading && !data}
		<div class="att-skeleton" aria-label="Loading attendance">
			<div class="summary">
				<Skeleton variant="card" count={1} label="Loading attendance summary" />
				<Skeleton variant="card" count={1} label="Loading tardies" />
				<Skeleton variant="card" count={1} label="Loading attendance rate" />
			</div>
			<div class="columns">
				<Skeleton variant="row" count={5} label="Loading attendance records" />
				<Skeleton variant="table" count={4} label="Loading attendance by class" />
			</div>
		</div>
	{:else if data && !hasData}
		<div class="empty-block">
			<EmptyState
				message="No attendance records yet."
				detail={studentVueStore.syncing
					? 'Syncing your attendance from StudentVUE…'
					: studentVueStore.lastSyncedAt
						? 'Nothing to show for this term.'
						: 'Attendance appears here after your first StudentVUE sync.'}
			/>
		</div>
	{:else if data}
		<ul class="summary" aria-label="Attendance summary">
			<li class="card stat">
				<span class="stat-label">Absences</span>
				<span class="stat-value tabular-nums">{data.summary.absences}</span>
				<span class="stat-sub stat-split tabular-nums">
					<span class="stat-part">{data.summary.excused_absences} excused</span>
					<span class="stat-sep" aria-hidden="true">·</span>
					<span class="stat-part">{data.summary.unexcused_absences} unexcused</span>
				</span>
			</li>
			<li class="card stat">
				<span class="stat-label">Tardies</span>
				<span class="stat-value tabular-nums">{data.summary.tardies}</span>
				{#if data.summary.tardies > 0 || tardyBreakdown.excused > 0 || tardyBreakdown.unexcused > 0}
					<span class="stat-sub stat-split tabular-nums">
						<span class="stat-part">{tardyBreakdown.excused} excused</span>
						<span class="stat-sep" aria-hidden="true">·</span>
						<span class="stat-part">{tardyBreakdown.unexcused} unexcused</span>
					</span>
				{/if}
			</li>
			{#if data.summary.attendance_rate !== null}
				<li class="card stat">
					<span class="stat-label">Present</span>
					<span class="stat-value tabular-nums">{formatPercent(data.summary.attendance_rate, 1)}</span>
					{#if data.summary.classes_present != null && data.summary.classes_total != null}
						<span class="stat-sub tabular-nums">{data.summary.classes_present} of {data.summary.classes_total} classes</span>
					{/if}
				</li>
			{:else if data.summary.days_present !== null}
				<li class="card stat">
					<span class="stat-label">Days present</span>
					<span class="stat-value tabular-nums">{data.summary.days_present}</span>
				</li>
			{/if}
		</ul>

		<div class="columns">
			<section class="card list-card" aria-labelledby="records-h">
				<header class="list-head">
					<h2 id="records-h" class="type-subtitle">Recent records</h2>
				</header>
				{#if data.records.length === 0}
					<p class="list-empty type-body-sm muted">No records for this term.</p>
				{:else}
					<ul class="records">
						{#each dayGroups as day (day.date)}
							{#if day.collapsible}
								{@const expanded = !!openDays[day.date]}
								{@const panelId = `day-${day.date}`}
								<li class="day">
									<button
										type="button"
										class="day-toggle"
										aria-expanded={expanded}
										aria-controls={panelId}
										onclick={() => (openDays[day.date] = !expanded)}
									>
										<span class="day-date tabular-nums">{formatDate(day.date, true)}</span>
										<span class="day-count type-label-md muted">
											{summarizeAttendanceDay(day)}
										</span>
										<span class="day-chevron-slot" aria-hidden="true">
											<svg class="day-chevron" class:open={expanded} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false">
												<path d="M6 9l6 6 6-6" />
											</svg>
										</span>
									</button>
									<div class="day-panel" class:open={expanded} id={panelId} inert={!expanded || undefined}>
										<ul class="day-records">
											{#each day.records as r (r.id)}
												{@const kind = classifyAttendanceMark(r.code, r.reason)}
												{@const mark = formatAttendanceMarkLabel(r.code, r.reason)}
												<li class="day-record">
													<div class="record-info">
														<span class="record-course">
															{#if r.course_name}
																<span
																	class="class-dot"
																	style:background-color={resolveClassColorVarByName(r.course_name, studentVueStore.courses, privacyStore.classColors)}
																	aria-hidden="true"
																></span>
															{/if}
															<span>{r.period ? `Period ${r.period} · ` : ''}{r.course_name ?? 'All periods'}</span>
														</span>
														{#if r.reason}
															<span class="record-reason">{r.reason}</span>
														{/if}
													</div>
													<span
														class={[
															'att-pill',
															kind === 'unverified' && 'att-pill-unexcused',
															kind === 'excused_absence' && 'att-pill-excused'
														]}
														title={mark.title}
													>{mark.label}</span>
												</li>
											{/each}
										</ul>
									</div>
								</li>
							{:else}
								{@const r = day.records[0]}
								{@const kind = classifyAttendanceMark(r.code, r.reason)}
								{@const mark = formatAttendanceMarkLabel(r.code, r.reason)}
								<li class="day record">
									<div class="record-body">
										<span class="record-date tabular-nums">{formatDate(r.date, true)}</span>
										<div class="record-info">
											<span class="record-course">
												{#if r.course_name}
													<span
														class="class-dot"
														style:background-color={resolveClassColorVarByName(r.course_name, studentVueStore.courses, privacyStore.classColors)}
														aria-hidden="true"
													></span>
												{/if}
												<span>{r.period ? `Period ${r.period} · ` : ''}{r.course_name ?? 'All periods'}</span>
											</span>
											{#if r.reason}
												<span class="record-reason">{r.reason}</span>
											{/if}
										</div>
									</div>
									<span
										class={[
											'att-pill',
											kind === 'unverified' && 'att-pill-unexcused',
											kind === 'excused_absence' && 'att-pill-excused'
										]}
										title={mark.title}
									>{mark.label}</span>
								</li>
							{/if}
						{/each}
					</ul>
				{/if}
			</section>

			<section class="card by-class-card" aria-labelledby="class-h">
				<h2 id="class-h" class="type-subtitle">By class</h2>
				{#if byClassRows.length === 0}
					<p class="type-body-sm muted">No class breakdown for this term.</p>
				{:else}
					<ul class="by-class">
						{#each byClassRows as c (c.courseName + (c.period ?? ''))}
							<li class="by-class-row">
								<span class="by-class-name">
									<span
										class="class-dot"
										style:background-color={c.courseId
											? resolveClassColorVar(c.courseId, c.courseName, privacyStore.classColors)
											: resolveClassColorVarByName(c.courseName, studentVueStore.courses, privacyStore.classColors)}
										aria-hidden="true"
									></span>
									<span>{c.courseName}</span>
								</span>
								<span class="type-label-md muted tabular-nums by-class-counts">
									{#if c.absences > 0 || c.tardies > 0}
										{[
											c.absences > 0 ? `${c.absences} abs` : null,
											c.tardies > 0 ? `${c.tardies} tardy` : null
										]
											.filter(Boolean)
											.join(' · ')}
									{:else}
										0 absences
									{/if}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>
	{/if}
</div>

<style>
	.att-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.att-skeleton {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.toolbar :global(.term-select) {
		width: auto;
		--select-height: 36px;
		min-height: 36px;
		font-size: 13px;
		font-weight: 500;
	}

	@media (pointer: coarse) {
		.toolbar :global(.term-select) {
			--select-height: 44px;
			min-height: 44px;
			font-size: 16px;
		}
	}

	.empty-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md) 0;
	}

	.summary {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: var(--space-sm);
	}

	.stat {
		container-type: inline-size;
		padding: 10px 12px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.stat-label {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.stat-value {
		font-family: var(--font-display);
		font-size: 22px;
		font-weight: 700;
		line-height: 28px;
		letter-spacing: -0.25px;
	}

	.stat-sub {
		display: block;
		font-size: 11px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
	}

	.stat-split {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.stat-part {
		white-space: nowrap;
	}

	.stat-sep {
		display: none;
	}

	@container (min-width: 175px) {
		.stat-split {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: baseline;
			gap: 0 5px;
		}

		.stat-sep {
			display: inline;
		}
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-md);
		align-items: start;
	}

	.list-card {
		padding: 0;
		overflow: hidden;
	}

	.list-head {
		padding: 12px 16px;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.list-head h2,
	.by-class-card h2 {
		margin: 0;
	}

	.list-empty {
		margin: 0;
		padding: 16px;
	}

	.records {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.day {
		border-top: 1px solid var(--color-outline-variant);
	}

	.day:first-child {
		border-top: none;
	}

	.day-toggle {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		width: 100%;
		min-height: 44px;
		padding: 8px 16px;
		border: none;
		background: transparent;
		color: var(--color-on-surface);
		font: inherit;
		text-align: left;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}

	.day-toggle:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.day-toggle:hover {
			background-color: var(--color-surface-container-high);
		}
	}

	.day-date {
		flex-shrink: 0;
		white-space: nowrap;
		font-size: 13px;
		font-weight: 500;
		color: var(--color-on-surface);
	}

	.day-count {
		flex: 1 1 auto;
		min-width: 0;
		font-size: 12px;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}

	.day-chevron-slot {
		margin-left: auto;
		width: 24px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.day-chevron {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
		transition: transform var(--duration-state) var(--ease-state);
	}

	.day-chevron.open {
		transform: rotate(180deg);
	}

	.day-panel {
		display: grid;
		grid-template-rows: 0fr;
		transition: grid-template-rows var(--duration-state) var(--ease-state);
	}

	.day-panel.open {
		grid-template-rows: 1fr;
	}

	.day-records {
		list-style: none;
		margin: 0;
		padding: 0;
		min-height: 0;
		overflow: hidden;
	}

	.day-record {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: 8px 16px 8px 32px;
	}

	@media (prefers-reduced-motion: reduce) {
		.day-panel,
		.day-chevron {
			transition: none;
		}
	}

	.record {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: 12px 16px;
		border-top: 1px solid var(--color-outline-variant);
	}

	.record:first-child {
		border-top: none;
	}

	.record-body {
		display: flex;
		flex: 1;
		flex-direction: row;
		align-items: flex-start;
		gap: var(--space-sm);
		min-width: 0;
	}

	.record-date {
		width: 76px;
		flex-shrink: 0;
		padding-top: 2px;
		font-size: 11px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.record-info {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.record-course {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 14px;
		color: var(--color-on-surface);
	}

	.record-reason {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.att-pill {
		min-width: 52px;
		padding: 2px 9px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		color: var(--color-on-surface-variant);
		font-size: 11px;
		font-weight: 600;
		text-align: center;
		white-space: nowrap;
		flex-shrink: 0;
	}

	.att-pill-excused {
		border-color: var(--color-outline);
		color: var(--color-on-surface);
	}

	.att-pill-unexcused {
		background-color: var(--color-error-container);
		border-color: var(--color-error);
		color: var(--color-on-error-container);
	}

	@media (max-width: 479px) {
		.record {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-areas:
				'date pill'
				'info info';
			align-items: center;
			gap: var(--space-xs) var(--space-sm);
		}

		.record-body {
			display: contents;
		}

		.record-date {
			grid-area: date;
			width: auto;
			padding-top: 0;
			font-size: 12px;
		}

		.record-info {
			grid-area: info;
		}

		.record .att-pill {
			grid-area: pill;
			justify-self: end;
		}
	}

	.by-class-card {
		padding: 16px;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.by-class {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.by-class-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		font-size: 13px;
	}

	.by-class-name {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.by-class-name > span:last-child {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.by-class-counts {
		font-size: 12px;
		white-space: nowrap;
		flex-shrink: 0;
	}

	@media (min-width: 768px) {
		.att-page,
		.att-skeleton {
			gap: var(--space-lg);
		}

		.summary {
			gap: var(--space-md);
		}

		.stat {
			padding: 20px;
			gap: 4px;
		}

		.stat-value {
			font-size: 24px;
			line-height: 32px;
		}

		.stat-sub {
			font-size: 12px;
		}

		.list-head,
		.record {
			padding: 14px 20px;
		}

		.day-toggle {
			padding-inline: 20px;
		}

		.day-record {
			padding-inline: 36px 20px;
		}

		.record-body {
			align-items: center;
			gap: var(--space-md);
		}

		.record-date {
			width: 96px;
			padding-top: 0;
			font-size: 12px;
		}

		.att-pill {
			font-size: 12px;
		}

		.by-class-card {
			padding: 20px;
		}
	}

	@media (min-width: 960px) {
		.columns {
			grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
			gap: var(--space-lg);
		}
	}
</style>
