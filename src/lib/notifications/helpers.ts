/**
 * Pure formatters for the grade-change feed and grade-free Today summary.
 * No Svelte or `$lib` imports so `node --test` can run this file directly.
 */

export interface GradeChangeLike {
	class_name: string;
	assignment_name: string;
	score_text: string | null;
	category_name: string | null;
	category_weight: number | null;
	old_percent: number | null;
	new_percent: number | null;
	created_at: string | null;
}

export interface FormattedGradeChange {
	/** Assignment title (e.g. `"Quiz 4"`). */
	title: string;
	/** Score string to wrap in `<GradeValue>`, e.g. `"18/20"`. */
	score: string | null;
	/** Course percent change to wrap in `<GradeValue>`, e.g. `"91% → 88%"`. */
	diff: string | null;
	/** Category weight explanation, e.g. `"(Tests 50%)"`. */
	why: string | null;
	/** Short relative timestamp, e.g. `"2h ago"`. */
	time: string;
}

const MS_MINUTE = 60_000;
const MS_HOUR = 60 * MS_MINUTE;
const MS_DAY = 24 * MS_HOUR;

function parseTimestamp(value: string | number | null | undefined): number | null {
	if (typeof value === 'number') {
		return Number.isFinite(value) ? value : null;
	}
	if (typeof value === 'string' && value.trim().length > 0) {
		const ms = Date.parse(value);
		return Number.isFinite(ms) ? ms : null;
	}
	return null;
}

/** Short relative age suitable for the bell list and Today summary. */
export function formatRelativeTime(value: string | number | null | undefined, nowMs = Date.now()): string {
	const ts = parseTimestamp(value);
	if (ts === null) return '';
	const elapsed = Math.max(0, nowMs - ts);
	if (elapsed < MS_MINUTE) return 'just now';
	if (elapsed < MS_HOUR) return `${Math.floor(elapsed / MS_MINUTE)}m ago`;
	if (elapsed < MS_DAY) return `${Math.floor(elapsed / MS_HOUR)}h ago`;
	const days = Math.floor(elapsed / MS_DAY);
	return `${days}d ago`;
}

function formatNumber(n: number): string {
	if (Math.abs(n - Math.round(n)) < 1e-6) return String(Math.round(n));
	return n.toFixed(1).replace(/\.0$/, '');
}

/** Formats a numeric percent without trailing `.0` (e.g. `91` → `"91%"`). */
export function formatPercentValue(pct: number | null | undefined): string | null {
	if (typeof pct !== 'number' || !Number.isFinite(pct)) return null;
	return `${formatNumber(pct)}%`;
}

/** Formats `"91% → 88%"` when both authoritative percents exist and differ. */
export function formatPercentDiff(
	oldPct: number | null | undefined,
	newPct: number | null | undefined
): string | null {
	const oldStr = formatPercentValue(oldPct);
	const newStr = formatPercentValue(newPct);
	if (!oldStr || !newStr) return null;
	if (oldStr === newStr) return null;
	return `${oldStr} → ${newStr}`;
}

/** Formats the category weight explanation (e.g. `"(Tests 50%)"` or `"(Tests)"`). */
export function formatCategoryWhy(
	categoryName: string | null | undefined,
	categoryWeight: number | null | undefined
): string | null {
	const name = typeof categoryName === 'string' ? categoryName.trim() : '';
	const weight = formatPercentValue(categoryWeight);
	if (!name && !weight) return null;
	if (name && weight) return `(${name} ${weight})`;
	if (name) return `(${name})`;
	return `(${weight})`;
}

/**
 * Splits a grade change into discrete display parts so the bell UI can wrap
 * `score` and `diff` in `<GradeValue>` while leaving non-grade metadata readable.
 */
export function formatGradeChangeLine(
	item: GradeChangeLike,
	nowMs = Date.now()
): FormattedGradeChange {
	const score = typeof item.score_text === 'string' && item.score_text.trim().length > 0
		? item.score_text.trim()
		: null;
	return {
		title: item.assignment_name,
		score,
		diff: formatPercentDiff(item.old_percent, item.new_percent),
		why: formatCategoryWhy(item.category_name, item.category_weight),
		time: formatRelativeTime(item.created_at, nowMs)
	};
}

export interface GroupedGradeChange {
	key: string;
	course_id: string | null;
	course_gu: string;
	class_name: string;
	count: number;
	created_at: string | null;
}

/**
 * Groups recent grade changes by `course_id` (falling back to `course_gu`) so
 * Today shows one calm grade-free row per class with the newest timestamp.
 */
export function groupGradeChangesByCourse<
	T extends { course_id?: string | null; course_gu?: string; class_name: string; created_at: string | null }
>(items: readonly T[]): GroupedGradeChange[] {
	const groups = new Map<string, GroupedGradeChange>();
	for (const item of items) {
		const courseId = item.course_id ?? null;
		const courseGu = item.course_gu ?? '';
		const key = courseId ?? (courseGu || item.class_name.trim().toLowerCase());
		const existing = groups.get(key);
		if (!existing) {
			groups.set(key, {
				key,
				course_id: courseId,
				course_gu: courseGu,
				class_name: item.class_name,
				count: 1,
				created_at: item.created_at
			});
			continue;
		}
		existing.count += 1;
		const prevTs = parseTimestamp(existing.created_at);
		const curTs = parseTimestamp(item.created_at);
		if (curTs !== null && (prevTs === null || curTs > prevTs)) {
			existing.created_at = item.created_at;
		}
	}
	return Array.from(groups.values());
}

/**
 * Strictly grade-free summary for Today (`#24` / `#50`): names the class and
 * relative time only — never a score, points, or percentage.
 */
export function formatChangedTodaySummary(
	item: Pick<GradeChangeLike, 'class_name' | 'created_at'> & { count?: number },
	nowMs = Date.now()
): string {
	const className = item.class_name.trim() || 'class';
	const rel = formatRelativeTime(item.created_at, nowMs);
	const count = typeof item.count === 'number' && item.count > 1 ? item.count : 1;
	const lead = count > 1 ? `${count} new grades in ${className}` : `New grade in ${className}`;
	return rel ? `${lead} · ${rel}` : lead;
}

/** Returns items created within the last `maxAgeHours` hours (default 48h). */
export function recentGradeChanges<T extends { created_at: string | null }>(
	items: readonly T[],
	nowMs = Date.now(),
	maxAgeHours = 48
): T[] {
	const cutoff = nowMs - maxAgeHours * MS_HOUR;
	return items.filter((item) => {
		const ts = parseTimestamp(item.created_at);
		return ts !== null && ts >= cutoff && ts <= nowMs + MS_HOUR;
	});
}
