/**
 * Removing a pre-registration gives up a first-come, first-served place, so the delete is sent only
 * after the Undo toast ends without Undo (`onExpire`). Until then the row is hidden, not deleted.
 * These are the pure pieces; the timing itself is `ToastController` (`$lib/ui/toast`).
 */

/** Dates whose removal is waiting on the toast (or in flight). */
export type HiddenDates = Readonly<Record<string, true>>;

export function hideDate(hidden: HiddenDates, date: string): HiddenDates {
	return { ...hidden, [date]: true };
}

export function showDate(hidden: HiddenDates, date: string): HiddenDates {
	const { [date]: _gone, ...rest } = hidden;
	return rest;
}

/** The rows to show: everything except dates whose removal is pending. */
export function visibleByDate<T extends { date: string }>(items: readonly T[], hidden: HiddenDates): T[] {
	return items.filter((item) => !hidden[item.date]);
}

/** The toast text, given the already-formatted date ("Dec 30"). */
export function removedMessage(dateLabel: string): string {
	return `Removed ${dateLabel}.`;
}
