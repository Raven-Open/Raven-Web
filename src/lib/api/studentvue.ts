import { apiRequest } from './client';

/** One row of `GET /api/v1/courses` (StudentVUE `sv` or Google Classroom `gc`). */
export interface CourseListItem {
	id: string;
	source: 'sv' | 'gc';
	external_id: string;
	name: string;
	period: string | null;
	teacher: string | null;
	room: string | null;
	mark: string | null;
	/** May be Raven's own calculation when StudentVUE sent none; never compare it with Raven's math. */
	percent: number | null;
	/** The percent StudentVUE itself sent. `null` when it sent none; absent from older servers or caches (unknown). */
	official_percent?: number | null;
	missing_count: number;
	upcoming_count: number;
	google_classroom_url: string | null;
	/** Raven ids of the courses on the other side (SV ↔ Classroom) paired with this one. */
	linked_course_ids?: string[];
	/** The student hid this class from their list. */
	hidden?: boolean;
}

export interface CoursesResponse {
	courses: CourseListItem[];
	last_synced_at: string | null;
	worker_needs_relogin: boolean;
	/** Suggested class pairs waiting for the student to confirm. */
	course_suggestions_count?: number;
}

export interface GradingPeriodSummary {
	period_gu: string;
	name: string;
	group_name: string;
	is_default: boolean;
}

export interface GradeCategory {
	id: string;
	name: string;
	/** Category weight as a percentage (e.g. 40 for 40%). */
	weight: number;
	points_earned: number | null;
	points_possible: number | null;
	percent: number | null;
	drop_scores: number;
	assignment_count: number;
	mark: string | null;
}

export interface AssignmentHistoryEntry {
	date: string;
	points_earned: number | null;
	points_possible: number | null;
	score: string | null;
	notes: string | null;
}

export interface SvAssignment {
	gradebook_id: string;
	name: string;
	category: string | null;
	category_id: string | null;
	due_date: string | null;
	assigned_date: string | null;
	score: string | null;
	points_earned: number | null;
	points_possible: number | null;
	max_score: number | null;
	percent: number | null;
	is_missing: boolean;
	is_late: boolean;
	is_excused: boolean;
	is_dropped: boolean;
	is_for_grading: boolean;
	is_extra_credit: boolean;
	score_type: string | null;
	weight: number | null;
	penalty_pct: number | null;
	notes: string | null;
	google_assignment_url: string | null;
	history?: AssignmentHistoryEntry[];
}

export interface GradeTestSignal {
	is_test: boolean;
	base_is_test: boolean;
	modal_mode: 'not_a_test' | 'ask_is_test';
	user_vote: -1 | 1 | null;
	category_match: boolean;
}

export interface CourseGradesResponse {
	course_id: string;
	class_name: string;
	teacher: string | null;
	room: string | null;
	periods: GradingPeriodSummary[];
	active_period_gu: string;
	mark: string | null;
	/** May be Raven's own calculation when StudentVUE sent none; never compare it with Raven's math. */
	percent: number | null;
	/**
	 * The percent StudentVUE itself sent, for the official-vs-Raven check. `null` when it sent none;
	 * `undefined` for older servers, vaults not re-synced yet, or cached blobs from before the field
	 * (all "unknown", never a mismatch).
	 */
	official_percent?: number | null;
	is_weighting_on: boolean;
	percentage_rounding_on: boolean;
	percentage_rounding_places: number;
	missing_count: number;
	upcoming_count: number;
	categories: GradeCategory[];
	assignments: SvAssignment[];
	/** Per-assignment test detection signals keyed by `sv:<course_id>:<gradebook_id>`. */
	test_signals?: Record<string, GradeTestSignal>;
}

export interface AttendanceSummary {
	absences: number;
	excused_absences: number;
	unexcused_absences: number;
	tardies: number;
	/** `null` when the portal calendar isn't summarized for this view. */
	days_present: number | null;
	/** Class meetings attended, and attended + missed; `null` until a sync has stored them. */
	classes_present?: number | null;
	classes_total?: number | null;
	/** Share of class meetings attended. */
	attendance_rate: number | null;
}

