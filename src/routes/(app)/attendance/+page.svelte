<script lang="ts">
	import { untrack } from 'svelte';
	import { getAttendance, type AttendanceResponse } from '$lib/api/studentvue';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { resolveClassColorVar, resolveClassColorVarByName } from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { formatDate, formatPercent } from '$lib/format';
	import {
		aggregateAttendanceByClass,
		buildUnverifiedWatchList,
		groupAttendanceByDay,
		summarizeTardyBreakdown
	} from '$lib/attendance/helpers';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import { restoreScrollOnBack } from '$lib/navigation/restore';

	let data = $state<AttendanceResponse | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let termChoice = $state<string | null>(null);
	let unverifiedOpen = $state(false);
	let openDays = $state<Record<string, boolean>>({});
	let token = 0;

	async function load(term: string | null) {
		const mine = ++token;
		loading = true;
		loadError = null;
		try {
			const res = await getAttendance(term);
			if (mine !== token) return;
			if (res.active_term !== data?.active_term) openDays = {};
			data = res;
			termChoice = res.active_term;
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			if (data) {
				uiStore.showStaleToast("Couldn't refresh attendance — showing saved copy.");
				return;
			}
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

	type Tone = 'absent' | 'tardy' | 'excused' | 'other';

	function toneOf(code: string): Tone {
		const c = code.trim().toLowerCase();
		if (/tard|^t$|^tdy$|^tar$|^te$|^tu$/.test(c)) return 'tardy';
		if (/excus|^e$|^exc$/.test(c)) return 'excused';
		if (/unex|unverif|absen|^a$|^u$|^une$|^unx$|^unv$/.test(c)) return 'absent';
		return 'other';
	}

	const hasData = $derived(
		data !== null &&
			(data.records.length > 0 ||
				data.by_class.length > 0 ||
				data.summary.absences > 0 ||
				data.summary.tardies > 0 ||
				(data.summary.days_present ?? 0) > 0)
	);

	const unverifiedMarks = $derived(data ? buildUnverifiedWatchList(data.records) : []);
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
	{#if data && (data.terms.length > 1 || unverifiedMarks.length > 0)}
		<div class="toolbar">
			{#if data.terms.length > 1}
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
			{/if}
			{#if unverifiedMarks.length > 0}
				<button
					type="button"
					class="btn btn-ghost btn-sm unverified-btn"
					aria-haspopup="dialog"
					onclick={() => (unverifiedOpen = true)}
				>
					Unverified marks ({unverifiedMarks.length})
				</button>
			{/if}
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
					{#if data.summary.days_present !== null}
						<span class="stat-sub tabular-nums">{data.summary.days_present} days</span>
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
											{day.hasAllPeriods ? 'All periods' : `${day.periodCount} periods`}
										</span>
										<span class="day-codes">
											{#each day.codeCounts as cc (cc.code)}
												<span class={['att-pill', toneOf(cc.code) === 'absent' && 'att-pill-solid']}>{cc.count > 1 ? `${cc.count} ` : ''}{cc.code}</span>
											{/each}
										</span>
										<svg class="day-chevron" class:open={expanded} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
											<path d="M6 9l6 6 6-6" />
										</svg>
									</button>
									<div class="day-panel" class:open={expanded} id={panelId} inert={!expanded || undefined}>
										<ul class="day-records">
											{#each day.records as r (r.id)}
												{@const tone = toneOf(r.code)}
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
													<span class="day-record-end">
														<span class={['att-pill', tone === 'absent' && 'att-pill-solid']}>{r.code}</span>
														<span class="day-chevron-spacer" aria-hidden="true"></span>
													</span>
												</li>
											{/each}
										</ul>
									</div>
								</li>
							{:else}
								{@const r = day.records[0]}
								{@const tone = toneOf(r.code)}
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
									<span class="day-record-end">
										<span class={['att-pill', tone === 'absent' && 'att-pill-solid']}>{r.code}</span>
										<span class="day-chevron-spacer" aria-hidden="true"></span>
									</span>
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

{#if unverifiedOpen && unverifiedMarks.length > 0}
	<Modal title="Unverified marks to clear" width="narrow" onClose={() => (unverifiedOpen = false)}>
		<p class="watch-note">
			Contact your school's attendance office with a parent or guardian to clear unverified marks.
		</p>
		<ul class="records modal-records">
			{#each unverifiedMarks as r (r.id)}
				<li class="record modal-record">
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
					<span class="att-pill att-pill-solid">{r.code}</span>
				</li>
			{/each}
		</ul>
	</Modal>
{/if}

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

	.unverified-btn {
		margin-left: auto;
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
	}

	.att-skeleton {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.term-select {
		width: auto;
		--select-height: 36px;
		min-height: 36px;
		padding: 4px 28px 4px 10px;
		font-size: 13px;
		font-weight: 500;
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
		flex-shrink: 0;
		white-space: nowrap;
		font-size: 12px;
	}

	.day-codes {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 4px;
		margin-left: auto;
		flex-shrink: 0;
	}

	.day-chevron {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
		transition: transform var(--duration-state) var(--ease-state);
	}

	.day-chevron-spacer {
		width: 18px;
		flex-shrink: 0;
	}

	.day-record-end {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		flex-shrink: 0;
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

	.att-pill-solid {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
		color: var(--color-on-primary);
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

	.watch-note {
		margin: 0;
		font-size: 13px;
		line-height: 1.4;
		color: var(--color-on-surface-variant);
	}

	.modal-records {
		margin-top: var(--space-sm);
	}

	.modal-record {
		padding-inline: 0;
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

		.modal-record {
			padding-inline: 0;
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
