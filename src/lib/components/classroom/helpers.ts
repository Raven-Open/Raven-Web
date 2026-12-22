/**
 * Pure helpers for the Classroom screens. No imports from `$lib` or Svelte so `node --test`
 * can run them directly.
 */
import { schoolDayKey } from '../../format.ts';

/** The only URL schemes Raven will put in an `href`. */
export function isSafeHttpUrl(value: string | null | undefined): boolean {
	return safeHttpUrl(value) !== null;
}

/** Returns the normalised URL when it is an absolute `http:`/`https:` URL, else `null`. */
export function safeHttpUrl(value: string | null | undefined): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (trimmed.length === 0 || trimmed.length > 2048) return null;
	// Reject control characters / whitespace inside the URL before parsing.
	if (/[\u0000-\u001f\u007f\s]/.test(trimmed)) return null;
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return null;
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
	if (!parsed.hostname) return null;
	return parsed.href;
}

/**
 * True for a Raven course row that comes from Google Classroom. The Classroom endpoints take
 * Raven's own course id (the server maps it to Google's), so no external id is needed here.
 */
export function isClassroomCourse(course: { source: string } | null | undefined): boolean {
	return course?.source === 'gc';
}

export interface TopicLike {
	topic_id: string;
	name: string;
}

export interface ItemLike {
	topic_id: string | null;
	title: string;
	item_type: string;
	due_at: string | null;
}

export interface TopicGroup<T extends ItemLike> {
	/** `null` for items without a topic. */
	topicId: string | null;
	name: string;
	items: T[];
}

export const NO_TOPIC_LABEL = 'No topic';

/** Groups by topic in the order Classroom listed them; items with no (or an unknown) topic go last. */
export function groupByTopic<T extends ItemLike>(topics: TopicLike[], items: T[]): TopicGroup<T>[] {
	const byTopic = new Map<string, T[]>();
	const loose: T[] = [];
	const known = new Set(topics.map((t) => t.topic_id));
	for (const item of items) {
		if (item.topic_id && known.has(item.topic_id)) {
			const list = byTopic.get(item.topic_id);
			if (list) list.push(item);
			else byTopic.set(item.topic_id, [item]);
		} else {
			loose.push(item);
		}
	}
	const groups: TopicGroup<T>[] = [];
	for (const topic of topics) {
		const list = byTopic.get(topic.topic_id);
		if (list && list.length > 0) groups.push({ topicId: topic.topic_id, name: topic.name, items: list });
	}
	if (loose.length > 0) groups.push({ topicId: null, name: NO_TOPIC_LABEL, items: loose });
	return groups;
}

export type TypeFilter = 'all' | 'assignment' | 'material' | 'question';

/** What the Classwork status filter offers: four buckets a student can tell apart. */
export type StatusFilter = 'all' | 'todo' | 'missing' | 'done' | 'ignored';

/** The detailed status a row's pill shows (see `itemStatusKey`). */
export type ItemStatusKey =
	| 'due_soon'
	| 'overdue'
	| 'missing'
	| 'not_turned_in'
	| 'turned_in'
	| 'returned'
	| 'ignored';

/**
 * Whether a row with this detailed status belongs under a filter. To do is open work that isn't
 * missing (due soon, overdue, not turned in); Done is turned in or returned. A row with no status
 * (a material, say) only shows under All.
 */
export function matchesStatusFilter(filter: StatusFilter, key: ItemStatusKey | null): boolean {
	if (filter === 'all') return true;
	switch (key) {
		case 'due_soon':
		case 'overdue':
		case 'not_turned_in':
			return filter === 'todo';
		case 'turned_in':
		case 'returned':
			return filter === 'done';
		case 'missing':
			return filter === 'missing';
		case 'ignored':
			return filter === 'ignored';
		default:
			return false;
	}
}

/** Returns the normalised URL when a material list has exactly one valid http(s) link, else `null`. */
export function singleMaterialUrl(materials: readonly { url?: string | null }[] | null | undefined): string | null {
	if (!materials || materials.length !== 1) return null;
	return safeHttpUrl(materials[0]?.url);
}

/**
 * Maps an item's `item_type` onto the three filters. The server sends lowercase slugs
 * (`assignment`, `short_answer`, `multiple_choice`, `material`); Google's own
 * `workType` names are accepted too.
 */
