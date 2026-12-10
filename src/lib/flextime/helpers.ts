/** Returns a copy with the item at `index` swapped one place up (-1) or down (+1). */
export function moveItem<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
	const next = [...list];
	const to = index + by;
	if (index < 0 || index >= next.length || to < 0 || to >= next.length) return next;
	[next[index], next[to]] = [next[to], next[index]];
	return next;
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
