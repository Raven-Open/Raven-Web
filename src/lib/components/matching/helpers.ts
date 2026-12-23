/**
 * Pure helpers for the matching UI. Only type imports plus the dependency-free `format.ts`,
 * so `node --test` can run them directly.
 */
import { assignmentTitle } from '../../format.ts';
import { formatAssignmentScore } from '../../grades/assignmentScore.ts';
import type {
	AssignmentMatchingResponse,
	AssignmentSuggestionDto,
	CourseMatchingResponse,
	CourseSuggestionDto,
	MatchGcCourse,
	MatchSource,
	MatchSvCourse,
	SvAssignmentSummary
} from '../../api/matching.ts';

/** Stable identity of a suggested or linked course pair. */
export function coursePairKey(p: { sv_course_id: string; gc_course_id: string }): string {
	return JSON.stringify([p.sv_course_id, p.gc_course_id]);
}

/** Stable identity of an assignment pair; `AssignmentSuggestionsBar`'s `busyKey` uses it. */
export function assignmentPairKey(p: {
	sv_course_id: string;
	sv_assignment_id: string;
	gc_course_id: string;
	gc_coursework_id: string;
}): string {
	return JSON.stringify([p.sv_course_id, p.sv_assignment_id, p.gc_course_id, p.gc_coursework_id]);
}

export interface SvCourseGroup {
	course: MatchSvCourse;
	linked: { course: MatchGcCourse; source: MatchSource }[];
	/** Classroom courses not linked to any StudentVUE class yet. */
	available: MatchGcCourse[];
}

export interface GroupedCourses {
	groups: SvCourseGroup[];
	classroomOnly: MatchGcCourse[];
	suggestions: { dto: CourseSuggestionDto; sv: MatchSvCourse; gc: MatchGcCourse }[];
}

function courseScore(svId: string, gcId: string, data: CourseMatchingResponse): number {
	const key = `${svId}|${gcId}`;
	const direct = data.pair_scores?.[key];
	if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
	const sug = data.suggestions.find((s) => s.sv_course_id === svId && s.gc_course_id === gcId);
	return sug && Number.isFinite(sug.score) ? sug.score : 0;
}

/** Sorts candidate StudentVUE courses for a Classroom class by descending match score, then name. */
export function rankSvForGc(
	gcId: string,
	unlinkedSv: readonly MatchSvCourse[],
	data: CourseMatchingResponse
): MatchSvCourse[] {
	return [...unlinkedSv].sort((a, b) => {
		const diff = courseScore(b.id, gcId, data) - courseScore(a.id, gcId, data);
		if (diff !== 0) return diff;
		return a.name.localeCompare(b.name);
	});
}

function assignmentScore(
	candidateId: string,
	gcWorkId: string,
	matching: AssignmentMatchingResponse | null
): number {
	if (!matching) return 0;
	const key = `${candidateId}|${gcWorkId}`;
	const direct = matching.pair_scores?.[key];
	if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
	const sug = matching.suggestions.find(
		(s) =>
			s.gc_coursework_id === gcWorkId &&
			(s.sv_assignment_id === candidateId ||
				JSON.stringify([s.sv_course_id, s.sv_assignment_id]) === candidateId)
	);
	return sug && Number.isFinite(sug.score) ? sug.score : 0;
}

/** Sorts assignment link candidates by descending match score, then label alphabetically. */
export function rankAssignmentCandidates<T extends { id: string; label: string }>(
	gcWorkId: string,
	candidates: readonly T[],
	matching: AssignmentMatchingResponse | null
): T[] {
	return [...candidates].sort((a, b) => {
		const diff = assignmentScore(b.id, gcWorkId, matching) - assignmentScore(a.id, gcWorkId, matching);
		if (diff !== 0) return diff;
		return a.label.localeCompare(b.label);
	});
}