export function itemKind(itemType: string): Exclude<TypeFilter, 'all'> | 'other' {
	const t = itemType.toUpperCase();
	if (t === 'ASSIGNMENT') return 'assignment';
	if (
		t === 'SHORT_ANSWER' ||
		t === 'MULTIPLE_CHOICE' ||
		t === 'SHORT_ANSWER_QUESTION' ||
		t === 'MULTIPLE_CHOICE_QUESTION' ||
		t === 'QUESTION'
	) {
		return 'question';
	}
	if (t === 'COURSE_WORK_MATERIAL' || t === 'MATERIAL') return 'material';
	return 'other';
}

export function itemTypeLabel(itemType: string): string {
	switch (itemKind(itemType)) {
		case 'assignment':
			return 'Assignment';
		case 'question':
			return 'Question';
		case 'material':
			return 'Material';
		default:
			return 'Classwork';
	}
}

/** Filters by type and a case-insensitive title search. */
export function filterItems<T extends ItemLike>(items: T[], type: TypeFilter, query: string): T[] {
	const q = query.trim().toLowerCase();
	return items.filter((item) => {
		if (type !== 'all' && itemKind(item.item_type) !== type) return false;
		if (q && !item.title.toLowerCase().includes(q)) return false;
		return true;
	});
}

export interface LinkDraft {
	title: string;
	url: string;
}

export interface LinkCheck {
	ok: boolean;
	/** One message per bad row (same index as the input), or `null` when the row is fine. */
	errors: (string | null)[];
	/** Cleaned rows (trimmed, normalised URL). Only meaningful when `ok`. */
	links: { title: string; url: string }[];
}

export const MAX_LINKS = 20;

/** Validates the personal study links: every row needs an `http(s)` URL; a missing title falls back to the host. */
export function checkLinks(drafts: LinkDraft[]): LinkCheck {
	const errors: (string | null)[] = [];
	const links: { title: string; url: string }[] = [];
	for (const d of drafts) {
		const url = safeHttpUrl(d.url);
		if (url === null) {
			errors.push('Enter a full link starting with http:// or https://.');
			continue;
		}
		errors.push(null);
		const title = d.title.trim() || new URL(url).hostname;
		links.push({ title: title.slice(0, 200), url });
	}
	let ok = errors.every((e) => e === null);
	if (drafts.length > MAX_LINKS) ok = false;
	return { ok, errors, links };
}

function pad(n: number): string {
	return String(n).padStart(2, '0');
}

