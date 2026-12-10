<script lang="ts">
	import { getAttendance, type AttendanceResponse } from '$lib/api/studentvue';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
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

	/** Codes come straight from Synergy, so match loosely and always show the raw code. */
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

<div class="page-header">
	<div>
		<h1 class="type-headline">Attendance</h1>
		<p class="type-body page-sub tabular-nums">
			{#if syncedLabel}Last synced {syncedLabel}{:else}Not synced yet{/if}
		</p>
	</div>
	{#if data && data.terms.length > 1}
		<div class="field term">
			<label class="field-label" for="term">Term</label>
			<select
				id="term"
				class="select"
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
			{#if studentVueStore.lastSyncedAt}
				There's nothing to show for this term. That's good news.
			{:else}
				Sync your classes from StudentVUE and your attendance will appear here.
			{/if}
		</p>
		{#if !studentVueStore.lastSyncedAt}
			<a href="/classes" class="btn btn-primary">Go to classes to sync</a>
		{/if}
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
		<li class="card stat">
			<span class="stat-label">Days present</span>
			<span class="stat-value tabular-nums">
				{data.summary.days_present === null ? '—' : data.summary.days_present}
			</span>
			<span class="stat-sub tabular-nums">
				{#if data.summary.attendance_rate !== null}
					{formatPercent(data.summary.attendance_rate, 1)} attendance rate
				{:else}
					Not available for this view
				{/if}
			</span>
		</li>
	</ul>

	<div class="columns">
		<section class="card" aria-labelledby="records-h">
			<h2 id="records-h" class="type-title section-title">Recent records</h2>
			{#if data.records.length === 0}
				<p class="type-body muted">No records for this term.</p>
			{:else}
				<ul class="records">
					{#each data.records as r (r.id)}
						{@const tone = toneOf(r.code)}
						<li class="record">
							<div class="record-main">
								<p class="record-class">{r.course_name ?? 'All classes'}</p>
								<p class="type-body-sm muted tabular-nums">
									{formatDate(r.date, true)}{r.period ? ` · Period ${r.period}` : ''}
								</p>
								{#if r.reason}
									<p class="type-body-sm reason">{r.reason}</p>
								{/if}
							</div>
							<span class={['badge', tone === 'absent' && 'badge-error']}>{r.code}</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		<section class="card" aria-labelledby="class-h">
			<h2 id="class-h" class="type-title section-title">By class</h2>
			{#if data.by_class.length === 0}
				<p class="type-body muted">No class breakdown for this term.</p>
			{:else}
				<ul class="by-class">
					{#each data.by_class as c (c.course_name + (c.period ?? ''))}
						<li>
							<div>
								<p class="record-class">{c.course_name}</p>
								{#if c.period}<p class="type-body-sm muted">Period {c.period}</p>{/if}
							</div>
							<dl class="counts tabular-nums">
								<div><dt>Absent</dt><dd>{c.absences}</dd></div>
								<div><dt>Excused</dt><dd>{c.excused}</dd></div>
								<div><dt>Unexcused</dt><dd>{c.unexcused}</dd></div>
								<div><dt>Tardy</dt><dd>{c.tardies}</dd></div>
							</dl>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
{/if}

<style>
	.term {
		min-width: 200px;
	}

	.summary {
		list-style: none;
		margin: 0 0 var(--space-lg);
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
		gap: var(--space-md);
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.stat-label {
		font-size: 13px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.stat-value {
		font-family: var(--font-display);
		font-size: 36px;
		font-weight: 700;
		line-height: 44px;
		letter-spacing: -0.5px;
	}

	.stat-sub {
		font-size: 13px;
		color: var(--color-on-surface-variant);
	}

	.columns {
		display: grid;
		gap: var(--space-md);
		align-items: start;
	}

	@media (min-width: 900px) {
		.columns {
			grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
		}
	}

	.section-title {
		margin-bottom: var(--space-md);
	}

	.records,
	.by-class {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.record,
	.by-class li {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-md);
		padding: var(--space-md) 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.record:first-child,
	.by-class li:first-child {
		border-top: none;
		padding-top: 0;
	}

	.record-main {
		min-width: 0;
	}

	.record-class {
		margin: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.record-main p,
	.by-class p {
		margin: 0;
	}

	.reason {
		margin-top: 2px;
		overflow-wrap: anywhere;
	}

	.by-class li {
		flex-direction: column;
		gap: var(--space-sm);
	}

	.counts {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(4, auto);
		gap: var(--space-md);
		justify-content: start;
	}

	.counts dt {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.counts dd {
		margin: 0;
		font-weight: 600;
	}
</style>
