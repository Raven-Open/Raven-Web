/**
 * Pure helpers for the Due and Missing & Fixable views (#31, #32).
 * No imports from `$lib` or Svelte so `node --test --experimental-strip-types` can run them directly.
 */
import { formatDueCompact, schoolDayKey } from '../../format.ts';

export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'later';
export type DueSource = 'sv' | 'gc';

export const DUE_BUCKETS: readonly DueBucket[] = ['overdue', 'today', 'tomorrow', 'later'];

export const DUE_BUCKET_LABELS: Record<DueBucket, string> = {
	overdue: 'Overdue',
	today: 'Today',
	tomorrow: 'Tomorrow',
	later: 'Later'
};

export interface DueItemLike {
	id: string;
	course_id: string;
	class_name: string;
	title: string;
	due_at: string | null;
	bucket: DueBucket;
	sources: readonly DueSource[];
	is_missing: boolean;
	is_late: boolean;
	turned_in_not_entered: boolean;
	points_possible: number | null;
	estimated_gain_pct: number | null;
	teacher_name: string | null;
	teacher_email: string | null;
	classroom_url: string | null;
	assignment_href: string;
}

export interface DueBucketGroup<T extends DueItemLike> {
	bucket: DueBucket;
	label: string;
	items: T[];
}

export interface ClassFilterOption {
	course_id: string;
	class_name: string;
}

