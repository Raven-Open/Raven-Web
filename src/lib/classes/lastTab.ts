/** Remembers which tab each class was left on (per device). */

export type ClassTab = 'grades' | 'classwork' | 'announcements';

const KEY = 'raven-class-tabs';
/** The tab used most recently in any class, for classes not opened before. */
const ANY = '*';

function isTab(value: unknown): value is ClassTab {
	return value === 'grades' || value === 'classwork' || value === 'announcements';
}

function read(): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

export function lastTab(courseId: string): ClassTab | null {
	const saved = read();
	const value = saved[courseId] ?? saved[ANY];
	return isTab(value) ? value : null;
}

export function rememberTab(courseId: string, tab: ClassTab): void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...read(), [courseId]: tab, [ANY]: tab }));
	} catch {
		// The choice just isn't remembered.
	}
}
