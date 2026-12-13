<script lang="ts">
	import { untrack } from 'svelte';
	import { getAttendance, type AttendanceResponse } from '$lib/api/studentvue';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { resolveClassColorVar, resolveClassColorVarByName } from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { formatDate, formatPercent } from '$lib/format';
	import {
		aggregateAttendanceByClass,
		buildUnverifiedWatchList,
		classifyAttendanceMark
	} from '$lib/attendance/helpers';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { restoreScrollOnBack } from '$lib/navigation/restore';

	let data = $state<AttendanceResponse | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let termChoice = $state<string | null>(null);
	let token = 0;

	async function load(term: string | null) {
		const mine = ++token;
		loading = true;
		loadError = null;
		try {
			const res = await getAttendance(term);
			if (mine !== token) return;
			data = res;
			termChoice = res.active_term;
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			loadError = errorMessage(err, 'Could not load attendance.');
		} finally {
			if (mine === token) loading = false;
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
		void load(null);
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

	const unverifiedMarks = $derived(data ? buildUnverifiedWatchList(data.records) : []);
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
			<select
				id="term"
				aria-label="Term"
				class="select term-select"
				value={termChoice ?? ''}
				disabled={loading}
				onchange={(e) => load(e.currentTarget.value)}
			>
				{#each data.terms as t (t)}
					<option value={t}>{t}</option>
				{/each}
			</select>
		</div>
	{/if}

	{#if loadError}
		<div class="error-block">
			<div class="alert-error" role="alert">{loadError}</div>
			<div><button type="button" class="btn btn-secondary" onclick={() => load(termChoice)}>Try again</button></div>
		</div>
	{:else if loading && !data}
		<div class="att-skeleton" aria-label="Loading attendance">
			<div class="summary-strip">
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
		<ul class="summary-strip" aria-label="Attendance summary">
			<li class="stat">
				<span class="stat-label">Absences</span>
				<span class="stat-value tabular-nums">{data.summary.absences}</span>
				<span class="stat-sub tabular-nums">
					{data.summary.excused_absences} excused · {data.summary.unexcused_absences} unexcused
				</span>
			</li>
			<li class="stat">
				<span class="stat-label">Tardies</span>
				<span class="stat-value tabular-nums">{data.summary.tardies}</span>
			</li>
			{#if data.summary.attendance_rate !== null}
				<li class="stat">
					<span class="stat-label">Present</span>
					<span class="stat-value tabular-nums">{formatPercent(data.summary.attendance_rate, 1)}</span>
					{#if data.summary.days_present !== null}
						<span class="stat-sub tabular-nums">{data.summary.days_present} days</span>
					{/if}
				</li>
			{:else if data.summary.days_present !== null}
				<li class="stat">
					<span class="stat-label">Days present</span>
					<span class="stat-value tabular-nums">{data.summary.days_present}</span>
				</li>
			{/if}
		</ul>

		{#if unverifiedMarks.length > 0}
			<section class="watch-section" aria-labelledby="watch-h">
				<header class="section-head">
					<h2 id="watch-h" class="type-subtitle watch-title">
						<span class="watch-indicator" aria-hidden="true"></span>
						<span>Unverified marks to clear</span>
						<span class="watch-count tabular-nums">{unverifiedMarks.length}</span>
					</h2>
					<p class="watch-note">
						Contact your school's attendance office with a parent or guardian to clear unverified marks.
					</p>
				</header>
				<ul class="rows">
					{#each unverifiedMarks as r (r.id)}
						<li class="row">
							<span class="row-date tabular-nums">{formatDate(r.date, true)}</span>
							<div class="row-info">
								<span class="row-course">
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
									<span class="row-reason">{r.reason}</span>
								{/if}
							</div>
							<span class="mark-label mark-unverified">{r.code}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<div class="columns">
			<section class="att-section" aria-labelledby="records-h">
				<header class="section-head">
					<h2 id="records-h" class="type-subtitle">Recent records</h2>
				</header>
				{#if data.records.length === 0}
					<p class="section-empty type-body-sm muted">No records for this term.</p>
				{:else}
					<ul class="rows">
						{#each data.records as r (r.id)}
							{@const kind = classifyAttendanceMark(r.code, r.reason)}
							<li class="row">
								<span class="row-date tabular-nums">{formatDate(r.date, true)}</span>
								<div class="row-info">
									<span class="row-course">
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
										<span class="row-reason">{r.reason}</span>
									{/if}
								</div>
								<span class={['mark-label', kind === 'unverified' && 'mark-unverified']}>{r.code}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<section class="att-section" aria-labelledby="class-h">
				<header class="section-head">
					<h2 id="class-h" class="type-subtitle">By class</h2>
				</header>
				{#if byClassRows.length === 0}
					<p class="section-empty type-body-sm muted">No class breakdown for this term.</p>
				{:else}
					<div class="table-wrap">
						<table class="by-class-table">
							<thead>
								<tr>
									<th scope="col" class="col-class">Class</th>
									<th scope="col" class="col-num">Abs</th>
									<th scope="col" class="col-num">Tardy</th>
									<th scope="col" class="col-num">Unverified</th>
								</tr>
							</thead>
							<tbody>
								{#each byClassRows as c (c.courseName + (c.period ?? ''))}
									<tr>
										<td class="col-class">
											<span class="class-cell">
												<span
													class="class-dot"
													style:background-color={c.courseId
														? resolveClassColorVar(c.courseId, c.courseName, privacyStore.classColors)
														: resolveClassColorVarByName(c.courseName, studentVueStore.courses, privacyStore.classColors)}
													aria-hidden="true"
												></span>
												<span class="class-name">{c.courseName}</span>
											</span>
										</td>
										<td class="col-num tabular-nums">{c.absences}</td>
										<td class="col-num tabular-nums">{c.tardies}</td>
										<td class={['col-num tabular-nums', c.unverified > 0 && 'num-unverified']}>
											{c.unverified}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</section>
		</div>
	{/if}
</div>

<style>
	.att-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
	}

	.toolbar {
		display: flex;
		align-items: center;
	}

	.att-skeleton {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
	}

	.term-select {
		width: auto;
		--select-height: 36px;
		min-height: 36px;
		padding: 4px 28px 4px 10px;
		font-size: 13px;
		font-weight: 500;
	}

	.error-block,
	.empty-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md) 0;
	}

	.summary-strip {
		list-style: none;
		margin: 0;
		padding: var(--space-sm) 0 var(--space-md);
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.stat {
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
		font-size: 24px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.25px;
		color: var(--color-on-surface);
	}

	.stat-sub {
		display: block;
		font-size: 12px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
	}

	.watch-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding-bottom: var(--space-sm);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.watch-title {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		margin: 0;
	}

	.watch-indicator {
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		background-color: var(--color-error);
		flex-shrink: 0;
	}

	.watch-count {
		font-size: 13px;
		font-weight: 600;
		color: var(--color-error);
	}

	.watch-note {
		margin: 0;
		font-size: 13px;
		line-height: 1.4;
		color: var(--color-on-surface-variant);
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-xl);
		align-items: start;
	}

	.att-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.section-head {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-bottom: var(--space-xs);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.section-head h2 {
		margin: 0;
	}

	.section-empty {
		margin: 0;
		padding: var(--space-md) 0;
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-md);
		min-height: 48px;
		padding: 10px 0;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.row-date {
		width: 78px;
		flex-shrink: 0;
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.row-info {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.row-course {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		font-size: 14px;
		color: var(--color-on-surface);
	}

	.row-reason {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.mark-label {
		flex-shrink: 0;
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
		text-align: right;
	}

	.mark-unverified {
		color: var(--color-error);
		font-weight: 600;
	}

	.table-wrap {
		overflow-x: auto;
	}

	.by-class-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
	}

	.by-class-table th {
		padding: var(--space-sm) 0;
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
		border-bottom: 1px solid var(--color-outline-variant);
		white-space: nowrap;
	}

	.by-class-table td {
		padding: 12px 0;
		border-bottom: 1px solid var(--color-outline-variant);
		color: var(--color-on-surface);
	}

	.col-class {
		text-align: left;
		padding-right: var(--space-sm);
	}

	.col-num {
		text-align: right;
		padding-left: var(--space-sm);
		width: 68px;
		white-space: nowrap;
	}

	.num-unverified {
		color: var(--color-error);
		font-weight: 600;
	}

	.class-cell {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.class-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@media (min-width: 960px) {
		.columns {
			grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
			gap: var(--space-xl);
		}
	}
</style>