function parseDueTimestamp(value: string | null | undefined): number {
	if (!value) return Number.POSITIVE_INFINITY;
	const ms = Date.parse(value);
	return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

function compareDueDateThenTitle(a: Pick<DueItemLike, 'due_at' | 'title'>, b: Pick<DueItemLike, 'due_at' | 'title'>): number {
	const aTime = parseDueTimestamp(a.due_at);
	const bTime = parseDueTimestamp(b.due_at);
	if (aTime !== bTime) return aTime - bTime;
	return a.title.localeCompare(b.title);
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Resolves the effective due bucket at `nowMs`. Promotes timestamped `'today'` items
 * whose due time has already passed into `'overdue'` even on cached data.
 */
export function effectiveDueBucket(
	item: Pick<DueItemLike, 'bucket' | 'due_at'>,
	nowMs?: number
): DueBucket {
	if (nowMs === undefined || item.bucket !== 'today' || !item.due_at) {
		return item.bucket;
	}
	const trimmed = item.due_at.trim();
	if (DATE_ONLY_RE.test(trimmed)) return item.bucket;
	const ms = Date.parse(trimmed);
	return Number.isFinite(ms) && ms < nowMs ? 'overdue' : item.bucket;
}

/**
 * Groups items into strict bucket order (`overdue`, `today`, `tomorrow`, `later`).
 * Empty buckets are omitted. Within each bucket, items sort by due date ascending, then title.
 */
export function groupDueByBucket<T extends DueItemLike>(
	items: readonly T[],
	nowMs?: number
): DueBucketGroup<T>[] {
	const buckets = new Map<DueBucket, T[]>();
	for (const bucket of DUE_BUCKETS) {
		buckets.set(bucket, []);
	}
	for (const raw of items) {
		const bucket = effectiveDueBucket(raw, nowMs);
		const item = bucket === raw.bucket ? raw : { ...raw, bucket };
		const list = buckets.get(bucket);
		if (list) list.push(item);
	}
	const groups: DueBucketGroup<T>[] = [];
	for (const bucket of DUE_BUCKETS) {
		const list = buckets.get(bucket);
		if (list && list.length > 0) {
			groups.push({
				bucket,
				label: DUE_BUCKET_LABELS[bucket],
				items: [...list].sort(compareDueDateThenTitle)
			});
		}
	}
	return groups;
}

function finiteOrNull(value: number | null | undefined): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Sorts Missing & Fixable items by highest impact:
 * 1. `estimated_gain_pct` descending (nulls last)
 * 2. `points_possible` descending (nulls last)
 * 3. `due_at` ascending (missing/invalid dates last)
 * 4. `title` ascending
 */
export function sortMissingItems<T extends DueItemLike>(items: readonly T[]): T[] {
	return [...items].sort((a, b) => {
		const aGain = finiteOrNull(a.estimated_gain_pct);
		const bGain = finiteOrNull(b.estimated_gain_pct);
		if (aGain !== bGain) {
			if (aGain === null) return 1;
			if (bGain === null) return -1;
			return bGain - aGain;
		}

		const aPts = finiteOrNull(a.points_possible);
		const bPts = finiteOrNull(b.points_possible);
		if (aPts !== bPts) {
			if (aPts === null) return 1;
			if (bPts === null) return -1;
			return bPts - aPts;
		}

		return compareDueDateThenTitle(a, b);
	});
}

function trimNumber(value: number, maxDecimals: number): string {
	return String(Number(value.toFixed(maxDecimals)));
}

/** Formats points possible alone, or null when missing/non-positive. */
export function formatPointsText(pointsPossible: number | null | undefined): string | null {
	const pts = finiteOrNull(pointsPossible);
	return pts !== null && pts > 0 ? `${trimNumber(pts, 2)} pts` : null;
}

/** Formats conservative estimated grade gain (`Up to +X% in class`), or null when missing/non-positive. */
export function formatGainText(estimatedGainPct: number | null | undefined): string | null {
	const gain = finiteOrNull(estimatedGainPct);
	return gain !== null && gain > 0 ? `Up to +${trimNumber(gain, 1)}% in class` : null;
}

/**
 * Formats points at stake and optional estimated grade gain for Missing & Fixable rows.
 * Omits `estimated_gain_pct` entirely when null, non-finite, or <= 0.
 */
export function formatPointsAndGain(
	item: Pick<DueItemLike, 'points_possible' | 'estimated_gain_pct'>
): string[] {
	const parts: string[] = [];
	const pts = formatPointsText(item.points_possible);
	if (pts) parts.push(pts);
	const gain = formatGainText(item.estimated_gain_pct);
	if (gain) parts.push(gain);
	return parts;
}

/**
 * Compact due date/time formatter for row metadata (Pacific time):
 * - Past-day overdue items (`dueKey < todayKey`) show only the date (no time).
 * - Same-day overdue items (`dueKey === todayKey`) keep the time.
 * - Date-only strings (`YYYY-MM-DD`) avoid timezone shifts and omit times.
 */
export function formatDueDate(
	value: string | null | undefined,
	bucket?: DueBucket,
	now: Date = new Date()
): string {
	if (!value) return '';
	const trimmed = value.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
		return formatDueCompact(trimmed, { now });
	}
	if (bucket === 'today' || bucket === 'tomorrow') {
		const d = new Date(trimmed);
		if (Number.isNaN(d.getTime())) return '';
		if (schoolDayKey(d) < schoolDayKey(now)) {
			return formatDueCompact(trimmed, { now });
		}
		return formatDueCompact(trimmed, { now, timeOnly: true });
	}
	return formatDueCompact(trimmed, { now });
}

/**
 * Resolves the in-app link for a due item. SV-only items route to the native
 * StudentVUE assignment page (`/classes/:courseId/sv/:gradebookId`); GC and
 * paired items keep their existing `assignment_href`.
 */
export function resolveDueItemHref(item: {
	id: string;
	course_id: string;
	assignment_href?: string | null;
	classroom_url?: string | null;
	sources?: readonly string[];
	sv_assignment_id?: string | null;
	gc_coursework_id?: string | null;
}): string {
	const hasGc =
		Boolean(item.classroom_url) ||
		Boolean(item.gc_coursework_id) ||
		Boolean(item.sources?.includes('gc'));
	if (!hasGc) {
		let svId = item.sv_assignment_id?.trim() || '';
		if (!svId && item.id.startsWith('sv:')) {
			const prefix = `sv:${item.course_id}:`;
			if (item.id.startsWith(prefix)) {
				svId = item.id.slice(prefix.length).trim();
			} else {
				const parts = item.id.split(':');
				if (parts.length >= 3) svId = parts.slice(2).join(':').trim();
			}
		}
		if (svId) {
			return `/classes/${encodeURIComponent(item.course_id)}/sv/${encodeURIComponent(svId)}`;
		}
	}
	return item.assignment_href ?? '/classes/due';
}

/** Returns a safe `email` address string for `mailto:` or empty string if missing/invalid. */
function safeMailRecipient(email: string | null | undefined): string {
	if (typeof email !== 'string') return '';
	const trimmed = email.trim();
	if (trimmed.length === 0 || trimmed.length > 254) return '';
	// Reject header-injection or URL delimiter characters.
	if (/[\u0000-\u001f\u007f\s?&#,;]/.test(trimmed)) return '';
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return '';
	return trimmed;
}

/**
 * Builds a concise, deadpan `mailto:` link for items marked "Turned in, not entered".
 * Contains no student PII (no student name, email, id, or grade).
 * When `teacher_email` is absent or invalid, emits `mailto:?subject=...&body=...`.
 */
export function buildTeacherEmailHref(
	item: Pick<DueItemLike, 'title' | 'class_name' | 'teacher_name' | 'teacher_email' | 'due_at'>
): string {
	const recipient = safeMailRecipient(item.teacher_email);
	const title = item.title.trim() || 'this assignment';
	const className = item.class_name.trim();
	const subject = className ? `Question about ${title} (${className})` : `Question about ${title}`;

	const teacherName = item.teacher_name?.trim() ?? '';
	const greeting = teacherName ? `Hi ${teacherName},` : 'Hello,';
	const dueText = formatDueDate(item.due_at);
	const dueClause = dueText ? ` (due ${dueText})` : '';
	const body = [
		greeting,
		'',
		`I turned in "${title}"${dueClause} on Google Classroom, and it still shows as missing in StudentVUE.`,
		'Could you check whether it went through or let me know if you need anything else from me?',
		'',
		'Thank you.'
	].join('\n');

	const encodedRecipient = recipient ? encodeURIComponent(recipient) : '';
	return `mailto:${encodedRecipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Returns the normalised URL when it is an absolute `http:`/`https:` URL, else `null`. */
export function safeHttpUrl(value: string | null | undefined): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (trimmed.length === 0 || trimmed.length > 2048) return null;
	if (/[\u0000-\u001f\u007f\s]/.test(trimmed)) return null;
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return null;
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
	if (!parsed.hostname) return null;
	return parsed.href;
}

/** Returns a subtle source label only when it adds information (single-source item in a multi-source list). */
export function sourceIndicator(sources: readonly DueSource[], multiSourceList: boolean): string {
	if (!multiSourceList) return '';
	const hasSv = sources.includes('sv');
	const hasGc = sources.includes('gc');
	if (hasSv && hasGc) return '';
	if (hasGc) return 'Classroom';
	if (hasSv) return 'StudentVUE';
	return '';
}

/**
 * Builds a lookup mapping every linked StudentVUE and Google Classroom course id
 * to the canonical StudentVUE course's `{ course_id, class_name }`.
 */
export function buildMergedCourseMap(
	courses: readonly {
		id: string;
		source?: string;
		name: string;
		linked_course_ids?: readonly string[];
	}[]
): Map<string, ClassFilterOption> {
	const map = new Map<string, ClassFilterOption>();
	const byId = new Map<string, { id: string; source?: string; name: string }>();

	for (const course of courses) {
		byId.set(course.id, course);
	}

	for (const course of courses) {
		if (course.source !== 'sv') continue;
		const canonical: ClassFilterOption = { course_id: course.id, class_name: course.name };
		map.set(course.id, canonical);
		for (const linkedId of course.linked_course_ids ?? []) {
			if (linkedId && !map.has(linkedId)) {
				map.set(linkedId, canonical);
			}
		}
	}

	for (const course of courses) {
		if (course.source === 'sv' || map.has(course.id)) continue;
		for (const linkedId of course.linked_course_ids ?? []) {
			const partner = byId.get(linkedId);
			if (partner?.source === 'sv') {
				const canonical: ClassFilterOption = { course_id: partner.id, class_name: partner.name };
				map.set(course.id, canonical);
				map.set(partner.id, canonical);
				break;
			}
		}
	}

	return map;
}

/**
 * Normalizes due items so linked Google Classroom and StudentVUE courses share the
 * canonical StudentVUE `course_id` and `class_name` (leaving `id` and `assignment_href` untouched).
 */
export function normalizeDueItemsForMerges<T extends Pick<DueItemLike, 'course_id' | 'class_name'>>(
	items: readonly T[],
	courseMap: ReadonlyMap<string, ClassFilterOption>
): T[] {
	return items.map((item) => {
		const canonical = courseMap.get(item.course_id);
		if (!canonical) return item;
		if (item.course_id === canonical.course_id && item.class_name === canonical.class_name) {
			return item;
		}
		return {
			...item,
			course_id: canonical.course_id,
			class_name: canonical.class_name
		};
	});
}

/** Resolves a raw course id (e.g. from `?course=`) to its canonical StudentVUE id when linked. */
export function resolveCanonicalCourseId(
	courseId: string,
	courseMap: ReadonlyMap<string, ClassFilterOption>
): string {
	return courseMap.get(courseId)?.course_id ?? courseId;
}

/** Distinct classes present in a due list, sorted by class name. */
export function extractClassOptions(items: readonly Pick<DueItemLike, 'course_id' | 'class_name'>[]): ClassFilterOption[] {
	const byId = new Map<string, string>();
	for (const item of items) {
		if (!item.course_id || byId.has(item.course_id)) continue;
		byId.set(item.course_id, item.class_name || item.course_id);
	}
	return [...byId.entries()]
		.map(([course_id, class_name]) => ({ course_id, class_name }))
		.sort((a, b) => a.class_name.localeCompare(b.class_name));
}

/** True when the list spans both StudentVUE and Google Classroom items. */
export function hasMultipleSources(items: readonly Pick<DueItemLike, 'sources'>[]): boolean {
	let sawSv = false;
	let sawGc = false;
	for (const item of items) {
		if (item.sources.includes('sv')) sawSv = true;
		if (item.sources.includes('gc')) sawGc = true;
		if (sawSv && sawGc) return true;
	}
	return false;
}

/** Filters due items by optional class id and source filter (`'all' | 'sv' | 'gc'`). */
export function filterDueItems<T extends DueItemLike>(
	items: readonly T[],
	courseId: string,
	source: 'all' | DueSource
): T[] {
	return items.filter((item) => {
		if (courseId !== 'all' && item.course_id !== courseId) return false;
		if (source !== 'all' && !item.sources.includes(source)) return false;
		return true;
	});
}

/** Picks the older of two ISO timestamps (matching TECH.md's single sync time rule). */
export function oldestSyncedAt(a: string | null | undefined, b: string | null | undefined): string | null {
	const aMs = a ? Date.parse(a) : Number.NaN;
	const bMs = b ? Date.parse(b) : Number.NaN;
	const aValid = Number.isFinite(aMs);
	const bValid = Number.isFinite(bMs);
	if (aValid && bValid) return aMs <= bMs ? a! : b!;
	if (aValid) return a!;
	if (bValid) return b!;
	return null;
}

/** Builds the concise status label for a Due bucket row when informative. */
export function dueRowStatusLabel(
	item: Pick<DueItemLike, 'turned_in_not_entered' | 'is_missing' | 'is_late'>
): { label: string; tone: 'error' | 'primary' | 'neutral' } | null {
	if (item.turned_in_not_entered) return { label: 'Turned in, not entered', tone: 'primary' };
	if (item.is_missing) return { label: 'Missing', tone: 'error' };
	if (item.is_late) return { label: 'Late', tone: 'neutral' };
	return null;
}
