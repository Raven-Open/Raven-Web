import type { MingaCrowding, MingaPick, MingaPreregistration } from '../api/minga.ts';

/** How far ahead the server takes a pre-registration. */
export const PREREG_DAYS = 60;

/** The reader's calendar date `days` from `from`, as `YYYY-MM-DD`. */
export function isoDate(from: Date, days = 0): string {
	const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
	const two = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/**
 * Every class once, sorted by name. Saved picks go in too, so a choice that has dropped off
 * Minga's list still shows in its menu.
 */
export function classOptions(...lists: (readonly MingaPick[])[]): MingaPick[] {
	const byId = new Map<number, MingaPick>();
	for (const { activity_id, name, teacher, location } of lists.flat()) {
		if (!byId.has(activity_id)) byId.set(activity_id, { activity_id, name, teacher, location });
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
			return 'None of your choices are open. Pick one in Minga; Raven will keep trying.';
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
	return from && to ? clock.formatRange(from, to) : '';
}
