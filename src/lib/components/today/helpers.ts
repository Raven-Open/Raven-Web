/**
 * Pure helpers for the Today screen (#24, #41, #58). No Svelte, no `$lib` imports, so
 * `node --test` can run them. Today shows only what's due and FlexTime: never a grade, a
 * percentage or a letter, and never "Booked" unless Minga confirmed it.
 */

import {
	addDays,
	formatFullDateLabel,
	isAssessmentTitle,
	toSchoolDateKey,
	weekdayOf
} from './weekAhead.ts';
import { oldestSyncedAt } from '../../sync/status.ts';

export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'later';

/** The few fields of a merged due item Today reads. */
export interface DueItemLike {
	id: string;
	course_id: string;
	class_name: string;
	title: string;
	due_at: string | null;
	bucket: DueBucket;
	is_missing: boolean;
}

export interface FlexTimeLike {
	connected: boolean;
	needs_relogin: boolean;
	next_date: string | null;
	next_label: string | null;
	registration_open: boolean;
	opens_at: string | null;
	confirmed: boolean;
	activity_name: string | null;
	room: string | null;
	teacher: string | null;
	crowding_warning: string | null;
	planned_pick: string | null;
	prereg_status?: 'waiting' | 'signed_up' | 'used_backup' | 'unavailable' | 'cap_full' | 'already_signed_up' | null;
}

export interface TodayGroup<T extends DueItemLike = DueItemLike> {
	bucket: 'overdue' | 'today' | 'tomorrow';
	label: string;
	items: T[];
}

const GROUPS: { bucket: TodayGroup['bucket']; label: string }[] = [
	{ bucket: 'overdue', label: 'Overdue' },
	{ bucket: 'today', label: 'Today' },
	{ bucket: 'tomorrow', label: 'Tomorrow' }
];

function dueMs(item: DueItemLike): number {
	if (!item.due_at) return Number.POSITIVE_INFINITY;
	const ms = Date.parse(item.due_at);
	return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}

/** Overdue, Today and Tomorrow, each sorted by due time. Empty groups and "later" are left out. */
export function groupDue<T extends DueItemLike>(items: readonly T[]): TodayGroup<T>[] {
	return GROUPS.map(({ bucket, label }) => ({
		bucket,
		label,
		items: items.filter((i) => i.bucket === bucket).sort((a, b) => dueMs(a) - dueMs(b))
	})).filter((g) => g.items.length > 0);
}

/** True when nothing is overdue, due today or due tomorrow. */
export function isTodayClear(items: readonly DueItemLike[]): boolean {
	return groupDue(items).length === 0;
}

export const EMPTY_MESSAGE = 'Nothing due today or tomorrow.';

