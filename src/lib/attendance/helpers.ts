/**
 * Pure attendance classification and aggregation helpers (#38).
 * No Svelte or `$lib` imports so `node --test` runs directly.
 */

export type AttendanceMarkKind = 'unverified' | 'excused_absence' | 'tardy' | 'other';

export interface AttendanceRecordLike {
	id: string;
	date: string;
	period: string | null;
	course_name: string | null;
	code: string;
	reason: string | null;
}

export interface AttendanceClassRowLike {
	course_name: string;
	period: string | null;
	absences: number;
	excused: number;
	unexcused: number;
	tardies: number;
}

export interface CourseRef {
	id: string;
	name: string;
}

export interface AttendanceClassSummary {
	courseName: string;
	courseId?: string;
	period: string | null;
	absences: number;
	tardies: number;
	unverified: number;
}

/**
 * Classifies a StudentVUE attendance code/reason into one of four categories:
 * - `tardy`: any tardy (excused or unexcused)
 * - `unverified`: unverified or unexcused absence needing parent/office clearance
 * - `excused_absence`: excused or approved absence
 * - `other`: anything else (positive, present, supplemental, etc.)
 */
export function classifyAttendanceMark(
	code: string,
	reason?: string | null
): AttendanceMarkKind {
	const c = code.trim().toLowerCase();
	const r = (reason ?? '').trim().toLowerCase();
	const combined = r ? `${c} ${r}` : c;

	if (!c && !r) return 'other';

	// Tardy first so "Unexcused Tardy" or "Excused Tardy" don't land in absence buckets.
	if (/tard|^t$|^tl$|^te$|^tu$/.test(c) || /\btard(y|ies)?\b/.test(r)) {
		return 'tardy';
	}

	// Explicitly unexcused / unverified text always wins over excused words.
	if (
		/unverif|unex|^u$|^unv$|^ua$|^uv$/.test(c) ||
		/unverif|unex|needs?\s*clear|clear\s*with|truant/.test(combined)
	) {
		return 'unverified';
	}

	// Excused reasons (e.g. code "A" with reason "Illness") beat the bare "A" code.
	if (
		/excus|^e$|^ex$|^ea$|^ill|^med|school\s*act|field\s*trip|approved/.test(c) ||
		/\b(excused|illness|medical|school(\s+activity)?|field\s*trip|approved)\b/.test(r)
	) {
		return 'excused_absence';
	}

	if (/^a$/.test(c) || /absen/.test(combined)) {
		return 'unverified';
	}

	return 'other';
}

/**
 * Returns unverified attendance marks needing clearance, newest date first.
 * Returns an empty array when there are none (UI hides the section).
 */
export function buildUnverifiedWatchList<T extends AttendanceRecordLike>(
	records: readonly T[]
): T[] {
	return records
		.filter((r) => classifyAttendanceMark(r.code, r.reason) === 'unverified')
		.slice()
		.sort((a, b) => b.date.localeCompare(a.date) || (a.period ?? '').localeCompare(b.period ?? ''));
}

/**
 * Aggregates per-class attendance counts in class-period order. All-periods (full-day) records
 * aren't a class and are left out.
 */
export function aggregateAttendanceByClass(
	byClass: readonly AttendanceClassRowLike[],
	records: readonly AttendanceRecordLike[],
	courses: readonly CourseRef[] = []
): AttendanceClassSummary[] {
	const courseIdByName = new Map<string, string>();
	for (const course of courses) {
		courseIdByName.set(course.name, course.id);
	}

	const map = new Map<string, AttendanceClassSummary>();

	const keyOf = (courseName: string, period: string | null) =>
		`${courseName}::${period ?? ''}`;

	for (const row of byClass) {
		const key = keyOf(row.course_name, row.period);
		const existing = map.get(key);
		const courseId = courseIdByName.get(row.course_name);
		if (existing) {
			existing.absences += row.absences;
			existing.tardies += row.tardies;
			existing.unverified += row.unexcused;
		} else {
			map.set(key, {
				courseName: row.course_name,
				...(courseId ? { courseId } : {}),
				period: row.period,
				absences: row.absences,
				tardies: row.tardies,
				unverified: row.unexcused
			});
		}
	}

	// Count unverified records per class so watch-list items are always reflected.
	const recordUnverified = new Map<string, { courseName: string; period: string | null; count: number }>();
	for (const r of records) {
		if (isAllPeriodsRecord(r) || classifyAttendanceMark(r.code, r.reason) !== 'unverified') continue;
		const courseName = r.course_name ?? `Period ${r.period}`;
		const key = keyOf(courseName, r.period);
		const prev = recordUnverified.get(key);
		if (prev) {
			prev.count += 1;
		} else {
			recordUnverified.set(key, { courseName, period: r.period, count: 1 });
		}
	}

	for (const [key, info] of recordUnverified) {
		const existing = map.get(key);
		if (existing) {
			existing.unverified = Math.max(existing.unverified, info.count);
		} else {
			const courseId = courseIdByName.get(info.courseName);
			map.set(key, {
				courseName: info.courseName,
				...(courseId ? { courseId } : {}),
				period: info.period,
				absences: info.count,
				tardies: 0,
				unverified: info.count
			});
		}
	}

	return Array.from(map.values()).sort(
		(a, b) =>
			comparePeriods(a.period, b.period) ||
			a.courseName.localeCompare(b.courseName)
	);
}

