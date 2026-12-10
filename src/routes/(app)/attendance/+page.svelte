<script lang="ts">
	import { getAttendance, type AttendanceResponse } from '$lib/api/studentvue';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { accentVar } from '$lib/classes/accent';
	import { formatDate, formatDateTime, formatPercent } from '$lib/format';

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

	$effect(() => {
		void load(null);
	});

	type Tone = 'absent' | 'tardy' | 'excused' | 'other';

	function toneOf(code: string): Tone {
		const c = code.trim().toLowerCase();
		if (/tard|^t$/.test(c)) return 'tardy';
		if (/excus|^e$/.test(c)) return 'excused';
		if (/unex|absen|^a$|^u$/.test(c)) return 'absent';
		return 'other';
	}

	const syncedLabel = $derived(formatDateTime(studentVueStore.lastSyncedAt));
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
	<div class="att-toolbar">
		<div class="att-left">
			{#if data && data.terms.length > 1}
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
		</div>
		<span class="sync-badge type-mono tabular-nums">
			{#if studentVueStore.syncing}
				Syncing…
			{:else if syncedLabel}
				Synced {syncedLabel}
			{/if}
		</span>
	</div>

	{#if loadError}
		<div class="card stack">
			<div class="alert-error" role="alert">{loadError}</div>
			<div><button type="button" class="btn btn-secondary" onclick={() => load(termChoice)}>Try again</button></div>
		</div>
	{:else if loading && !data}
		<p class="type-body muted" role="status">Loading attendance…</p>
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
				<span class="stat-sub">This term</span>
			</li>
			<li class="card stat">
				<span class="stat-label">Present</span>
				<span class="stat-value tabular-nums">
					{#if data.summary.attendance_rate !== null}
						{formatPercent(data.summary.attendance_rate, 1)}
					{:else if data.summary.days_present !== null}
						{data.summary.days_present}
					{:else}
						—
					{/if}
				</span>
				<span class="stat-sub tabular-nums">
					{#if data.summary.days_present !== null}
						{data.summary.days_present} days present
					{:else}
						Attendance rate
					{/if}
				</span>
			</li>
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
												<span class="class-dot" style:background-color={accentVar(r.course_name)} aria-hidden="true"></span>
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
									<span class="class-dot" style:background-color={accentVar(c.course_name)} aria-hidden="true"></span>
									<span>{c.course_name}</span>
								</span>
								<span class="type-mono muted tabular-nums by-class-counts">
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

				<div class="month-soon">
					<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<rect x="3" y="4" width="18" height="18" rx="2" />
						<path d="M16 2v4M8 2v4M3 10h18" />
					</svg>
					<span>Month view coming soon</span>
				</div>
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

	.att-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-height: 32px;
	}

	.term-select {
		width: auto;
		min-height: 34px;
		padding: 4px 28px 4px 10px;
		font-size: 13px;
		font-weight: 500;
	}

	.sync-badge {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.summary {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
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
		display: none;
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.columns {
		display: grid;
		grid-template-columns: 1fr;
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
		flex-direction: column-reverse;
		gap: 2px;
		min-width: 0;
	}

	.record-date {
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
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		color: var(--color-on-surface-variant);
		font-size: 11px;
		font-weight: 600;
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
		display: inline-flex;
		align-items: center;
		gap: 8px;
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
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 14px;
		border-radius: var(--radius-md);
		border: 1px dashed var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
		color: var(--color-on-surface-variant);
		font-size: 12px;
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
			display: block;
		}

		.list-head,
		.record {
			padding: 14px 20px;
		}

		.record-body {
			flex-direction: row;
			align-items: center;
			gap: var(--space-md);
		}

		.record-date {
			width: 96px;
			font-size: 12px;
			flex-shrink: 0;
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
