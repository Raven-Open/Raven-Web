/**
 * Pure helpers for the Week ahead strip (#34). No Svelte, no `$lib` imports, so
 * `node --test --experimental-strip-types` can run them directly.
 *
 * Uses school-local calendar dates (`America/Los_Angeles`) per TECH.md and never
 * carries grades, scores, or percentages (honoring #24).
 */

/** The part of the backend `TestSignalDto` this module reads (kept structural so no `$lib` import is needed). */
export type TestSignalLike = { is_test: boolean };

export const SCHOOL_TIME_ZONE = 'America/Los_Angeles';

const ASSESSMENT_RE = /\b(test|exam|midterm|final|quiz|assessment)\b/i;

/** Prep, homework and practice items that merely mention a test word are not tests. */
const NOT_ASSESSMENT_RE =
	/\b(hw|homework|practice|worksheet|ws|study\s*guide|prep|packet|pre-?lab|corrections?|re-?do|extra\s+credit|syllabus|warm-?up|outline|sample)\b|\b(test|exam|midterm|final|quiz|assessment)\s+(review|notes)\b/i;

/** Mirrors the backend: gradebook categories that mean a test. */
const TEST_CATEGORY_RE = /\b(tests?|quizzes|quiz|exams?|assessments?|midterms?|finals?)\b/i;
const NOT_TEST_CATEGORY_RE = /\b(corrections?|practice|review|prep)\b|study\s+guide/i;

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const schoolDateFormatter = new Intl.DateTimeFormat('en-CA', {
	timeZone: SCHOOL_TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
	timeZone: 'UTC',
	weekday: 'short'
});

const fullDateFormatter = new Intl.DateTimeFormat('en-US', {
	timeZone: 'UTC',
	weekday: 'long',
	month: 'short',
	day: 'numeric'
});

export interface WeekAheadItemLike {
	id?: string;
	title: string;
	category_name?: string | null;
	due_at: string | null;
}

export interface WeekAheadDay {
	/** Calendar date key `YYYY-MM-DD` in the school's timezone. */
	dateKey: string;
	/** Short weekday label, e.g. `"Thu"`. */
	weekday: string;
	isToday: boolean;
	tests: number;
	/** Trimmed titles of that day's test/exam/quiz items, in input order. */
	testTitles: string[];
	total: number;
	/** Normalized load bar width from `0` to `100`. */
	loadPct: number;
	/** Compact status text without the weekday prefix, e.g. `"1 test + 4 due"`, `"2 due"`, `"Clear"`. */
	summary: string;
	/** Full calm label, e.g. `"Thu: 1 test + 4 due"`, `"Fri: 2 due"`, `"Mon: Clear"`. */
	label: string;
}

export interface WeekAheadResult {
	days: WeekAheadDay[];
	hasItems: boolean;
	totalItems: number;
	totalTests: number;
}

/** True when an assignment title looks like a test, exam, midterm, final, quiz, or assessment. */
export function isAssessmentTitle(title: string): boolean {
	if (NOT_ASSESSMENT_RE.test(title)) return false;
	return ASSESSMENT_RE.test(title);
}

/** True when a gradebook category name means tests/quizzes/exams (not corrections, practice, review). */
export function isTestCategoryName(cat: string | null | undefined): boolean {
	if (!cat) return false;
	if (NOT_TEST_CATEGORY_RE.test(cat)) return false;
	return TEST_CATEGORY_RE.test(cat);
}

/**
 * Whether an item shows the Test label. The backend's signal wins, then the student's local
 * "not a test" list, then the category and title heuristics.
 */
export function isEffectiveTest(
	item: { id?: string; title: string; category_name?: string | null },
	testSignals?: Record<string, TestSignalLike> | null,
	notATestIds?: ReadonlySet<string> | null
): boolean {
	if (item.id && testSignals && item.id in testSignals) return testSignals[item.id].is_test;
	if (item.id && notATestIds?.has(item.id)) return false;
	return isTestCategoryName(item.category_name) || isAssessmentTitle(item.title);
}