/** ISO timestamp → value for `<input type="datetime-local">` in the viewer's timezone. */
export function isoToLocalInput(iso: string | null | undefined): string {
	if (!iso) return '';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '';
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** `datetime-local` value (viewer's timezone) → ISO timestamp, or `null` when empty/invalid. */
export function localInputToIso(value: string): string | null {
	if (!value) return null;
	const d = new Date(value);
	return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export type SubmissionTone = 'done' | 'open' | 'neutral';

/** Student-facing label for Classroom's `submissionState`; `null` when there is nothing to show. */
export function submissionInfo(state: string | null | undefined): { label: string; tone: SubmissionTone } | null {
	if (!state) return null;
	switch (state.toUpperCase()) {
		case 'TURNED_IN':
			return { label: 'Turned in', tone: 'done' };
		case 'RETURNED':
			return { label: 'Returned', tone: 'done' };
		case 'NEW':
		case 'CREATED':
		case 'RECLAIMED_BY_STUDENT':
			return { label: 'Not turned in', tone: 'open' };
		default:
			return { label: state.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), tone: 'neutral' };
	}
}

export const GC_OVERDUE_TO_MISSING_DAYS = 7;
export const GC_MISSING_MUTE_DAYS = 14;
export const DUE_SOON_DAYS = 3;
const DAY_MS = 86_400_000;

function civilDayNumber(dateKey: string): number {
	const [y, m, d] = dateKey.split('-').map(Number);
	return Math.floor(Date.UTC(y, m - 1, d, 12, 0, 0) / DAY_MS);
}

export type ClassroomBadgeTone = 'done' | 'error' | 'warn' | 'muted' | 'neutral';

export interface ClassroomDueBadge {
	label: string;
	tone: ClassroomBadgeTone;
}

export interface SvScoreLike {
	is_missing?: boolean;
	is_late?: boolean;
	is_excused?: boolean;
	points_earned?: number | null;
	percent?: number | null;
	score?: string | null;
}

/** True when a linked StudentVUE summary has a recorded score and is not marked missing. */
export function hasSvScore(summary: SvScoreLike | null | undefined): boolean {
	if (!summary || summary.is_missing) return false;
	return (
		(typeof summary.points_earned === 'number' && Number.isFinite(summary.points_earned)) ||
		(typeof summary.percent === 'number' && Number.isFinite(summary.percent)) ||
		Boolean(summary.score?.trim())
	);
}

/**
 * Badge shown on a Classwork row (using whole Pacific calendar days):
 * - Turned in / Returned -> `done`
 * - Past due and not done -> `Missing` (`error` when SV marks missing or 7–14 calendar days overdue
 *   without a SV score, `muted` when > 14 calendar days overdue without SV missing OR when a
 *   non-missing SV score exists), else `Overdue` (`error`)
 * - Upcoming within 3 calendar days and not done -> `Due soon` (`warn`)
 * - Otherwise the mapped submission state (`neutral`), or `null`.
 */
export function classroomDueBadge(
	dueAt: string | null | undefined,
	submissionState: string | null | undefined,
	linkedSvMissing = false,
	now = Date.now(),
	linkedSvScored = false
): ClassroomDueBadge | null {
	const info = submissionInfo(submissionState);
	if (info?.tone === 'done') return { label: info.label, tone: 'done' };

	if (dueAt) {
		const due = new Date(dueAt).getTime();
		if (!Number.isNaN(due)) {
			const dueDayNum = civilDayNumber(schoolDayKey(new Date(due)));
			const todayDayNum = civilDayNumber(schoolDayKey(new Date(now)));
			if (due < now) {
				const daysLate = todayDayNum - dueDayNum;
				if (linkedSvMissing) {
					return { label: 'Missing', tone: 'error' };
				}
				if (daysLate >= GC_OVERDUE_TO_MISSING_DAYS) {
					if (daysLate > GC_MISSING_MUTE_DAYS || linkedSvScored) {
						return { label: 'Missing', tone: 'muted' };
					}
					return { label: 'Missing', tone: 'error' };
				}
				return { label: 'Overdue', tone: 'error' };
			}
			const daysAhead = dueDayNum - todayDayNum;
			if (daysAhead >= 0 && daysAhead <= DUE_SOON_DAYS) {
				return { label: 'Due soon', tone: 'warn' };
			}
		}
	}

	if (linkedSvMissing) return { label: 'Missing', tone: 'error' };
	if (info) return { label: info.label, tone: 'neutral' };
	return null;
}

/** Severity rank for Classwork status pills: higher = worse. */
function badgeSeverity(badge: ClassroomDueBadge): number {
	const label = badge.label.toLowerCase();
	if (label === 'missing' && badge.tone === 'error') return 6;
	if (label === 'overdue') return 5;
	if (label === 'late') return 4;
	if (label === 'missing' && badge.tone === 'muted') return 3;
	if (label === 'due soon') return 2;
	if (label === 'not turned in') return 1;
	if (label === 'excused') return 0;
	if (badge.tone === 'done') return 0;
	return 1;
}

/**
 * Unifies Classroom's status badge with any StudentVUE status flags (`is_missing`, `is_late`,
 * `is_excused`) so a Classwork row shows at most one status pill:
 * - Same state on both -> show 1
 * - Different states -> show the worse one
 */
export function resolveClassworkStatusBadge(
	classroomBadge: ClassroomDueBadge | null,
	svSummary: SvScoreLike | null | undefined
): ClassroomDueBadge | null {
	const candidates: ClassroomDueBadge[] = [];
	if (classroomBadge) candidates.push(classroomBadge);
	if (svSummary?.is_missing) candidates.push({ label: 'Missing', tone: 'error' });
	if (svSummary?.is_late) candidates.push({ label: 'Late', tone: 'neutral' });
	if (svSummary?.is_excused) candidates.push({ label: 'Excused', tone: 'neutral' });
	if (candidates.length === 0) return null;

	let best = candidates[0];
	let bestRank = badgeSeverity(best);
	for (let i = 1; i < candidates.length; i++) {
		const next = candidates[i];
		const rank = badgeSeverity(next);
		if (rank > bestRank) {
			best = next;
			bestRank = rank;
		}
	}
	return best;
}

export interface ClassworkBadgeState {
	badge: ClassroomDueBadge | null;
	/** True when StudentVUE `Late`/`Excused` pills should stay hidden because `badge` already unifies them. */
	hideSvFlags: boolean;
	/** True when Raven's own Overdue / Missing / Due soon badge was replaced by `"Ignored"`. */
	suppressed: boolean;
}

const RAVEN_IGNORABLE_BADGE_LABELS = new Set(['Overdue', 'Missing', 'Due soon']);

/**
 * Resolves the Classwork status pill(s) for an item, honoring `ignored` while:
 * - Manual ignore (`ignored && !ignoredByRule`) shows `"Ignored"` even when StudentVUE flags `Missing`.
 * - Automatic rule ignore (`ignored && ignoredByRule`) never hides StudentVUE's `Missing` flag.
 * - Never hiding `Turned in` / `Returned`.
 * - Replacing Raven's own `Overdue` / `Missing` / `Due soon` (or open) badge with `"Ignored"`,
 *   while keeping StudentVUE's `Late` and `Excused` pills visible (N1).
 */
export function resolveClassworkBadgeState(
	classroomBadge: ClassroomDueBadge | null,
	svSummary: SvScoreLike | null | undefined,
	ignored = false,
	ignoredByRule = false
): ClassworkBadgeState {
	const svMissing = svSummary?.is_missing ?? false;
	const isDone = classroomBadge?.tone === 'done';
	const canOverrideSvMissing = !ignoredByRule;
	if (ignored && (!svMissing || canOverrideSvMissing) && !isDone) {
		const hasSvLateOrExcused = Boolean(svSummary?.is_late || svSummary?.is_excused);
		const replacesRaven =
			classroomBadge === null ||
			RAVEN_IGNORABLE_BADGE_LABELS.has(classroomBadge.label) ||
			classroomBadge.label === 'Not turned in';
		if (replacesRaven) {
			return {
				badge: { label: 'Ignored', tone: 'muted' },
				hideSvFlags: !hasSvLateOrExcused,
				suppressed: true
			};
		}
	}
	return {
		badge: resolveClassworkStatusBadge(classroomBadge, svSummary),
		hideSvFlags: true,
		suppressed: false
	};
}

/**
 * Maps a Classwork row onto its filterable status key using `submissionInfo`, `ignored`, and
 * `classroomDueBadge`, so filtering always matches the exact status shown on the row (N2).
 * Manual ignore classifies under `'ignored'` even when StudentVUE flags `Missing`;
 * automatic rule ignore never hides StudentVUE `Missing`.
 */
export function itemStatusKey(
	dueAt: string | null | undefined,
	submissionState: string | null | undefined,
	linkedSvMissing = false,
	now = Date.now(),
	ignored = false,
	ignoredByRule = false
): ItemStatusKey | null {
	const info = submissionInfo(submissionState);
	if (info?.label === 'Returned') return 'returned';
	if (info?.label === 'Turned in') return 'turned_in';
	if (ignored && (!linkedSvMissing || !ignoredByRule)) return 'ignored';
	const badge = classroomDueBadge(dueAt, submissionState, linkedSvMissing, now);
	switch (badge?.label) {
		case 'Missing':
			return 'missing';
		case 'Overdue':
			return 'overdue';
		case 'Due soon':
			return 'due_soon';
		case 'Not turned in':
			return 'not_turned_in';
		default:
			return null;
	}
}

/** True when the due time has passed and the student hasn't turned the work in. */
export function isOverdue(dueAt: string | null | undefined, state: string | null | undefined, now = Date.now()): boolean {
	if (!dueAt) return false;
	const due = new Date(dueAt).getTime();
	if (Number.isNaN(due) || due >= now) return false;
	const info = submissionInfo(state);
	return info === null || info.tone === 'open';
}

/**
 * The description to store for a personal edit: `null` when it is empty or identical to Classroom's
 * own text (so an untouched box never creates an "edit").
 */
export function normalizeDescription(draft: string, original: string | null | undefined): string | null {
	const value = draft.replace(/\r\n/g, '\n').trim();
	if (value === '') return null;
	if (value === (original ?? '').replace(/\r\n/g, '\n').trim()) return null;
	return value;
}
