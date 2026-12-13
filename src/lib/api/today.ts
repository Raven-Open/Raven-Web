import { apiRequest } from './client';

/** Where a due item falls, by the school's (Pacific) calendar date. */
export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'later';

/**
 * One assignment on Today / Due, merged across StudentVUE (`sv`) and Classroom
 * (`gc`): a linked pair is one item with both sources. Never carries a score or a
 * grade.
 */
export interface MergedDueItem {
	/** Stable id: `sv:<course>:<gradebook id>` or `gc:<course>:<coursework id>`. */
	id: string;
	/** Raven course id (the StudentVUE course when both sources are present). */
	course_id: string;
	class_name: string;
	title: string;
	/** RFC 3339 (Classroom) or `YYYY-MM-DD` (StudentVUE only); null when undated. */
	due_at: string | null;
	bucket: DueBucket;
	sources: ('sv' | 'gc')[];
	is_missing: boolean;
	is_late: boolean;
	/** Turned in on Classroom while StudentVUE still marks it missing or 0. */
	turned_in_not_entered: boolean;
	points_possible: number | null;
	/**
	 * Percentage points the class grade would rise with full marks on this item.
	 * Null when Raven's math disagrees with StudentVUE's grade (uncertain class).
	 */
	estimated_gain_pct: number | null;
	teacher_name: string | null;
	teacher_email: string | null;
	/** Deep link to the item in Classroom, where the student turns it in. */
	classroom_url: string | null;
	/** In-app link to the item. */
	assignment_href: string;
}

/** The next FlexTime, as Minga last reported it. */
export interface TodayFlexTimeStatus {
	connected: boolean;
	needs_relogin: boolean;
	/** `YYYY-MM-DD` */
	next_date: string | null;
	next_label: string | null;
	registration_open: boolean;
	/** RFC 3339; null when Raven hasn't learned when registration opens. */
	opens_at: string | null;
	/** True only when Minga confirmed a registration for the next period. */
	confirmed: boolean;
	activity_name: string | null;
	room: string | null;
	teacher: string | null;
	crowding_warning: string | null;
	/** The default or pre-registration choice when nothing is confirmed yet. */
	planned_pick: string | null;
}

/** Whether a data source loaded cleanly for this response. */
export type SourceLoadStatus = 'ok' | 'unconnected' | 'error';

/** Per-source load status so the UI never mistakes a failed read for an empty list. */
export interface TodaySourcesStatus {
	studentvue: SourceLoadStatus;
	classroom: SourceLoadStatus;
	minga: SourceLoadStatus;
}

/** `GET /api/v1/today`. */
export interface TodayResponse {
	due_items: MergedDueItem[];
	missing_items: MergedDueItem[];
	/** Unique items that are missing, overdue or due today (never a grade). */
	badge_count: number;
	flextime: TodayFlexTimeStatus;
	sv_synced_at: string | null;
	gc_synced_at: string | null;
	sources_status: TodaySourcesStatus;
	/** Item ids the student (or others) marked "not a test". */
	not_a_test_ids?: string[];
}

/** `GET /api/v1/today`: due work, missing work and FlexTime in one request. */
export function getToday(signal?: AbortSignal): Promise<TodayResponse> {
	return apiRequest('/api/v1/today', { signal });
}

/** `POST /api/v1/today/not-a-test`: removes the Test label from an item. */
export function markNotATest(itemId: string): Promise<void> {
	return apiRequest('/api/v1/today/not-a-test', { method: 'POST', body: { item_id: itemId } });
}

/** `DELETE /api/v1/today/not-a-test`: restores the Test label. */
export function undoNotATest(itemId: string): Promise<void> {
	return apiRequest('/api/v1/today/not-a-test', { method: 'DELETE', body: { item_id: itemId } });
}