/** Arranges the matching response by StudentVUE class. Pairs naming an unknown course are dropped. */
export function groupCourses(data: CourseMatchingResponse): GroupedCourses {
	const svById = new Map(data.sv_courses.map((c) => [c.id, c]));
	const gcById = new Map(data.gc_courses.map((c) => [c.id, c]));
	// A Classroom class linked to any StudentVUE class is never offered again as a link target.
	const linkedGc = new Set<string>();
	for (const link of data.links) {
		if (svById.has(link.sv_course_id) && gcById.has(link.gc_course_id)) linkedGc.add(link.gc_course_id);
	}
	const available = data.gc_courses.filter((g) => !linkedGc.has(g.id));

	const groups = data.sv_courses.map((course): SvCourseGroup => {
		const linked: SvCourseGroup['linked'] = [];
		for (const link of data.links) {
			if (link.sv_course_id !== course.id) continue;
			const gc = gcById.get(link.gc_course_id);
			if (!gc) continue;
			linked.push({ course: gc, source: link.source });
		}
		const rankedAvailable = [...available].sort((a, b) => {
			const diff = courseScore(course.id, b.id, data) - courseScore(course.id, a.id, data);
			if (diff !== 0) return diff;
			return a.name.localeCompare(b.name);
		});
		return { course, linked, available: rankedAvailable };
	});

	const suggestions: GroupedCourses['suggestions'] = [];
	for (const dto of data.suggestions) {
		const sv = svById.get(dto.sv_course_id);
		const gc = gcById.get(dto.gc_course_id);
		if (sv && gc) suggestions.push({ dto, sv, gc });
	}

	return { groups, classroomOnly: available, suggestions };
}

/** "Period 3 · Ms. Lee"; empty when neither is known. */
export function svCourseMeta(course: { period: string | null; teacher: string | null }): string {
	return [course.period ? `Period ${course.period}` : null, course.teacher].filter(Boolean).join(' · ');
}

/** Turns a reason into a tag label; accepts both prose ("Similar name") and slugs ("similar_name"). */
export function reasonLabel(reason: string): string {
	const text = reason.replace(/[_-]+/g, ' ').trim();
	return text.charAt(0).toUpperCase() + text.slice(1);
}

function isNegativeReason(label: string): boolean {
	const lower = label.toLowerCase();
	if (lower.startsWith('different ') || lower.startsWith('mismatch')) return true;
	const apart = /^due dates (\d+) days? apart$/.exec(lower);
	if (apart && Number(apart[1]) > 14) return true;
	return false;
}

/** Splits match reasons into supporting (+) and penalizing (−) rationales. */
export function splitReasons(reasons: string[]): { pros: string[]; cons: string[] } {
	const pros: string[] = [];
	const cons: string[] = [];
	for (const raw of reasons) {
		const label = reasonLabel(raw);
		if (!label) continue;
		if (isNegativeReason(label)) cons.push(label);
		else pros.push(label);
	}
	return { pros, cons };
}

function num(value: number): string {
	return String(Number(value.toFixed(2)));
}

function finite(value: number | null | undefined): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

/** "20 pts" / "1 pt"; empty when unknown. */
export function pointsLabel(points: number | null | undefined): string {
	if (!finite(points)) return '';
	return `${num(points)} ${points === 1 ? 'pt' : 'pts'}`;
}

export interface ScoreParts {
	/** "18 / 20", the portal's own score text, or "Not graded". */
	points: string;
	/** "90%", or empty when the portal gives none. */
	percent: string;
	graded: boolean;
}

/** Same score and percent as the grades table and the assignment page (one shared formatter). */
export function scoreParts(s: SvAssignmentSummary): ScoreParts {
	const d = formatAssignmentScore({
		score: s.score,
		pointsEarned: s.points_earned,
		pointsPossible: s.points_possible,
		percent: s.percent
	});
	const percent = d.percentLabel;
	if (d.kind === 'earned-only') return { points: pointsLabel(s.points_earned), percent, graded: true };
	if (d.hasScore) return { points: d.points, percent, graded: true };
	// No score: a percent StudentVUE sent still shows alone; otherwise "— / 55" or "Not graded".
	if (percent) return { points: '', percent, graded: true };
	return { points: d.points, percent: '', graded: false };
}

/** Status flags worth showing next to a score. Excused work is never also called missing. */
export function scoreFlags(s: SvAssignmentSummary): { label: string; error: boolean }[] {
	const flags: { label: string; error: boolean }[] = [];
	if (s.is_excused) flags.push({ label: 'Excused', error: false });
	else if (s.is_missing) flags.push({ label: 'Missing', error: true });
	if (s.is_late) flags.push({ label: 'Late', error: false });
	return flags;
}

/** Both sides of a suggestion, for button names that make sense out of context. */
export function suggestionName(s: AssignmentSuggestionDto): string {
	return `${assignmentTitle(s.sv_name)} with ${s.gc_title}`;
}