export interface AttendanceDayGroup<T extends AttendanceRecordLike = AttendanceRecordLike> {
	date: string;
	records: T[];
	/** Distinct non-empty codes on this day with counts, in first-seen order. */
	codeCounts: { code: string; count: number }[];
	/** True when this day has multiple events or an all-periods event and should render collapsible. */
	collapsible: boolean;
	/** True when at least one record on this day is an all-periods record (`period` and `course_name` both null/empty). */
	hasAllPeriods: boolean;
	/** Count of period-specific records (excluding all-periods summary rows). */
	periodCount: number;
}

/** True when an attendance record represents an all-periods (full-day) entry rather than a single period. */
export function isAllPeriodsRecord(
	r: Pick<AttendanceRecordLike, 'period' | 'course_name'>
): boolean {
	return !r.period?.trim() && !r.course_name?.trim();
}

function periodSortKey(period: string | null): number {
	if (period === null) return Number.POSITIVE_INFINITY;
	const n = Number.parseInt(period, 10);
	return Number.isNaN(n) ? Number.POSITIVE_INFINITY : n;
}

/** Numeric period order; missing or non-numeric periods last. */
function comparePeriods(a: string | null, b: string | null): number {
	const x = periodSortKey(a);
	const y = periodSortKey(b);
	return x === y ? 0 : x - y;
}

/**
 * Groups records by date, keeping the first-seen order of dates (newest first when the input is)
 * and sorting each day's records by numeric period ascending (all-period / non-numeric last).
 */
export function groupAttendanceByDay<T extends AttendanceRecordLike>(
	records: readonly T[]
): AttendanceDayGroup<T>[] {
	const byDate = new Map<string, T[]>();
	for (const r of records) {
		const list = byDate.get(r.date);
		if (list) list.push(r);
		else byDate.set(r.date, [r]);
	}
	const groups: AttendanceDayGroup<T>[] = [];
	for (const [date, list] of byDate) {
		const sorted = list
			.map((r, i) => ({ r, i }))
			.sort((a, b) => periodSortKey(a.r.period) - periodSortKey(b.r.period) || a.i - b.i)
			.map((x) => x.r);
		const periodCodes = new Set<string>();
		let periodCount = 0;
		let hasAllPeriods = false;
		for (const r of sorted) {
			if (isAllPeriodsRecord(r)) {
				hasAllPeriods = true;
			} else {
				periodCount += 1;
				const code = r.code.trim();
				if (code) periodCodes.add(code);
			}
		}
		const counts = new Map<string, number>();
		for (const r of sorted) {
			const code = r.code.trim();
			if (!code) continue;
			// Don't double-count an All-periods summary row whose code already appears on period rows.
			if (isAllPeriodsRecord(r) && periodCount > 0 && periodCodes.has(code)) continue;
			counts.set(code, (counts.get(code) ?? 0) + 1);
		}
		groups.push({
			date,
			records: sorted,
			codeCounts: Array.from(counts, ([code, count]) => ({ code, count })),
			collapsible: sorted.length > 1 || hasAllPeriods,
			hasAllPeriods,
			periodCount
		});
	}
	return groups;
}

/**
 * Classifies tardy records into excused vs unexcused counts.
 * Recognizes Synergy codes (`TDY`/`TE` excused, `TAR`/`TU` unexcused) and reason text.
 * Skips redundant all-periods tardy rows on dates that already have period-specific tardies.
 */
export function summarizeTardyBreakdown(
	records: readonly AttendanceRecordLike[]
): { excused: number; unexcused: number } {
	const datesWithPeriodTardy = new Set<string>();
	for (const r of records) {
		if (!isAllPeriodsRecord(r) && classifyAttendanceMark(r.code, r.reason) === 'tardy') {
			datesWithPeriodTardy.add(r.date);
		}
	}

	let excused = 0;
	let unexcused = 0;
	for (const r of records) {
		if (classifyAttendanceMark(r.code, r.reason) !== 'tardy') continue;
		if (isAllPeriodsRecord(r) && datesWithPeriodTardy.has(r.date)) continue;
		const c = r.code.trim().toLowerCase();
		const reason = (r.reason ?? '').trim().toLowerCase();
		const isExplicitUnexcused =
			/unex|unverif|^tu$/.test(c) || /\b(unexcused|unverified)\b/.test(reason);
		const isExcused =
			!isExplicitUnexcused &&
			(/^tdy$|^te$|excus/.test(c) ||
				/\b(excused|illness|medical|school(\s+activity)?|field\s*trip|approved)\b/.test(reason));
		if (isExcused) excused += 1;
		else unexcused += 1;
	}
	return { excused, unexcused };
}
