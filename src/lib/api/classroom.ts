import { apiRequest } from './client';
import type { DuePatternMatchHint, SuggestedPatternDto } from './ignores';

/** `GET /api/v1/classroom/status`. */
export interface ClassroomStatus {
	connected: boolean;
	/** Connected, but the script's permissions changed since: it has to be redeployed. */
	needs_setup?: boolean;
	/** The script to refill, when `needs_setup`. */
	update_script_id?: string | null;
	/** Raven already wrote the current code into it, so only the redeploy is left. */
	script_updated?: boolean;
	service_account_email: string | null;
	script_id_hint: string | null;
	/** A script that was filled but not yet connected. */
	pending_script_id?: string | null;
}

/** `POST /api/v1/classroom/dev/audit`. */
export interface ManualAuditReport {
	ok: boolean;
	script_id_hint: string | null;
	deployments_seen: number;
	deployment_id_hint: string | null;
	version_number: number | null;
	approved_version: string | null;
	update_time: string | null;
	error: string | null;
	skipped_deployments: string[];
	elapsed_ms: number;
}

/** `POST /api/v1/classroom/dev/exec-test`. */
export interface DevExecTestResult {
	ok: boolean;
	action: string;
	elapsed_ms: number;
	courses_count: number | null;
	error: string | null;
}

export type DevExecAction = 'listCourses' | 'installPushTrigger';

export interface ClassroomInspectResponse {
	script_id: string;
	name: string;
	owner_name: string | null;
	owner_email: string | null;
	can_edit: boolean;
}

export interface ClassroomFillResponse {
	script_id: string;
	filled: boolean;
}

export interface ClassroomConnectResponse {
	connected: boolean;
	/** `null` when Raven connected but couldn't list the classes yet: use "Refresh classes". */
	courses_count: number | null;
}

export interface ClassroomRefreshResponse {
	courses_count: number;
}

export interface PartialLink {
	title: string;
	url: string;
}

/**
 * The student's own edit of one Classroom assignment (one per student per assignment).
 * The server does not echo the course or coursework id: the request path already names them.
 */
export interface PartialDto {
	title_override?: string | null;
	description: string | null;
	description_diff_stale?: boolean;
	added_links: PartialLink[];
	due_at_override: string | null;
	shared: boolean;
	updated_at: string;
}

export interface GcTopic {
	topic_id: string;
	name: string;
}

export interface GcClassworkItemWithPartial {
	id: string;
	title: string;
	description?: string | null;
	item_type: string;
	topic_id: string | null;
	due_at: string | null;
	max_points: number | null;
	submission_state: string | null;
	alternate_link: string | null;
	materials?: GcMaterial[];
	created_at?: string | null;
	updated_at?: string | null;
	has_partial: boolean;
	partial: PartialDto | null;
	ignored?: boolean;
	ignored_by_pattern_id?: string | null;
	pattern_label?: string | null;
	pattern_match?: DuePatternMatchHint | null;
}

export interface ClassworkResponse {
	course_id: string;
	topics: GcTopic[];
	items: GcClassworkItemWithPartial[];
	suggested_patterns?: SuggestedPatternDto[];
}

export interface GcMaterial {
	title: string;
	url: string | null;
	material_type: string;
	thumbnail_url?: string | null;
}

export interface GcAnnouncement {
	id: string;
	text: string;
	created_at: string | null;
	updated_at: string | null;
	alternate_link: string | null;
	materials: GcMaterial[];
}

export interface AnnouncementsResponse {
	course_id: string;
	announcements: GcAnnouncement[];
}

export interface GcAssignmentDetail {
	id: string;
	title: string;
	description: string | null;
	item_type: string;
	topic_id: string | null;
	due_at: string | null;
	max_points: number | null;
	submission_state: string | null;
	alternate_link: string | null;
	materials: GcMaterial[];
}

export interface AssignmentResponse {
	course_id: string;
	assignment: GcAssignmentDetail;
	partial: PartialDto | null;
}

/**
 * Body of `PUT /api/v1/partials/{course}/{work}`. `PUT` replaces the stored `description`,
 * `added_links` and `due_at_override` wholesale, so an omitted field is cleared. Only
 * `shared` keeps the stored flag when omitted.
 */
export interface PartialInput {
	title_override?: string | null;
	description?: string | null;
	added_links?: PartialLink[];
	due_at_override?: string | null;
	shared?: boolean;
}

export interface PartialResponse {
	partial: PartialDto;
}

const enc = encodeURIComponent;