/** Extracts a `YYYY-MM-DD` key in school-local time; date-only strings stay unshifted. */
export function toSchoolDateKey(value: string | null | undefined): string | null {
	if (!value) return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	const dateOnly = DATE_ONLY_RE.exec(trimmed);
	if (dateOnly) {
		const year = Number(dateOnly[1]);
		const month = Number(dateOnly[2]);
		const day = Number(dateOnly[3]);
		const check = new Date(Date.UTC(year, month - 1, day, 12));
		if (
			check.getUTCFullYear() !== year ||
			check.getUTCMonth() !== month - 1 ||
			check.getUTCDate() !== day
		) {
			return null;
		}
		return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
	}
	const parsed = new Date(trimmed);
	if (Number.isNaN(parsed.getTime())) return null;
	return schoolDateFormatter.format(parsed);
}

export function addDays(dateKey: string, days: number): string {
	const m = DATE_ONLY_RE.exec(dateKey);
	if (!m) return dateKey;
	const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days, 12));
	const y = d.getUTCFullYear();
	const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
	const day = String(d.getUTCDate()).padStart(2, '0');
	return `${y}-${mo}-${day}`;
}

export function weekdayOf(dateKey: string): string {
	const m = DATE_ONLY_RE.exec(dateKey);
	if (!m) return '';
	const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
	return weekdayFormatter.format(d);
}

/** Formats `YYYY-MM-DD` as `"Thursday, Dec 17"` without timezone shifts. */
export function formatFullDateLabel(dateKey: string): string {
	const m = DATE_ONLY_RE.exec(dateKey);
	if (!m) return dateKey;
	const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
	return Number.isNaN(d.getTime()) ? dateKey : fullDateFormatter.format(d);
}

export function formatDaySummary(tests: number, total: number): string {
	if (total <= 0) return 'Clear';
	const other = Math.max(0, total - tests);
	const testWord = tests === 1 ? 'test' : 'tests';
	if (tests > 0 && other > 0) return `${tests} ${testWord} + ${other} due`;
	if (tests > 0) return `${tests} ${testWord}`;
	return `${total} due`;
}

/**
 * Builds the next 7 calendar days starting today in `America/Los_Angeles`.
 * Items outside the 7-day window or without a valid `due_at` are ignored.
 */
export function buildWeekAhead(
	items: readonly WeekAheadItemLike[],
	nowIso?: string,
	notATestIds?: ReadonlySet<string>,
	testSignals?: Record<string, TestSignalLike> | null
): WeekAheadResult {
	const startKey =
		(nowIso ? toSchoolDateKey(nowIso) : null) ?? schoolDateFormatter.format(new Date());

	const buckets = new Map<string, { tests: number; total: number; testTitles: string[] }>();
	for (let i = 0; i < 7; i += 1) {
		buckets.set(addDays(startKey, i), { tests: 0, total: 0, testTitles: [] });
	}

	let totalItems = 0;
	let totalTests = 0;

	for (const item of items) {
		const key = toSchoolDateKey(item.due_at);
		if (!key) continue;
		const bucket = buckets.get(key);
		if (!bucket) continue;
		bucket.total += 1;
		totalItems += 1;
		if (isEffectiveTest(item, testSignals, notATestIds)) {
			bucket.tests += 1;
			const title = item.title.trim();
			if (title) bucket.testTitles.push(title);
			totalTests += 1;
		}
	}

	let maxTotal = 0;
	for (const b of buckets.values()) {
		if (b.total > maxTotal) maxTotal = b.total;
	}

	const days: WeekAheadDay[] = [];
	let i = 0;
	for (const [dateKey, { tests, total, testTitles }] of buckets.entries()) {
		const weekday = weekdayOf(dateKey);
		const summary = formatDaySummary(tests, total);
		const loadPct = maxTotal > 0 ? Math.round((total / maxTotal) * 100) : 0;
		days.push({
			dateKey,
			weekday,
			isToday: i === 0,
			tests,
			testTitles,
			total,
			loadPct,
			summary,
			label: `${weekday}: ${summary}`
		});
		i += 1;
	}

	return {
		days,
		hasItems: totalItems > 0,
		totalItems,
		totalTests
	};
}
