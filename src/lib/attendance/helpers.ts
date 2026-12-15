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
 * Aggregates per-class attendance counts sorted by unverified desc, then absences desc.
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
		if (classifyAttendanceMark(r.code, r.reason) !== 'unverified') continue;
		const courseName = r.course_name ?? 'All periods';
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
			b.unverified - a.unverified ||
			b.absences - a.absences ||
			b.tardies - a.tardies ||
			a.courseName.localeCompare(b.courseName)
	);
}
