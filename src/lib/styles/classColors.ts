/**
 * Curated class color palette and resolution helpers.
 * Pure module (no Svelte or `$lib` imports) so `node --test` can run it directly.
 */

export type ClassColorId =
	| 'bio'
	| 'history'
	| 'math'
	| 'art'
	| 'english'
	| 'teal'
	| 'amber'
	| 'slate';

export interface ClassColorOption {
	id: ClassColorId;
	label: string;
	cssVar: string;
}

export const CLASS_COLOR_OPTIONS: readonly ClassColorOption[] = [
	{ id: 'bio', label: 'Forest', cssVar: 'var(--color-class-bio)' },
	{ id: 'history', label: 'Umber', cssVar: 'var(--color-class-history)' },
	{ id: 'math', label: 'Navy', cssVar: 'var(--color-class-math)' },
	{ id: 'art', label: 'Plum', cssVar: 'var(--color-class-art)' },
	{ id: 'english', label: 'Indigo', cssVar: 'var(--color-class-english)' },
	{ id: 'teal', label: 'Teal', cssVar: 'var(--color-class-teal)' },
	{ id: 'amber', label: 'Amber', cssVar: 'var(--color-class-amber)' },
	{ id: 'slate', label: 'Slate', cssVar: 'var(--color-class-slate)' }
];

const VALID_IDS = new Set<string>(CLASS_COLOR_OPTIONS.map((o) => o.id));

export function isClassColorId(value: string | null | undefined): value is ClassColorId {
	return typeof value === 'string' && VALID_IDS.has(value);
}

const SUBJECT_KEYWORDS: readonly [RegExp, ClassColorId][] = [
	[/\b(pe|phys\s*ed|physical\s+ed\w*|health|wellness|athlet)/i, 'amber'],
	[/\b(bio|chem|phys(?:ic)?|sci|science|environment|anatomy|geolog)/i, 'bio'],
	[/\b(hist|histor|social|gov|econ|geograph|civics|psych)/i, 'history'],
	[/\b(math|calc|alg|algebra|geometr|stat|trig)/i, 'math'],
	[/\b(art|music|band|choir|orchestra|ensemble|drama|theat|dance|photo|design)/i, 'art'],
	[/\b(eng|english|lit|writing|compos|journal|speech|lang|language|span|spanish|fren|french|latin|mandarin)/i, 'english'],
	[/\b(cs|compsci|computer|coding|tech|engineer)/i, 'teal']
];

/** Default subject-based color ID for a class name. Falls back to `slate`. */
export function defaultClassColorId(className: string): ClassColorId {
	for (const [pattern, id] of SUBJECT_KEYWORDS) {
		if (pattern.test(className)) return id;
	}
	return 'slate';
}

/** Resolves the CSS variable for a class color, preferring a valid user override. */
export function resolveClassColorVar(
	courseId: string,
	className: string,
	overrides: Record<string, string>
): string {
	const override = overrides[courseId];
	const id = isClassColorId(override) ? override : defaultClassColorId(className);
	return `var(--color-class-${id})`;
}

/**
 * Same as `resolveClassColorVar` for places that only know a class name (attendance, FlexTime).
 * Finds the course by exact name so the student's pick still applies; otherwise the default.
 */
export function resolveClassColorVarByName(
	className: string,
	courses: readonly { id: string; name: string }[],
	overrides: Record<string, string>
): string {
	const course = courses.find((c) => c.name === className);
	return resolveClassColorVar(course?.id ?? '', className, overrides);
}

/** Sanitizes a course ID for safe use in CSS `view-transition-name`. */
export function classTitleTransitionName(courseId: string): string {
	return `class-title-${courseId.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
}

/** Sanitizes an assignment/material/SV id for CSS `view-transition-name`. */
export function itemTitleTransitionName(kind: 'gc' | 'material' | 'sv', id: string): string {
	return `asg-title-${kind}-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
}

/** Derives a moving-title transition name from an internal assignment/material/SV href, or `null`. */
export function transitionNameFromHref(href: string | null | undefined): string | null {
	if (!href) return null;
	const m = /\/classes\/[^/]+\/(assignments|materials|sv)\/([^/?#]+)/.exec(href);
	if (!m) return null;
	const kind = m[1] === 'assignments' ? 'gc' : m[1] === 'materials' ? 'material' : 'sv';
	let id = m[2];
	try {
		id = decodeURIComponent(id);
	} catch {
		/* keep raw */
	}
	return itemTitleTransitionName(kind, id);
}
