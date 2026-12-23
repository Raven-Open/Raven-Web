import type { MingaPeriod } from '../api/minga.ts';
import { periodNotice } from './helpers.ts';

/** Inside this window the deadline reads as a countdown with minutes ("Closes in 1 h 40 min"). */
export const COUNTDOWN_MINUTES_MAX = 6 * 60;
/** Up to this far out it is still a countdown, in whole hours ("Closes in 9 h"). Past it, the date is clearer. */
export const COUNTDOWN_HOURS_MAX = 24 * 60;

/** School-local `YYYY-MM-DDTHH:MM[:SS]` read on the reader's clock, like the rest of FlexTime's times. */
function deadlineDate(deadline: string | null): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(deadline ?? '');
	if (!m) return null;
	return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

/**
 * "Closes in 1 h 40 min" within 6 h, "Closes in 9 h" within a day, otherwise null (the caller shows
 * the date). Null too once the deadline has passed or when there isn't one.
 */
export function closesInText(deadline: string | null, now: Date): string | null {
	const at = deadlineDate(deadline);
	if (!at) return null;
	const minutes = Math.ceil((at.getTime() - now.getTime()) / 60_000);
	if (minutes <= 0 || minutes > COUNTDOWN_HOURS_MAX) return null;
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
