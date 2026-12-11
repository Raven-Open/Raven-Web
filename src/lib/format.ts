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
