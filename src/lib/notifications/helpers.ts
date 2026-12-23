/**
 * Pure formatters and type guards for the unified notification feed and grade-free Today summary.
 * No Svelte or `$lib` imports so `node --test` can run this file directly.
 */

export function isGradeChangeItem<T extends { kind?: string }>(
	item: T
): item is Extract<T, { kind?: 'grade_change' }> {
	return item.kind === 'grade_change' || item.kind === undefined;
}

export type SyncStatusCodeLike =
	| 'worker_restart_paused'
	| 'sv_password_failed'
	| 'minga_inactivity_off'
	| 'minga_restart_paused'
	| 'minga_login_refused'
	| (string & {});

export interface SyncStatusLike {
	kind: 'sync_status';
	code: SyncStatusCodeLike;
	service: 'studentvue' | 'minga' | (string & {});
	resolved: boolean;
	created_at: string | null;
}

export type MingaPreregStatusCodeLike =
	| 'signed_up'
	| 'used_backup'
	| 'unavailable'
	| 'cap_full'
	| 'backup_promoted'
	| 'already_signed_up'
	| (string & {});

export interface MingaPreregStatusLike {
	kind: 'minga_prereg_status';
	date: string;
	revision: number;
	status: MingaPreregStatusCodeLike;
	signed_up_activity_id: number | null;
	signed_up_name: string | null;
	created_at: string | null;
}

export type NotificationTone = 'primary' | 'warn' | 'error' | 'muted';

export interface FormattedStatusNotification {
	/** Service label shown in the top meta line (e.g. `"StudentVUE"`, `"FlexTime"`). */
	source: string;
	/** Main factual line. */
	title: string;
	/** Secondary detail line, if helpful. */
	detail: string | null;
	/** Short relative timestamp, e.g. `"2h ago"`. */
	time: string;
	/** Destination route inside the app. */
	href: string;
	/** Visual tone for the leading dot. */
	tone: NotificationTone;
}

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
	return String(Number(n.toFixed(2)));
}

/** Formats a numeric percent up to 2 decimals, trimming trailing zeros (e.g. `90` → `"90%"`, `89.46` → `"89.46%"`). */
export function formatPercentValue(pct: number | null | undefined): string | null {
	if (typeof pct !== 'number' || !Number.isFinite(pct)) return null;
	return `${formatNumber(pct)}%`;
}

/** Formats `"89.46% → 89.95%"` when both authoritative percents exist and differ numerically. */
export function formatPercentDiff(
	oldPct: number | null | undefined,
	newPct: number | null | undefined
): string | null {
	if (typeof oldPct !== 'number' || !Number.isFinite(oldPct)) return null;
	if (typeof newPct !== 'number' || !Number.isFinite(newPct)) return null;
	if (Math.abs(oldPct - newPct) <= 1e-9) return null;
	const oldStr = formatPercentValue(oldPct);
	const newStr = formatPercentValue(newPct);
	if (!oldStr || !newStr) return null;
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

const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
	timeZone: 'UTC'
});

/** Formats `YYYY-MM-DD` as `"Dec 19"` without timezone shift. */
export function formatShortSchoolDate(value: string | null | undefined): string {
	if (!value) return '';
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
	if (!m) return value.trim();
	const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
	if (Number.isNaN(d.getTime())) return value.trim();
	return shortDateFormatter.format(d);
}

/** Formats a `sync_status` notification into display lines, tone, and destination route. Returns `null` for unknown kinds, services, or codes. */
export function formatSyncStatusLine(
	item: SyncStatusLike,
	nowMs = Date.now()
): FormattedStatusNotification | null {
	if (!item || item.kind !== 'sync_status') return null;
	if (item.service !== 'studentvue' && item.service !== 'minga') return null;
	const time = formatRelativeTime(item.created_at, nowMs);
	switch (item.code) {
		case 'worker_restart_paused':
			return item.resolved
				? {
						source: 'StudentVUE',
						title: 'StudentVUE sync resumed',
						detail: null,
						time,
						href: '/home',
						tone: 'muted'
					}
				: {
						source: 'StudentVUE',
						title: 'StudentVUE sync paused',
						detail: 'Background sync paused after a restart.',
						time,
						href: '/settings/studentvue',
						tone: 'warn'
					};
		case 'sv_password_failed':
			return {
				source: 'StudentVUE',
				title: 'StudentVUE password needs updating',
				detail: 'Update it in Settings to resume sync.',
				time,
				href: '/settings/studentvue',
				tone: 'error'
			};
		case 'minga_inactivity_off':
			return item.resolved
				? {
						source: 'FlexTime',
						title: 'FlexTime auto-signup resumed',
						detail: null,
						time,
						href: '/flextime',
						tone: 'muted'
					}
				: {
						source: 'FlexTime',
						title: 'Auto-signup turned off',
						detail: 'No activity recently. Open FlexTime to turn it back on.',
						time,
						href: '/flextime',
						tone: 'warn'
					};
		case 'minga_restart_paused':
			return item.resolved
				? {
						source: 'FlexTime',
						title: 'FlexTime auto-signup resumed',
						detail: null,
						time,
						href: '/flextime',
						tone: 'muted'
					}
				: {
						source: 'FlexTime',
						title: 'FlexTime auto-signup paused',
						detail: 'Stopped after a restart. Opening Raven resumes it.',
						time,
						href: '/flextime',
						tone: 'warn'
					};
		case 'minga_login_refused':
			return {
				source: 'FlexTime',
				title: 'Minga password needs updating',
				detail: 'Sign in again in Settings to resume auto-signup.',
				time,
				href: '/settings/minga',
				tone: 'error'
			};
		default:
			return null;
	}
}

