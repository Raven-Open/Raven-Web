/** Display helpers. Numbers go through tabular-nums in the UI. */

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const dateWithYear = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function formatDateTime(value: string | null | undefined): string {
	if (!value) return '';
	const d = new Date(value);
	return Number.isNaN(d.getTime()) ? '' : dateTime.format(d);
}

const timeOnly = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const monthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** Short "how fresh" stamp: just the time if it was today, otherwise the day. */
export function formatSynced(value: string | null | undefined, now = new Date()): string {
	if (!value) return '';
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return '';
	return d.toDateString() === now.toDateString() ? timeOnly.format(d) : monthDay.format(d);
}

/** `YYYY-MM-DD` (or an ISO timestamp) shown as a calendar date without a timezone shift. */
export function formatDate(value: string | null | undefined, withYear = false): string {
	if (!value) return '';
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
	const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
	if (Number.isNaN(d.getTime())) return value;
	return (withYear ? dateWithYear : dateOnly).format(d);
}

/** Percent with at most `places` decimals, no trailing zeros ("87.5%", "90%"). */
export function formatPercent(value: number | null | undefined, places = 2): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return '—';
	const rounded = Number(value.toFixed(places));
	return `${rounded}%`;
}

/** An assignment name as shown in the UI; blank names read "No title". */
export function assignmentTitle(name: string | null | undefined): string {
	const trimmed = name?.trim();
	return trimmed ? trimmed : 'No title';
}

export function formatPoints(value: number | null | undefined): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return '—';
	return String(Number(value.toFixed(2)));
}

/** "+1.3" / "−0.5" for a delta in percentage points. */
export function formatDelta(value: number): string {
	const rounded = Number(Math.abs(value).toFixed(2));
	if (rounded === 0) return '0';
	return `${value > 0 ? '+' : '−'}${rounded}`;
}

const SCHOOL_TZ = 'America/Los_Angeles';
const schoolDateParts = new Intl.DateTimeFormat('en-CA', {
	timeZone: SCHOOL_TZ,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});
const schoolMonthDay = new Intl.DateTimeFormat('en-US', {
	timeZone: SCHOOL_TZ,
	month: 'short',
	day: 'numeric'
});
const schoolTime24 = new Intl.DateTimeFormat('en-GB', {
	timeZone: SCHOOL_TZ,
	hour: '2-digit',
	minute: '2-digit',
	hour12: false
});
const schoolTime12 = new Intl.DateTimeFormat('en-US', {
	timeZone: SCHOOL_TZ,
	hour: 'numeric',
	minute: '2-digit',
	hour12: true
});

export function schoolDayKey(d: Date): string {
	return schoolDateParts.format(d);
}

/**
 * Compact due-date label in school time (`America/Los_Angeles`).
 * - `11:59 PM` renders as `EOD`.
 * - Past-day overdue items omit the time (`Due Dec 11`).
 * - Same-day items (including earlier today) keep the time (`Due Today, EOD` or `EOD`).
 * - Date-only `YYYY-MM-DD` strings never shift timezone and omit time.
 * - With `timeOnly: true`, returns only `EOD` / `8:30 AM` (or `''` for date-only values).
 */
export function formatDueCompact(
	iso: string | null | undefined,
	options: {
		now?: Date;
		includeDuePrefix?: boolean;
		dateOnly?: boolean;
		shortToday?: boolean;
		timeOnly?: boolean;
	} = {}
): string {
	if (!iso) return '';
	const prefix = options.includeDuePrefix ? 'Due ' : '';
	const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
	if (dateMatch) {
		if (options.timeOnly) return '';
		const year = Number(dateMatch[1]);
		const month = Number(dateMatch[2]);
		const day = Number(dateMatch[3]);
		// Noon UTC avoids any DST/TZ boundary shift when formatting the calendar date.
		const safeDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
		if (Number.isNaN(safeDate.getTime())) return '';
		return `${prefix}${schoolMonthDay.format(safeDate)}`;
	}

	const due = new Date(iso);
	if (Number.isNaN(due.getTime())) return '';

	const now = options.now ?? new Date();
	const dueKey = schoolDayKey(due);
	const todayKey = schoolDayKey(now);
	const dayLabel = schoolMonthDay.format(due);

	if (options.timeOnly) {
		if (options.dateOnly) return '';
		const parts24 = schoolTime24.formatToParts(due);
		const hour24 = Number(parts24.find((p) => p.type === 'hour')?.value ?? -1);
		const minute24 = Number(parts24.find((p) => p.type === 'minute')?.value ?? -1);
		return hour24 === 23 && minute24 === 59 ? 'EOD' : schoolTime12.format(due);
	}

	if (options.dateOnly || dueKey < todayKey) {
		return `${prefix}${dayLabel}`;
	}

	const parts24 = schoolTime24.formatToParts(due);
	const hour24 = Number(parts24.find((p) => p.type === 'hour')?.value ?? -1);
	const minute24 = Number(parts24.find((p) => p.type === 'minute')?.value ?? -1);
	const timeLabel = hour24 === 23 && minute24 === 59 ? 'EOD' : schoolTime12.format(due);

	if (dueKey === todayKey) {
		if (options.shortToday) return timeLabel;
		return `${prefix}Today, ${timeLabel}`;
	}

	return `${prefix}${dayLabel}, ${timeLabel}`;
}
