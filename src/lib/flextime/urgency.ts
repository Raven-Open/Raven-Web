import type { MingaPeriod } from '../api/minga.ts';
import { keepTimeTogether } from '../format.ts';
import { periodNotice } from './helpers.ts';

/** Inside this window the deadline reads as a countdown with minutes ("Closes in 1 h 40 min"). */
export const COUNTDOWN_MINUTES_MAX = 6 * 60;
/** Up to this far out it is still a countdown, in whole hours ("Closes in 9 h"). Past it, the date is clearer. */
export const COUNTDOWN_HOURS_MAX = 24 * 60;

const deadlineClock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** School-local `YYYY-MM-DDTHH:MM[:SS]` read on the reader's clock, like the rest of FlexTime's times. */
function deadlineDate(deadline: string | null): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(deadline ?? '');
	if (!m) return null;
	return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

/** Remaining whole minutes rounded up, or null if the deadline is missing or already past. */
function remainingMinutes(deadline: string | null, now: Date): number | null {
	const at = deadlineDate(deadline);
	if (!at) return null;
	const minutes = Math.ceil((at.getTime() - now.getTime()) / 60_000);
	return minutes > 0 ? minutes : null;
}

/** Whether the deadline is within 6 hours (displayed at secondary tier instead of muted). */
export function isDeadlineUrgent(deadline: string | null, now: Date): boolean {
	const minutes = remainingMinutes(deadline, now);
	return minutes !== null && minutes <= COUNTDOWN_MINUTES_MAX;
}

/** Clock time of a deadline with a non-breaking space before AM/PM, e.g. "9:15\u00a0AM". */
export function deadlineClockTime(deadline: string | null): string | null {
	const at = deadlineDate(deadline);
	return at ? keepTimeTogether(deadlineClock.format(at)) : null;
}

/**
 * "Closes in 1 h 40 min" within 6 h, "Closes in 9 h" within a day, otherwise null (the caller shows
 * the date). Null too once the deadline has passed or when there isn't one.
 */
export function closesInText(deadline: string | null, now: Date): string | null {
	const minutes = remainingMinutes(deadline, now);
	if (minutes === null || minutes > COUNTDOWN_HOURS_MAX) return null;
	const hours = Math.floor(minutes / 60);
	if (minutes > COUNTDOWN_MINUTES_MAX) return `Closes in ${hours} h`;
	const rest = minutes % 60;
	if (hours === 0) return `Closes in ${rest} min`;
	return rest === 0 ? `Closes in ${hours} h` : `Closes in ${hours} h ${rest} min`;
}

/** The line above a period: why it takes no sign-ups, a countdown when it's close, else the closing date. */
export function deadlineNotice(period: MingaPeriod, now: Date): { closed: boolean; text: string } {
	const notice = periodNotice(period);
	if (notice.closed) return notice;
	const countdown = closesInText(period.deadline, now);
	return countdown ? { closed: false, text: countdown } : notice;
}

export interface DeadlineDetail {
	closed: boolean;
	/** True when open and within 6 hours of closing. */
	urgent: boolean;
	/** Primary deadline text ("Closes in 1 h 40 min", "Register before …", or closed reason). */
	text: string;
	/** Full absolute deadline string when `text` is a relative countdown; empty otherwise. */
	absoluteText: string;
	/** Short closing clock time (NBSP before AM/PM) when `text` is a countdown; null otherwise. */
	clockTime: string | null;
}

/** Full deadline presentation details for period cards (countdown urgency + absolute tooltip/time). */
export function deadlineDetail(period: MingaPeriod, now: Date): DeadlineDetail {
	const base = periodNotice(period);
	if (base.closed) {
		return { closed: true, urgent: false, text: base.text, absoluteText: '', clockTime: null };
	}
	const countdown = closesInText(period.deadline, now);
	if (!countdown) {
		return { closed: false, urgent: false, text: base.text, absoluteText: '', clockTime: null };
	}
	return {
		closed: false,
		urgent: isDeadlineUrgent(period.deadline, now),
		text: countdown,
		absoluteText: base.text,
		clockTime: deadlineClockTime(period.deadline)
	};
}

/** Whether the student can still register for it right now (it shows a Register button). */
export function needsRegistration(period: MingaPeriod): boolean {
	return period.self_signup && period.open && period.registration === null;
}

/**
 * Phone order: what can be registered for now goes first, soonest deadline first (no deadline
 * last, then by date and start time). Everything else keeps its order.
 */
export function splitOpenFirst(periods: readonly MingaPeriod[]): { openNow: MingaPeriod[]; rest: MingaPeriod[] } {
	const openNow = periods.filter(needsRegistration);
	const rest = periods.filter((p) => !needsRegistration(p));
	const key = (p: MingaPeriod) => p.deadline ?? '9999';
	openNow.sort(
		(a, b) =>
			key(a).localeCompare(key(b)) || a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time)
	);
	return { openNow, rest };
}