export function getClassroomStatus(): Promise<ClassroomStatus> {
	return apiRequest<ClassroomStatus>('/api/v1/classroom/status');
}

export function inspectClassroomScript(scriptUrlOrId: string): Promise<ClassroomInspectResponse> {
	return apiRequest<ClassroomInspectResponse>('/api/v1/classroom/inspect', {
		method: 'POST',
		body: { script_url_or_id: scriptUrlOrId }
	});
}

export function fillClassroomScript(scriptUrlOrId: string): Promise<ClassroomFillResponse> {
	return apiRequest<ClassroomFillResponse>('/api/v1/classroom/fill', {
		method: 'POST',
		body: { script_url_or_id: scriptUrlOrId }
	});
}

export function connectClassroom(scriptId: string): Promise<ClassroomConnectResponse> {
	return apiRequest<ClassroomConnectResponse>('/api/v1/classroom/connect', {
		method: 'POST',
		body: { script_id: scriptId }
	});
}

const refreshListeners = new Set<() => void>();
const partialListeners = new Set<(courseId: string, workId: string) => void>();

/** Runs after every successful course refresh. */
export function onClassroomRefresh(listener: () => void): void {
	refreshListeners.add(listener);
}

/** Runs after a partial is saved, shared or deleted, even if the request failed. */
export function onPartialChange(listener: (courseId: string, workId: string) => void): void {
	partialListeners.add(listener);
}

function changingPartial<T>(courseId: string, workId: string, request: Promise<T>): Promise<T> {
	// A lost reply doesn't mean nothing was saved.
	return request.finally(() => partialListeners.forEach((listener) => listener(courseId, workId)));
}

export async function refreshClassroomCourses(): Promise<ClassroomRefreshResponse> {
	const res = await apiRequest<ClassroomRefreshResponse>('/api/v1/classroom/refresh', { method: 'POST' });
	refreshListeners.forEach((listener) => listener());
	return res;
}

export function disconnectClassroom(): Promise<void> {
	return apiRequest<void>('/api/v1/classroom/connection', { method: 'DELETE' });
}

/** Dev accounts only: runs the deployment audit on demand. */
export function runDevManualAudit(scriptUrlOrId?: string): Promise<ManualAuditReport> {
	return apiRequest<ManualAuditReport>('/api/v1/classroom/dev/audit', {
		method: 'POST',
		body: scriptUrlOrId ? { script_url_or_id: scriptUrlOrId } : {}
	});
}

/** Dev accounts only: calls one action on the student's `/exec` through the server. */
export function runDevExecTest(action?: DevExecAction): Promise<DevExecTestResult> {
	return apiRequest<DevExecTestResult>('/api/v1/classroom/dev/exec-test', {
		method: 'POST',
		body: { action }
	});
}

export function getClasswork(courseId: string, signal?: AbortSignal): Promise<ClassworkResponse> {
	return apiRequest<ClassworkResponse>(`/api/v1/classroom/courses/${enc(courseId)}/classwork`, { signal });
}

export function getAnnouncements(courseId: string, signal?: AbortSignal): Promise<AnnouncementsResponse> {
	return apiRequest<AnnouncementsResponse>(`/api/v1/classroom/courses/${enc(courseId)}/announcements`, {
		signal
	});
}

export function getAssignment(courseId: string, workId: string, signal?: AbortSignal): Promise<AssignmentResponse> {
	return apiRequest<AssignmentResponse>(
		`/api/v1/classroom/courses/${enc(courseId)}/assignments/${enc(workId)}`,
		{ signal }
	);
}

export function savePartial(courseId: string, workId: string, input: PartialInput): Promise<PartialResponse> {
	return changingPartial(
		courseId,
		workId,
		apiRequest<PartialResponse>(`/api/v1/partials/${enc(courseId)}/${enc(workId)}`, {
			method: 'PUT',
			body: input
		})
	);
}

export function setPartialShared(courseId: string, workId: string, shared: boolean): Promise<PartialResponse> {
	return changingPartial(
		courseId,
		workId,
		apiRequest<PartialResponse>(`/api/v1/partials/${enc(courseId)}/${enc(workId)}/share`, {
			method: 'PATCH',
			body: { shared }
		})
	);
}

export function deletePartial(courseId: string, workId: string): Promise<void> {
	return changingPartial(
		courseId,
		workId,
		apiRequest<void>(`/api/v1/partials/${enc(courseId)}/${enc(workId)}`, { method: 'DELETE' })
	);
}
