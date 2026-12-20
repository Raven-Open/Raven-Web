import { apiRequest } from './client';
import type { DuePatternMatchHint, SuggestedPatternDto } from './ignores';
import type { MingaPreregistrationStatus } from './minga';

/** Where a due item falls, by the school's (Pacific) calendar date. */
export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'later';

/** Backend's probabilistic read on whether an item is a test, plus this student's own vote. */
export interface TestSignalDto {
	is_test: boolean;
	base_is_test: boolean;
	modal_mode: 'not_a_test' | 'ask_is_test';
	user_vote: -1 | 1 | null;
	category_match: boolean;
}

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
	/** The gradebook category (StudentVUE), when known. */
	category_name?: string | null;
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
	/** Optional mined title-pattern hint for contextual "Ignore similar" actions. */
	pattern_match?: DuePatternMatchHint | null;
}

/** A due item currently hidden manually or by a title-pattern ignore rule. */
export interface IgnoredDueItem extends MergedDueItem {
	ignored_by_pattern_id?: string | null;
	pattern_label?: string | null;
	manual: boolean;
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
	/** Optional pre-registration status when the next period has one (e.g. `cap_full`, `unavailable`). */
	prereg_status?: MingaPreregistrationStatus | null;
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
	/** Per-item test signals keyed by item id. */
	test_signals?: Record<string, TestSignalDto>;
	/** Items currently ignored manually or by an active ignore rule. */
	ignored_items?: IgnoredDueItem[];
	/** Ranked per-course pattern rule suggestions. */
	suggested_patterns?: SuggestedPatternDto[];
}

/** `GET /api/v1/today`: due work, missing work and FlexTime in one request. */
export function getToday(
	signal?: AbortSignal,
	opts?: { reapply?: boolean }
): Promise<TodayResponse> {
	const path = opts?.reapply ? '/api/v1/today?reapply=1' : '/api/v1/today';
	return apiRequest(path, { signal });
}

/** `POST /api/v1/today/not-a-test`: `1` = it is a test, `-1` = it is not. */
export function voteTestItem(itemId: string, vote: -1 | 1): Promise<void> {
	return apiRequest('/api/v1/today/not-a-test', { method: 'POST', body: { item_id: itemId, vote } });
}

/** Removes the Test label from an item (a `-1` vote). */
export function markNotATest(itemId: string): Promise<void> {
	return voteTestItem(itemId, -1);
}

/** `DELETE /api/v1/today/not-a-test`: removes this student's own vote. */
export function undoNotATest(itemId: string): Promise<void> {
	return apiRequest('/api/v1/today/not-a-test', { method: 'DELETE', body: { item_id: itemId } });
}