/** "3:00 PM" for today and tomorrow, "Mon" for an overdue item. Date-only strings skip misleading times. */
export function formatDueTime(dueAt: string | null, bucket: DueBucket): string {
	if (!dueAt) return '';
	const trimmed = dueAt.trim();
	const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
	if (dateOnly) {
		if (bucket === 'overdue') {
			return weekdayOf(trimmed);
		}
		return '';
	}
	const d = new Date(trimmed);
	if (Number.isNaN(d.getTime())) return '';
	if (bucket === 'overdue') return d.toLocaleDateString('en-US', { weekday: 'short' });
	return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export interface ProjectedToday<T extends DueItemLike = DueItemLike> {
	isToday: boolean;
	heading: string;
	groups: TodayGroup<T>[];
	summary: string;
	isClear: boolean;
	/** Overdue items older than yesterday: not shown on Today, counted in "N missing from earlier". */
	earlierOverdueCount: number;
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Resolves the effective due bucket at `nowMs`. When an item is in `'today'` with an
 * explicit clock timestamp (`due_at` is not a date-only `YYYY-MM-DD`) that has already
 * passed, it promotes to `'overdue'` even before the next server sync.
 */
export function effectiveTodayBucket(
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
 * Projects Today's due list for real today or a clicked day from Week Ahead.
 * When `selectedDateKey` is null or matches `todayDateKey`, returns normal Overdue / Today / Tomorrow
 * (showing overdue items from earlier today and yesterday; older overdue items count in `earlierOverdueCount`).
 * When another day `D` is selected, shows items due on `D` and `D + 1` as if `D` were today.
 */
export function projectTodayForDate<T extends DueItemLike>(
	items: readonly T[],
	selectedDateKey: string | null,
	todayDateKey: string,
	notATestIds?: ReadonlySet<string>,
	nowMs?: number
): ProjectedToday<T> {
	if (!selectedDateKey || selectedDateKey === todayDateKey) {
		const yesterdayKey = addDays(todayDateKey, -1);
		const shown: T[] = [];
		let earlierOverdueCount = 0;
		for (const raw of items) {
			const bucket = effectiveTodayBucket(raw, nowMs);
			const i = bucket === raw.bucket ? raw : { ...raw, bucket };
			if (i.bucket !== 'overdue') {
				shown.push(i);
			} else {
				const dueKey = toSchoolDateKey(i.due_at);
				if (dueKey === todayDateKey || dueKey === yesterdayKey) {
					shown.push(i);
				} else {
					earlierOverdueCount += 1;
				}
			}
		}
		const groups = groupDue(shown);
		return {
			isToday: true,
			heading: 'Today',
			groups,
			summary: dueSummary(shown),
			isClear: groups.length === 0,
			earlierOverdueCount
		};
	}

	const nextDateKey = addDays(selectedDateKey, 1);
	const dayFull = formatFullDateLabel(selectedDateKey);
	const dayShort = weekdayOf(selectedDateKey);
	const nextShort = weekdayOf(nextDateKey);

	const dayItems = items
		.filter((i) => toSchoolDateKey(i.due_at) === selectedDateKey)
		.sort((a, b) => dueMs(a) - dueMs(b));
	const nextItems = items
		.filter((i) => toSchoolDateKey(i.due_at) === nextDateKey)
		.sort((a, b) => dueMs(a) - dueMs(b));

	const groups: TodayGroup<T>[] = [];
	if (dayItems.length > 0) {
		groups.push({ bucket: 'today', label: dayFull, items: dayItems });
	}
	if (nextItems.length > 0) {
		groups.push({ bucket: 'tomorrow', label: `Next day · ${nextShort}`, items: nextItems });
	}

	let summary: string;
	if (dayItems.length === 0 && nextItems.length === 0) {
		summary = `Nothing due ${dayShort} or ${nextShort}.`;
	} else {
		const parts: string[] = [];
		if (dayItems.length > 0) {
			const tests = dayItems.filter((i) => isAssessmentTitle(i.title) && !notATestIds?.has(i.id)).length;
			const other = dayItems.length - tests;
			const testWord = tests === 1 ? 'test' : 'tests';
			if (tests > 0 && other > 0) {
				parts.push(`${tests} ${testWord} · ${other} other due ${dayShort}`);
			} else if (tests > 0) {
				parts.push(`${tests} ${testWord} due ${dayShort}`);
			} else {
				parts.push(`${dayItems.length} due ${dayShort}`);
			}
		}
		if (nextItems.length > 0) {
			parts.push(`${nextItems.length} due ${nextShort}`);
		}
		summary = parts.join(' · ');
	}

	return {
		isToday: false,
		heading: dayFull,
		groups,
		summary,
		isClear: groups.length === 0,
		earlierOverdueCount: 0
	};
}

/** One plain line summarizing what's due, linking to /due. */
export function dueSummary(items: readonly DueItemLike[]): string {
	const count = (b: DueBucket) => items.filter((i) => i.bucket === b).length;
	const parts: string[] = [];
	if (count('overdue')) parts.push(`${count('overdue')} overdue`);
	if (count('today')) parts.push(`${count('today')} due today`);
	if (count('tomorrow')) parts.push(`${count('tomorrow')} due tomorrow`);
	return parts.length ? parts.join(' · ') : EMPTY_MESSAGE;
}

export function missingLabel(count: number): string | null {
	if (count <= 0) return null;
	return `${count} missing from earlier`;
}

/* ------------------------------------------------------------------ */
/* FlexTime card                                                       */
/* ------------------------------------------------------------------ */

export type FlexCardKind = 'confirmed' | 'planned' | 'cap_full' | 'open' | 'none' | 'unconnected';

export interface FlexCardAction {
	label: string;
	href: string;
}

export interface FlexCardView {
	kind: FlexCardKind;
	/** True only when Minga confirmed the registration (`confirmed === true`). */
	booked: boolean;
	/** The main line. */
	headline: string;
	/** Calm inline warning (crowded class), if any. */
	warning: string | null;
	/** Inline actions, in order. */
	actions: FlexCardAction[];
	/** Show the Minga contextual prompt (#46) instead of status. */
	showMingaPrompt: boolean;
}

/** "Tue, Dec 15" from `YYYY-MM-DD` (read as a calendar date, not a UTC instant). */
export function formatFlexDate(value: string | null): string | null {
	if (!value) return null;
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
	if (!m) return null;
	const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	if (Number.isNaN(d.getTime())) return null;
	return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function join(parts: (string | null | undefined)[]): string {
	return parts.map((p) => p?.trim()).filter((p): p is string => !!p).join(' · ');
}

export function flexTimeView(flex: FlexTimeLike): FlexCardView {
	const booked = flex.confirmed === true;
	const date = formatFlexDate(flex.next_date) ?? flex.next_label;
	const actions: FlexCardAction[] = [];
	const warning = flex.crowding_warning?.trim() || null;
	const pickHref = flex.next_date
		? `/flextime?pick=${encodeURIComponent(flex.next_date)}`
		: '/flextime';

	if (flex.needs_relogin) {
		actions.push({ label: 'Update Minga login', href: '/settings/minga' });
	}

	if (!flex.connected) {
		return {
			kind: 'unconnected',
			booked: false,
			headline: 'FlexTime',
			warning: null,
			actions,
			showMingaPrompt: flex.registration_open || !!flex.opens_at
		};
	}

	if (booked) {
		const room = flex.room?.trim() ? (/^(rm|room)\b/i.test(flex.room.trim()) ? flex.room.trim() : `Rm ${flex.room.trim()}`) : null;
		if (flex.registration_open) actions.push({ label: 'Change class', href: pickHref });
		return {
			kind: 'confirmed',
			booked: true,
			headline: `Next Flex: ${join([date, flex.activity_name, room, 'Booked'])}`,
			warning,
			actions,
			showMingaPrompt: false
		};
	}

	if (flex.prereg_status === 'cap_full') {
		const planned = flex.planned_pick?.trim();
		if (!actions.some((a) => a.label === 'Pick another class')) {
			actions.push({ label: 'Pick another class', href: pickHref });
		}
		if (planned) {
			if (warning && !actions.some((a) => a.label === 'Pick backup')) {
				actions.push({ label: 'Pick backup', href: pickHref });
			}
			return {
				kind: 'cap_full',
				booked: false,
				headline: date
					? `Next Flex: ${date} · Queue full — trying default: ${planned}`
					: `Queue full — trying default: ${planned}`,
				warning: warning ?? 'Pre-registration queue was full. Your default will try when seats open.',
				actions,
				showMingaPrompt: false
			};
		}
		return {
			kind: 'cap_full',
			booked: false,
			headline: date ? `Next Flex: ${date} · FlexTime queue full` : 'FlexTime queue full',
			warning: 'Not retrying and holding no spot. Choose another class in FlexTime.',
			actions,
			showMingaPrompt: false
		};
	}

	if (warning) actions.push({ label: 'Pick backup', href: pickHref });

	const planned = flex.planned_pick?.trim();
	if (planned) {
		return {
			kind: 'planned',
			booked: false,
			headline: `Planned: ${planned} (not registered yet)`,
			warning,
			actions,
			showMingaPrompt: false
		};
	}

	if (flex.registration_open) {
		actions.push({ label: 'Pick a class', href: pickHref });
		return { kind: 'open', booked: false, headline: join(['Next Flex', date, 'Registration is open']), warning, actions, showMingaPrompt: false };
	}

	return {
		kind: 'none',
		booked: false,
		headline: date ? `Next Flex: ${date} · Not registered` : 'No Flex coming up',
		warning,
		actions,
		showMingaPrompt: false
	};
}

/**
 * The page's h1. The top bar already says "Today", so on today the heading is the date; picking
 * another day gives that day's own heading.
 */
export function dayPageHeading(projected: { isToday: boolean; heading: string }, todayDateKey: string): string {
	if (!projected.isToday) return projected.heading;
	return todayDateKey ? formatFullDateLabel(todayDateKey) : projected.heading;
}

/**
 * When Today's sources last synced: the older of StudentVUE's and Classroom's, counting only the
 * ones that are connected. Never when Today itself was fetched. `null` while a connected source
 * hasn't synced.
 */
export function todaySyncedAt(
	studentvue: { connected: boolean; syncedAt: string | null },
	classroom: { connected: boolean; syncedAt: string | null }
): string | null {
	return oldestSyncedAt([studentvue, classroom]);
}
