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

/**
 * The one muted line under a class card's grade: missing work first, then "N upcoming", then the
 * teacher and period. While the due-soon strip is on the card its items already say what's coming,
 * so a count that can disagree with the strip ("3 upcoming" over one entry) is left out.
 */
export function cardSecondaryLine(
	course: { missing_count: number; upcoming_count: number; teacher?: string | null; period?: string | null },
	stripShown: boolean
): { text: string; error?: boolean } | null {
	if (course.missing_count > 0) return { text: `${course.missing_count} missing`, error: true };
	if (course.upcoming_count > 0 && !stripShown) return { text: `${course.upcoming_count} upcoming` };
	const meta = [course.teacher, course.period ? `Period ${course.period}` : null].filter(Boolean).join(' · ');
	return meta ? { text: meta } : null;
}

/**
 * The one muted line of a row card, which has no due-soon strip: missing work first, then the first
 * item due today or tomorrow (with how many more), then "N upcoming", then the teacher and period.
 * `upcoming` is `upcomingDueForCourse`'s list, today first.
 */
export function compactCardSecondaryLine(
	course: Parameters<typeof cardSecondaryLine>[0],
	upcoming: readonly Pick<DueItemForCourse, 'title' | 'bucket'>[]
): { text: string; error?: boolean } | null {
	const next = upcoming[0];
	if (course.missing_count > 0 || !next) return cardSecondaryLine(course, false);
	const when = next.bucket === 'today' ? 'Due today' : 'Due tomorrow';
	const more = upcoming.length > 1 ? ` (+${upcoming.length - 1})` : '';
	return { text: `${when} · ${next.title}${more}` };
}