/** Formats a `minga_prereg_status` notification into display lines, tone, and destination route. Returns `null` for unknown kinds or statuses. */
export function formatMingaPreregStatusLine(
	item: MingaPreregStatusLike,
	nowMs = Date.now()
): FormattedStatusNotification | null {
	if (!item || item.kind !== 'minga_prereg_status') return null;
	const time = formatRelativeTime(item.created_at, nowMs);
	const name = item.signed_up_name?.trim() || null;
	const dateLabel = formatShortSchoolDate(item.date);
	const withDate = (msg: string) => (dateLabel ? `${dateLabel} · ${msg}` : msg);

	switch (item.status) {
		case 'signed_up':
			return {
				source: 'FlexTime',
				title: name ? `Signed up for ${name}` : 'FlexTime signup confirmed',
				detail: dateLabel || null,
				time,
				href: '/flextime',
				tone: 'primary'
			};
		case 'used_backup':
			return {
				source: 'FlexTime',
				title: name ? `Signed up for backup: ${name}` : 'Signed up for backup choice',
				detail: withDate("First choice wasn't available."),
				time,
				href: '/flextime',
				tone: 'warn'
			};
		case 'unavailable':
			return {
				source: 'FlexTime',
				title: 'No seats open yet',
				detail: withDate('Still retrying.'),
				time,
				href: '/flextime',
				tone: 'warn'
			};
		case 'cap_full':
			return {
				source: 'FlexTime',
				title: 'Pre-registration queue full',
				detail: withDate('Not retrying. Pick another class.'),
				time,
				href: '/flextime',
				tone: 'error'
			};
		case 'backup_promoted':
			return {
				source: 'FlexTime',
				title: name ? `Backup moved to first choice: ${name}` : 'Backup moved to first choice',
				detail: withDate('Original choice was full.'),
				time,
				href: '/flextime',
				tone: 'warn'
			};
		case 'already_signed_up':
			return {
				source: 'FlexTime',
				title: name ? `Already signed up: ${name}` : 'Already signed up in Minga',
				detail: dateLabel || null,
				time,
				href: '/flextime',
				tone: 'muted'
			};
		default:
			return null;
	}
}

/** Dispatches non-grade notifications to their formatter, returning `null` for unknown kinds or payloads. */
export function formatStatusNotificationLine(
	item: SyncStatusLike | MingaPreregStatusLike | { kind?: string },
	nowMs = Date.now()
): FormattedStatusNotification | null {
	if (!item) return null;
	if (item.kind === 'sync_status') {
		return formatSyncStatusLine(item as SyncStatusLike, nowMs);
	}
	if (item.kind === 'minga_prereg_status') {
		return formatMingaPreregStatusLine(item as MingaPreregStatusLike, nowMs);
	}
	return null;
}

/**
 * Resolves the link target for a `grade_change` notification:
 * 1. Direct `course_id` → `/classes/<course_id>`
 * 2. Matching `course_gu` against StudentVUE `external_id` (preferring `source === 'sv'`)
 * 3. Fallback → `/classes` (never a dead row)
 */
export function resolveGradeNotificationHref(
	item: { course_id?: string | null; course_gu?: string | null },
	courses: readonly { id: string; external_id: string; source?: string }[] = []
): string {
	const courseId = item.course_id?.trim();
	if (courseId) return `/classes/${encodeURIComponent(courseId)}`;
	const courseGu = item.course_gu?.trim();
	if (courseGu) {
		const svMatch = courses.find((c) => c.source === 'sv' && c.external_id === courseGu);
		const match = svMatch ?? courses.find((c) => c.external_id === courseGu);
		if (match?.id) return `/classes/${encodeURIComponent(match.id)}`;
	}
	return '/classes';
}

/**
 * Merges restored notifications back into the current list (deduping by `id`),
 * keeping items with valid timestamps newest-first and preserving order otherwise.
 */
export function mergeNotificationsNewestFirst<T extends { id: string; created_at: string | null }>(
	current: readonly T[],
	restored: readonly T[]
): T[] {
	const seen = new Set(current.map((item) => item.id));
	const merged = [...current];
	for (const item of restored) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		const targetTime = parseTimestamp(item.created_at);
		if (targetTime !== null) {
			const insertAt = merged.findIndex((existing) => {
				const t = parseTimestamp(existing.created_at);
				return t === null || t < targetTime;
			});
			merged.splice(insertAt === -1 ? merged.length : insertAt, 0, item);
		} else {
			merged.push(item);
		}
	}
	return merged;
}

/**
 * Computes the remaining items, unread count, and error message after a clear-all attempt.
 * Only items whose delete failed are restored.
 */
export function resolveClearAllOutcome<T extends { id: string; created_at: string | null; unread: boolean }>(
	currentItems: readonly T[],
	attemptedItems: readonly T[],
	failedIds: ReadonlySet<string>
): { items: T[]; unreadCount: number; error: string | null } {
	if (failedIds.size === 0) {
		return {
			items: [...currentItems],
			unreadCount: currentItems.filter((i) => i.unread).length,
			error: null
		};
	}
	const restored = attemptedItems.filter((item) => failedIds.has(item.id));
	const items = mergeNotificationsNewestFirst(currentItems, restored);
	return {
		items,
		unreadCount: items.filter((i) => i.unread).length,
		error:
			failedIds.size === attemptedItems.length
				? "Couldn't clear notifications. Try again."
				: `Couldn't clear ${failedIds.size} ${failedIds.size === 1 ? 'notification' : 'notifications'}.`
	};
}
