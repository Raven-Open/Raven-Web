/**
 * Pure helpers for the PWA app icon badge (Badging API) and document-title fallback.
 *
 * Per DESIGN.md §11 & CHANGES.md #55: the badge shows a count of missing and
 * due-today/upcoming items across visible courses — NEVER a grade or score.
 */

/** Upper cap so malformed counts never render absurd badge numbers. */
export const MAX_BADGE_COUNT = 999;

const BADGE_TITLE_PREFIX_RE = /^\(\d+\)\s+/;

export interface BadgeCourse {
	missing_count?: number;
	upcoming_count?: number;
	hidden?: boolean;
}

export interface BadgeNavigator {
	setAppBadge?: (count?: number) => Promise<void>;
	clearAppBadge?: () => Promise<void>;
}

/** Coerces any number to a finite non-negative integer capped at `MAX_BADGE_COUNT`. */
export function normalizeBadgeCount(n: number): number {
	if (!Number.isFinite(n) || n <= 0) return 0;
	return Math.min(MAX_BADGE_COUNT, Math.floor(n));
}

/**
 * Sums missing and upcoming/due counts across visible (non-hidden) courses.
 * Ignores grades, percentages, and marks entirely.
 */
export function countDueAndMissing(courses: readonly BadgeCourse[]): number {
	let total = 0;
	for (const course of courses) {
		if (course.hidden) continue;
		if (typeof course.missing_count === 'number' && Number.isFinite(course.missing_count) && course.missing_count > 0) {
			total += Math.floor(course.missing_count);
		}
		if (typeof course.upcoming_count === 'number' && Number.isFinite(course.upcoming_count) && course.upcoming_count > 0) {
			total += Math.floor(course.upcoming_count);
		}
	}
	return normalizeBadgeCount(total);
}

/**
 * Applies the badge count via the Badging API when available.
 * Returns `true` if a native badge call succeeded, or `false` when unsupported
 * or rejected (so the caller can fall back to `formatBadgedTitle`).
 */
export async function applyAppBadge(count: number, nav?: BadgeNavigator): Promise<boolean> {
	const target = nav ?? (typeof navigator !== 'undefined' ? (navigator as BadgeNavigator) : undefined);
	if (!target) return false;

	const normalized = normalizeBadgeCount(count);
	try {
		if (normalized > 0) {
			if (typeof target.setAppBadge !== 'function') return false;
			await target.setAppBadge(normalized);
			return true;
		}
		if (typeof target.clearAppBadge !== 'function') return false;
		await target.clearAppBadge();
		return true;
	} catch {
		return false;
	}
}

/**
 * Prefixes `"(N) "` to a document title when `count > 0`, and strips any
 * existing `"(N) "` prefix when `count === 0`.
 */
export function formatBadgedTitle(baseTitle: string, count: number): string {
	const clean = baseTitle.replace(BADGE_TITLE_PREFIX_RE, '');
	const normalized = normalizeBadgeCount(count);
	return normalized > 0 ? `(${normalized}) ${clean}` : clean;
}
