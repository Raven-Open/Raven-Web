/**
 * Pure helpers for the Today screen (#24, #41, #58). No Svelte, no `$lib` imports, so
 * `node --test` can run them. Today shows only what's due and FlexTime: never a grade, a
 * percentage or a letter, and never "Booked" unless Minga confirmed it.
 */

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

/** "3:00 PM" for today and tomorrow, "Mon" for an overdue item. */
export function formatDueTime(dueAt: string | null, bucket: DueBucket): string {
	if (!dueAt) return '';
	const d = new Date(dueAt);
	if (Number.isNaN(d.getTime())) return '';
	if (bucket === 'overdue') return d.toLocaleDateString('en-US', { weekday: 'short' });
	return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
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
	return count === 1 ? '1 missing assignment' : `${count} missing assignments`;
}

/* ------------------------------------------------------------------ */
/* FlexTime card                                                       */
/* ------------------------------------------------------------------ */

export type FlexCardKind = 'confirmed' | 'planned' | 'open' | 'none' | 'unconnected';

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
		if (flex.registration_open) actions.push({ label: 'Change class', href: '/flextime' });
		return {
			kind: 'confirmed',
			booked: true,
			headline: `Next Flex: ${join([date, flex.activity_name, room, 'Booked'])}`,
			warning,
			actions,
			showMingaPrompt: false
		};
	}

	if (warning) actions.push({ label: 'Pick backup', href: '/flextime' });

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
		actions.push({ label: 'Pick a class', href: '/flextime' });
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
