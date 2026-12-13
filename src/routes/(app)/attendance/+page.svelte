<script lang="ts">
	import { untrack } from 'svelte';
	import { getAttendance, type AttendanceResponse } from '$lib/api/studentvue';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { resolveClassColorVarByName } from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { formatDate, formatPercent } from '$lib/format';
	import Skeleton from '$lib/components/Skeleton.svelte';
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

	type Tone = 'absent' | 'tardy' | 'excused' | 'other';

	function toneOf(code: string): Tone {
		const c = code.trim().toLowerCase();
		if (/tard|^t$/.test(c)) return 'tardy';
		if (/excus|^e$/.test(c)) return 'excused';
		if (/unex|absen|^a$|^u$/.test(c)) return 'absent';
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
</script>

<svelte:head>
	<title>Attendance — Raven</title>
</svelte:head>

<div class="att-page">
	{#if data && data.terms.length > 1}
		<div>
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
		<section class="card empty" aria-labelledby="empty-h">
			<h2 id="empty-h" class="type-title">No attendance records</h2>
			<p class="type-body muted">
				{#if studentVueStore.syncing}
					Syncing your attendance from StudentVUE…
				{:else if studentVueStore.lastSyncedAt}
					Nothing to show for this term.
				{:else}
					Attendance will appear automatically once StudentVUE syncs.
				{/if}
			</p>
		</section>
	{:else if data}
		<ul class="summary" aria-label="Attendance summary">
			<li class="card stat">
				<span class="stat-label">Absences</span>
				<span class="stat-value tabular-nums">{data.summary.absences}</span>
				<span class="stat-sub tabular-nums">
					{data.summary.excused_absences} excused · {data.summary.unexcused_absences} unexcused
				</span>
			</li>
			<li class="card stat">
				<span class="stat-label">Tardies</span>
				<span class="stat-value tabular-nums">{data.summary.tardies}</span>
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
						{#each data.records as r (r.id)}
							{@const tone = toneOf(r.code)}
							<li class="record">
								<div class="record-body">
									<span class="record-date tabular-nums">{formatDate(r.date, true)}</span>
									<div class="record-info">
										<span class="record-course">
											{#if r.course_name}
												<span class="class-dot" style:background-color={resolveClassColorVarByName(r.course_name, studentVueStore.courses, privacyStore.classColors)} aria-hidden="true"></span>
											{/if}
											<span>
												{r.period ? `Period ${r.period} · ` : ''}{r.course_name ?? 'All periods'}
											</span>
										</span>
										{#if r.reason}
											<span class="record-reason">{r.reason}</span>
										{/if}
									</div>
								</div>
								<span class={['att-pill', tone === 'absent' && 'att-pill-solid']}>{r.code}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<section class="card by-class-card" aria-labelledby="class-h">
				<h2 id="class-h" class="type-subtitle">By class</h2>
				{#if data.by_class.length === 0}
					<p class="type-body-sm muted">No class breakdown for this term.</p>
				{:else}
					<ul class="by-class">
						{#each data.by_class as c (c.course_name + (c.period ?? ''))}
							<li class="by-class-row">
								<span class="by-class-name">
									<span class="class-dot" style:background-color={resolveClassColorVarByName(c.course_name, studentVueStore.courses, privacyStore.classColors)} aria-hidden="true"></span>
									<span>{c.course_name}</span>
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

				<p class="month-soon">Month view coming soon.</p>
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

	.att-skeleton {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.term-select {
		width: auto;
		--select-height: 34px;
		min-height: 34px;
		padding: 4px 28px 4px 10px;
		font-size: 13px;
		font-weight: 500;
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
		line-height: 1.25;
		color: var(--color-on-surface-variant);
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

	.list-empty {
		margin: 0;
		padding: 16px;
	}

	.records {
		list-style: none;
		margin: 0;
		padding: 0;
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
		padding: 2px 9px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		color: var(--color-on-surface-variant);
		font-size: 11px;
		font-weight: 600;
		text-align: center;
		max-width: 40%;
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

	.month-soon {
		margin: 0;
		padding-top: var(--space-sm);
		border-top: 1px solid var(--color-outline-variant);
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	@media (min-width: 768px) {
		.att-page {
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
