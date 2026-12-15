import { apiRequest } from './client';

export type MatchSource = 'auto' | 'manual';

export interface MatchSvCourse {
	id: string;
	external_id: string;
	name: string;
	period: string | null;
	teacher: string | null;
	room: string | null;
	google_classroom_url: string | null;
}

export interface MatchGcCourse {
	id: string;
	external_id: string;
	name: string;
	room: string | null;
	google_classroom_url: string | null;
}

export interface CourseLinkDto {
	sv_course_id: string;
	gc_course_id: string;
	source: MatchSource;
}

export interface CourseSuggestionDto {
	sv_course_id: string;
	gc_course_id: string;
	score: number;
	reasons: string[];
}

export interface CourseRejectionDto {
	sv_course_id: string;
	gc_course_id: string;
}

/** `GET /api/v1/matching/courses`. Links are many-to-many; either side may have none. */
export interface CourseMatchingResponse {
	sv_courses: MatchSvCourse[];
	gc_courses: MatchGcCourse[];
	links: CourseLinkDto[];
	suggestions: CourseSuggestionDto[];
	rejections: CourseRejectionDto[];
	/** Confidence scores keyed by `"<sv_course_id>|<gc_course_id>"`. */
	pair_scores?: Record<string, number>;
}

export interface LinkedCourseSummary {
	sv_course_id: string;
	gc_course_id: string;
	sv_course_name: string;
	gc_course_name: string;
	source: MatchSource;
}

export interface SvAssignmentSummary {
	name: string;
	due_date: string | null;
	score: string | null;
	points_earned: number | null;
	points_possible: number | null;
	percent: number | null;
	is_missing: boolean;
	is_late: boolean;
	is_excused: boolean;
}

export interface AssignmentLinkDto {
	sv_course_id: string;
	sv_assignment_id: string;
	gc_course_id: string;
	gc_coursework_id: string;
	source: MatchSource;
	sv_summary: SvAssignmentSummary | null;
}

export interface AssignmentSuggestionDto {
	sv_course_id: string;
	sv_assignment_id: string;
	sv_name: string;
	sv_due_date: string | null;
	sv_points_possible: number | null;
	gc_course_id: string;
	gc_coursework_id: string;
	gc_title: string;
	gc_due_at: string | null;
	gc_max_points: number | null;
	score: number;
	reasons: string[];
}

export interface AssignmentMatchingResponse {
	course_id: string;
	linked_courses: LinkedCourseSummary[];
	links: AssignmentLinkDto[];
	suggestions: AssignmentSuggestionDto[];
	/** StudentVUE assignments in the linked classes, for linking one by hand. */
	sv_candidates?: SvCandidate[];
	/** Confidence scores keyed by `"<sv_id>|<gc_coursework_id>"`. */
	pair_scores?: Record<string, number>;
}

export interface SvCandidate {
	sv_course_id: string;
	sv_assignment_id: string;
	name: string;
	due_date: string | null;
	points_possible: number | null;
}

export type CourseMatchAction = 'link' | 'unlink' | 'reject';

export interface AssignmentMatchPayload {
	action: 'confirm' | 'unlink' | 'reject';
	sv_course_id: string;
	sv_assignment_id: string;
	gc_course_id: string;
	gc_coursework_id: string;
}

export interface MatchUpdateResponse {
	linked?: boolean;
	rejected?: boolean;
}

export function getCourseMatching(): Promise<CourseMatchingResponse> {
	return apiRequest<CourseMatchingResponse>('/api/v1/matching/courses');
}

const courseMatchListeners = new Set<() => void>();

/** Runs `listener` after every saved class pairing change. */
export function onCourseMatchChange(listener: () => void): void {
	courseMatchListeners.add(listener);
}

export async function updateCourseMatch(
	action: CourseMatchAction,
	sv_course_id: string,
	gc_course_id: string
): Promise<MatchUpdateResponse> {
	const res = await apiRequest<MatchUpdateResponse>('/api/v1/matching/courses', {
		method: 'PUT',
		body: { action, sv_course_id, gc_course_id }
	});
	for (const listener of courseMatchListeners) listener();
	return res;
}

export function getAssignmentMatching(
	courseId: string,
	period?: string | null
): Promise<AssignmentMatchingResponse> {
	const query = period ? '?period=' + encodeURIComponent(period) : '';
	return apiRequest<AssignmentMatchingResponse>(
		`/api/v1/courses/${encodeURIComponent(courseId)}/matching/assignments${query}`
	);
}

export function updateAssignmentMatch(payload: AssignmentMatchPayload): Promise<MatchUpdateResponse> {
	return apiRequest<MatchUpdateResponse>('/api/v1/matching/assignments', {
		method: 'POST',
		body: payload
	});
}

export type AssignmentPair = Omit<AssignmentMatchPayload, 'action'>;

/** Just the four ids, ready to send (suggestions and links carry more than the server accepts). */
export function assignmentPair(p: AssignmentPair): AssignmentPair {
	const { sv_course_id, sv_assignment_id, gc_course_id, gc_coursework_id } = p;
	return { sv_course_id, sv_assignment_id, gc_course_id, gc_coursework_id };
}

function sameSv(a: AssignmentPair, b: AssignmentPair): boolean {
	return a.sv_course_id === b.sv_course_id && a.sv_assignment_id === b.sv_assignment_id;
}

function sameGc(a: AssignmentPair, b: AssignmentPair): boolean {
	return a.gc_course_id === b.gc_course_id && a.gc_coursework_id === b.gc_coursework_id;
}

/** Local result of confirming a pair: it becomes a link, and rival suggestions for either side go. */
export function withAssignmentLinked(
	m: AssignmentMatchingResponse,
	pair: AssignmentPair,
	sv_summary: SvAssignmentSummary | null
): AssignmentMatchingResponse {
	return {
		...m,
		links: [
			...m.links.filter((l) => !(sameSv(l, pair) && sameGc(l, pair))),
			{ ...assignmentPair(pair), source: 'manual', sv_summary }
		],
		suggestions: m.suggestions.filter((s) => !sameSv(s, pair) && !sameGc(s, pair))
	};
}

/** Local result of "Not a match" or "Unlink": that exact pair disappears. */
export function withoutAssignmentPair(
	m: AssignmentMatchingResponse,
	pair: AssignmentPair
): AssignmentMatchingResponse {
	const other = (p: AssignmentPair) => !(sameSv(p, pair) && sameGc(p, pair));
	return { ...m, links: m.links.filter(other), suggestions: m.suggestions.filter(other) };
}