export interface AttendanceClassRow {
	course_name: string;
	period: string | null;
	absences: number;
	excused: number;
	unexcused: number;
	tardies: number;
}

export interface AttendanceRecord {
	id: string;
	date: string;
	period: string | null;
	course_name: string | null;
	code: string;
	reason: string | null;
}

/** StudentVUE's own word for an attendance icon code. */
export interface AttendanceLegendItem {
	code: string;
	label: string;
}

export interface AttendanceResponse {
	terms: string[];
	active_term: string | null;
	summary: AttendanceSummary;
	by_class: AttendanceClassRow[];
	records: AttendanceRecord[];
	/** StudentVUE's legend. Older servers don't send it. */
	legend?: AttendanceLegendItem[];
}

export interface SyncResponse {
	synced_at: string;
	courses_count: number;
}

export function getCourses(signal?: AbortSignal): Promise<CoursesResponse> {
	return apiRequest<CoursesResponse>('/api/v1/courses', { signal });
}

export function setCourseHidden(courseId: string, hidden: boolean): Promise<{ hidden: boolean }> {
	return apiRequest(`/api/v1/courses/${encodeURIComponent(courseId)}/hidden`, {
		method: 'PUT',
		body: { hidden }
	});
}

export function getCourseGrades(
	courseId: string,
	period?: string | null,
	signal?: AbortSignal
): Promise<CourseGradesResponse> {
	const query = period ? '?period=' + encodeURIComponent(period) : '';
	return apiRequest<CourseGradesResponse>(
		`/api/v1/courses/${encodeURIComponent(courseId)}/grades${query}`,
		{ signal }
	);
}

export function getAttendance(term?: string | null, signal?: AbortSignal): Promise<AttendanceResponse> {
	const query = term ? '?term=' + encodeURIComponent(term) : '';
	return apiRequest<AttendanceResponse>(`/api/v1/attendance${query}`, { signal });
}

export function syncStudentVue(): Promise<SyncResponse> {
	return apiRequest<SyncResponse>('/api/v1/sync/studentvue', { method: 'POST' });
}

/** `GET /api/v1/studentvue/credentials`: the saved login, never the password. */
export interface StudentVueCredentialInfo {
	connected: boolean;
	district_id: string | null;
	username: string | null;
}

export interface StudentVueCredentialsUpdate {
	password: string;
	username?: string;
	district_id?: string;
	/** Dev accounts only: save without trying the login on the portal. */
	skip_verify?: boolean;
}

export interface StudentVueCredentialsUpdateResponse {
	updated: boolean;
	username?: string;
	district_id?: string;
}

export function getStudentVueCredentials(signal?: AbortSignal): Promise<StudentVueCredentialInfo> {
	return apiRequest<StudentVueCredentialInfo>('/api/v1/studentvue/credentials', { signal });
}

/** `PUT /api/v1/studentvue/credentials`: replaces the saved StudentVUE login after verifying it. */
export function updateStudentVueCredentials(
	payload: StudentVueCredentialsUpdate
): Promise<StudentVueCredentialsUpdateResponse> {
	return apiRequest<StudentVueCredentialsUpdateResponse>('/api/v1/studentvue/credentials', {
		method: 'PUT',
		body: payload
	});
}

export function updateStudentVuePassword(password: string): Promise<StudentVueCredentialsUpdateResponse> {
	return updateStudentVueCredentials({ password });
}

/** `GET`/`PUT /api/v1/studentvue/period`: grading periods and the student's chosen one. */
export interface StudentVuePeriodResponse {
	periods: GradingPeriodSummary[];
	/** `null` means follow StudentVUE's own default period. */
	preferred_period_gu: string | null;
	active_period_gu: string;
}

export function getStudentVuePeriod(signal?: AbortSignal): Promise<StudentVuePeriodResponse> {
	return apiRequest<StudentVuePeriodResponse>('/api/v1/studentvue/period', { signal });
}

export function updateStudentVuePeriod(periodGu: string | null): Promise<StudentVuePeriodResponse> {
	return apiRequest<StudentVuePeriodResponse>('/api/v1/studentvue/period', {
		method: 'PUT',
		body: { period_gu: periodGu }
	});
}
