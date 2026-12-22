import type {
	MingaActivity,
	MingaCrowding,
	MingaPeriod,
	MingaPeriodClass,
	MingaPick,
	MingaPreregistration
} from '../api/minga.ts';
import { keepTimeTogether } from '../format.ts';

/** How far ahead the server takes a pre-registration. */
export const PREREG_DAYS = 60;

/** The reader's calendar date `days` from `from`, as `YYYY-MM-DD`. */
export function isoDate(from: Date, days = 0): string {
	const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
	const two = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Returns a safe `https://` Minga (`minga.io` or `*.minga.io`) image URL for FlexTime thumbnails, or null. */
export function safeFlexImageUrl(raw: string | null | undefined): string | null {
	if (!raw) return null;
	const trimmed = raw.trim();
	if (!trimmed || trimmed.length > 500 || /[\s\u0000-\u001f\u007f]/.test(trimmed)) return null;
	try {
		const url = new URL(trimmed);
		const host = url.hostname.toLowerCase();
		if (
			url.protocol !== 'https:' ||
			!host ||
			url.username ||
			url.password ||
			url.port !== '' ||
			!(host === 'minga.io' || host.endsWith('.minga.io'))
		) {
			return null;
		}
		return url.href;
	} catch {
		return null;
	}
}

/**
 * Every class once, sorted by name. Saved picks go in too, so a choice that has dropped off
 * Minga's list still shows in its menu.
 */
export function classOptions(...lists: (readonly MingaPick[])[]): MingaPick[] {
	const byId = new Map<number, MingaPick>();
	for (const { activity_id, name, teacher, location, image_url } of lists.flat()) {
		const existing = byId.get(activity_id);
		if (!existing) {
			const pick: MingaPick = { activity_id, name, teacher, location };
			if (image_url) pick.image_url = image_url;
			byId.set(activity_id, pick);
		} else if (!existing.image_url && image_url) {
			existing.image_url = image_url;
		}
	}
	return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The classes chosen in a set of menus, in order, skipping the empty ones. */
export function chosenPicks(values: readonly string[], options: readonly MingaPick[]): MingaPick[] {
	return values.flatMap((value) => options.find((o) => String(o.activity_id) === value) ?? []);
}

/** The menu values for saved picks, one per menu. */
export function menuValues(picks: readonly MingaPick[], menus: number): string[] {
	return Array.from({ length: menus }, (_, i) => (picks[i] ? String(picks[i].activity_id) : ''));
}

/** Whether more students want a class by default, this one included, than it holds. */
export function isOversubscribed({ capacity, others_default }: MingaCrowding): boolean {
	return capacity !== null && others_default + 1 > capacity;
}

export const LOTTERY_EXPLANATION =
	'Random draw favoring students who didn’t get it last time. Pre-registering a date goes first, and a backup is worth setting.';

/** Short lottery fact with numbers when oversubscribed, e.g. "Lottery: 41 want 30 spots." */
export function lotterySummary(crowding: MingaCrowding): string {
	if (!isOversubscribed(crowding) || crowding.capacity === null) return '';
	const want = crowding.others_default + 1;
	const spots = crowding.capacity;
	return `Lottery: ${want} want ${spots} ${spots === 1 ? 'spot' : 'spots'}.`;
}

/** Full lottery warning shown inside the Default class modal. */
export function lotteryDetail(crowding: MingaCrowding): string {
	const summary = lotterySummary(crowding);
	return summary ? `${summary} ${LOTTERY_EXPLANATION}` : '';
}

/**
 * Splits text after each `@` and `.` so narrow screens can wrap an email at natural boundaries.
 * A loop, not a lookbehind regex: Safari before 16.4 fails to parse lookbehind, which would break
 * every module that imports this file.
 */
export function emailBreakSegments(value: string): string[] {
	const pieces: string[] = [];
	let start = 0;
	for (let i = 0; i < value.length; i++) {
		const ch = value.charAt(i);
		if (ch === '@' || ch === '.') {
			pieces.push(value.slice(start, i + 1));
			start = i + 1;
		}
	}
	if (start < value.length) pieces.push(value.slice(start));
	return pieces;
}

export type MingaSignInMode = 'connect' | 'inactive' | 'relogin';

/** Which state MingaSignIn shows: initial sign-in, 15-day inactivity resume, or refused password. */
export function mingaSignInMode(relogin: boolean, inactiveOff: boolean): MingaSignInMode {
	if (!relogin) return 'connect';
	return inactiveOff ? 'inactive' : 'relogin';
}

/** Where a pre-registration stands, in plain words. */
export function preregStatusText({ status, picks, signed_up_name: got }: MingaPreregistration): string {
	switch (status) {
		case 'waiting':
			return 'Waiting for registration to open';
		case 'signed_up':
			return got ? `Signed up for ${got}` : 'Signed up';
		case 'used_backup':
			return `${picks[0]?.name ?? 'Your first choice'} wasn’t available. Signed up for ${got ?? 'something else'}.`;
		case 'unavailable':
			return 'No seats yet — still trying. You can also pick one in Minga.';
		case 'cap_full':
			return 'Queue full — not retrying. Pick another class.';
		case 'already_signed_up':
			return `You were already signed up${got ? ` for ${got}` : ''}, so Raven left it.`;
	}
}

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** A school-local `HH:MM:SS` range in the reader's clock style, e.g. "10:15 – 10:50 AM". */
export function formatTimeRange(start: string, end: string): string {
	const at = (value: string) => {
		const m = /^(\d{1,2}):(\d{2})/.exec(value);
		return m ? new Date(2000, 0, 1, Number(m[1]), Number(m[2])) : null;
	};
	const from = at(start);
	const to = at(end);
	return from && to ? keepTimeTogether(clock.formatRange(from, to)) : '';
}

/** A `YYYY-MM-DD` date as the reader's calendar date (no timezone shift). */
function calendarDate(value: string): Date {
	const [year, month, day] = value.split('-').map(Number);
	return new Date(year, month - 1, day);
}

const dayHeading = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/** "Thursday, Dec 10", the heading above a day's periods. */
export function formatDayHeading(date: string): string {
	return dayHeading.format(calendarDate(date));
}

/** "Thu, Dec 10 · 12:46 – 1:41 PM" */
export function periodWhen({ date, start_time, end_time }: MingaPeriod): string {
	return [shortDay.format(calendarDate(date)), formatTimeRange(start_time, end_time)].filter(Boolean).join(' · ');
}

/** The line above a period: why it takes no sign-ups (`closed`), or until when it does. */
export function periodNotice({ open, self_signup, deadline }: MingaPeriod): { closed: boolean; text: string } {
	if (!self_signup) return { closed: true, text: 'No self sign-up' };
	if (!open) return { closed: true, text: 'Past deadline' };
	const [date, time] = (deadline ?? '').split('T');
	if (!time) return { closed: false, text: '' };
	const [hour, minute] = time.split(':').map(Number);
	return {
		closed: false,
		text: keepTimeTogether(`Register before ${shortDay.format(calendarDate(date))}, ${clock.format(new Date(2000, 0, 1, hour, minute))}`)
	};
}

/** Periods grouped by date, keeping their order. */
export function groupByDate(periods: readonly MingaPeriod[]): { date: string; periods: MingaPeriod[] }[] {
	const days = new Map<string, MingaPeriod[]>();
	for (const p of periods) days.set(p.date, [...(days.get(p.date) ?? []), p]);
	return [...days].map(([date, list]) => ({ date, periods: list }));
}

export type PeriodFilter = 'all' | 'enrolled' | 'not-enrolled';

export function filterPeriods(periods: readonly MingaPeriod[], filter: PeriodFilter): MingaPeriod[] {
	return periods.filter((p) => filter === 'all' || (p.registration !== null) === (filter === 'enrolled'));
}

/** "Thu, Dec 10", a compact chip label for a `YYYY-MM-DD` date. */
export function formatDateChip(date: string): string {
	return shortDay.format(calendarDate(date));
}

/**
 * Known upcoming FlexTime dates for pre-registration chips, sorted ascending within `[today, latest]`.
 * Uses self-signup periods (skipping already-closed periods on today) and `activities[].next_date`,
 * excluding dates where known periods exist but none allow self sign-up.
 */
export function upcomingFlexDates(
	periods: readonly Pick<MingaPeriod, 'date' | 'self_signup' | 'open'>[],
	activities: readonly Pick<MingaActivity, 'next_date'>[],
	today: string,
	latest: string
): string[] {
	const dates = new Set<string>();
	const selfSignupDates = new Set<string>();
	const knownPeriodDates = new Set<string>();

	for (const p of periods) {
		if (!p.date) continue;
		knownPeriodDates.add(p.date);
		if (!p.self_signup) continue;
		selfSignupDates.add(p.date);
		if (p.date < today || p.date > latest) continue;
		if (p.date === today && !p.open) continue;
		dates.add(p.date);
	}

	for (const a of activities) {
		const d = a.next_date;
		if (!d || d < today || d > latest) continue;
		if (knownPeriodDates.has(d) && !selfSignupDates.has(d)) continue;
		dates.add(d);
	}

	return [...dates].sort((a, b) => a.localeCompare(b));
}

/** Applies a just-submitted registration optimistically until the schedule refetch reconciles it. */
export function applyPendingRegistration(
	periods: readonly MingaPeriod[],
	periodId: number,
	chosen: Pick<MingaPeriodClass, 'activity_id' | 'name' | 'location' | 'image_url'>
): MingaPeriod[] {
	return periods.map((p) =>
		p.period_id === periodId
			? {
					...p,
					registration: {
						activity_id: chosen.activity_id,
						name: chosen.name,
						location: chosen.location,
						...(chosen.image_url !== undefined ? { image_url: chosen.image_url } : {}),
						locked: false
					}
				}
			: p
	);
}

/** Whether the Default class form has unsaved edits compared to when it opened. */
export function isDefaultFormDirty(
	initial: { values: readonly string[]; enabled: boolean },
	current: { values: readonly string[]; enabled: boolean }
): boolean {
	if (initial.enabled !== current.enabled) return true;
	if (initial.values.length !== current.values.length) return true;
	return initial.values.some((v, i) => v !== current.values[i]);
}

/** Whether the Pre-registration form has unsaved edits compared to when it opened. */
export function isPreregFormDirty(
	initial: { date: string; first: string; backup: string },
	current: { date: string; first: string; backup: string }
): boolean {
	return initial.date !== current.date || initial.first !== current.first || initial.backup !== current.backup;
}

/** "Mr. Melby · Room 214", skipping what Minga didn't give. */
export function classMeta({ teacher, location }: Pick<MingaPick, 'teacher' | 'location'>): string {
	return [teacher, location].filter(Boolean).join(' · ');
}

/** The classes whose name, teacher or room contain the search text. */
export function searchClasses<T extends MingaPick>(list: readonly T[], query: string): T[] {
	const needle = query.trim().toLowerCase();
	return list.filter((c) => `${c.name} ${c.teacher ?? ''} ${c.location ?? ''}`.toLowerCase().includes(needle));
}

/** Filters picker options by search query while excluding IDs already picked in other slots. */
export function filterPickerOptions<T extends MingaPick>(
	list: readonly T[],
	query: string,
	excludeIds: readonly number[] = []
): T[] {
	const excluded = excludeIds.length > 0 ? new Set(excludeIds) : null;
	const matched = searchClasses(list, query);
	return excluded ? matched.filter((c) => !excluded.has(c.activity_id)) : matched;
}

/** Filters period classes by search text and optional `onlyOpen` (hides full and restricted classes). */
export function filterPeriodClasses<T extends MingaPick & { full: boolean; restricted: boolean }>(
	list: readonly T[],
	query: string,
	onlyOpen: boolean
): T[] {
	const matched = searchClasses(list, query);
	return onlyOpen ? matched.filter((c) => !c.full && !c.restricted) : matched;
}

/** The pill on a pre-registration. */
export function preregStatusLabel(status: MingaPreregistration['status']): string {
	return {
		waiting: 'Pre-reg queued',
		signed_up: 'Signed up',
		used_backup: 'Used backup',
		unavailable: 'Not open',
		cap_full: 'Queue full',
		already_signed_up: 'Already signed up'
	}[status];
}

export type PreregStatusTone = 'neutral' | 'warn' | 'error';

/** Semantic tone for a pre-registration status pill and message (always paired with text). */
export function preregStatusTone(status: MingaPreregistration['status']): PreregStatusTone {
	if (status === 'cap_full') return 'error';
	if (status === 'unavailable') return 'warn';
	return 'neutral';
}
