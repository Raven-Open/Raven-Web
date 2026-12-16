/**
 * Pure helpers for the Classes cards: subject icon choice and the "due soon" strip.
 * No Svelte, no `$lib` imports, so `node --test --experimental-strip-types` runs them directly.
 */

export type ClassIcon = 'bio' | 'history' | 'math' | 'art' | 'english' | 'school';

const KEYWORDS: [RegExp, ClassIcon][] = [
	[/\b(physical\s+ed\w*|pe)\b/i, 'school'],
	[/\b(computer\s+science|comp\s*sci|compsci|coding|engineer)/i, 'math'],
	[/\b(political\s+science|histor|social|gov|econ|geograph|civics|psych)/i, 'history'],
	[/\b(bio|chem|phys(?:ic)?|science|environment|anatomy|geolog)/i, 'bio'],
	[/\b(math|algebra|geometr|calc|stat|trig)/i, 'math'],
	[/\b(art|music|band|choir|orchestra|ensemble|drama|theat|dance|photo|design)/i, 'art'],
	[/\b(english|lit|writing|compos|journal|speech|language|spanish|french|latin|mandarin)/i, 'english']
];

/** Subject icon for a class: keyword match, or a generic school icon when no subject matches. */
export function classIcon(name: string): ClassIcon {
	for (const [pattern, icon] of KEYWORDS) {
		if (pattern.test(name)) return icon;
	}
	return 'school';
}

export interface DueItemForCourse {
	id: string;
	course_id: string;
	title: string;
	bucket: string;
	due_at?: string | null;
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isStillUpcomingToday(item: Pick<DueItemForCourse, 'bucket' | 'due_at'>, nowMs?: number): boolean {
	if (item.bucket !== 'today') return false;
	if (nowMs === undefined || !item.due_at) return true;
	const trimmed = item.due_at.trim();
	if (DATE_ONLY_RE.test(trimmed)) return true;
	const ms = Date.parse(trimmed);
	return !Number.isFinite(ms) || ms >= nowMs;
}

/** Items due today (not yet past due time) or tomorrow for a class (or any class paired with it): today first, then tomorrow. */
export function upcomingDueForCourse<T extends DueItemForCourse>(
	course: { id: string; linked_course_ids?: string[] },
	dueItems: readonly T[],
	nowMs?: number
): T[] {
	const ids = new Set([course.id, ...(course.linked_course_ids ?? [])]);
	const mine = dueItems.filter((i) => ids.has(i.course_id));
	return [
		...mine.filter((i) => isStillUpcomingToday(i, nowMs)),
		...mine.filter((i) => i.bucket === 'tomorrow')
	];
}
