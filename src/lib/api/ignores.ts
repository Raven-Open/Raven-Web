import { apiRequest } from './client';

export type IgnorePatternMode = 'past_due' | 'always';

export interface DuePatternMatchHint {
	course_id: string;
	pattern_sig: string;
	display_label: string;
	match_count: number;
}

export interface DueIgnorePatternDto {
	id: string;
	course_id: string;
	pattern_sig: string;
	miner_version: number;
	display_label: string;
	mode: IgnorePatternMode;
	match_count?: number | null;
	created_at: number;
	updated_at: number;
}

export interface DueItemOverrideDto {
	item_id: string;
	course_id: string;
	pattern_sig: string | null;
	state: -1 | 1;
	created_at: number;
	updated_at: number;
}

export interface SuggestedPatternDto {
	course_id: string;
	class_name: string;
	pattern_sig: string;
	display_label: string;
	match_count: number;
	ungraded_count: number;
	suggested_mode: IgnorePatternMode;
	score: number;
	examples: string[];
	active_rule_id?: string | null;
	active_mode?: IgnorePatternMode | null;
}

export interface IgnoreStateResponse {
	patterns: DueIgnorePatternDto[];
	overrides: DueItemOverrideDto[];
}

const enc = encodeURIComponent;

/** `GET /api/v1/due/ignore-patterns`. */
export function getIgnoreState(signal?: AbortSignal): Promise<IgnoreStateResponse> {
	return apiRequest<IgnoreStateResponse>('/api/v1/due/ignore-patterns', { signal });
}

/** `PUT /api/v1/due/ignore-patterns`. */
export function saveIgnorePattern(body: {
	course_id: string;
	pattern_sig: string;
	mode: IgnorePatternMode;
}): Promise<{ pattern: DueIgnorePatternDto }> {
	return apiRequest<{ pattern: DueIgnorePatternDto }>('/api/v1/due/ignore-patterns', {
		method: 'PUT',
		body
	});
}

/** `DELETE /api/v1/due/ignore-patterns/{id}`. */
export function deleteIgnorePattern(id: string): Promise<void> {
	return apiRequest<void>(`/api/v1/due/ignore-patterns/${enc(id)}`, {
		method: 'DELETE'
	});
}

/** `PUT /api/v1/due/overrides/{item_id}`. */
export function setDueOverride(
	itemId: string,
	body: { course_id: string; pattern_sig?: string | null; state: -1 | 1 }
): Promise<{ override: DueItemOverrideDto }> {
	return apiRequest<{ override: DueItemOverrideDto }>(`/api/v1/due/overrides/${enc(itemId)}`, {
		method: 'PUT',
		body
	});
}

/** `DELETE /api/v1/due/overrides/{item_id}`. */
export function deleteDueOverride(itemId: string): Promise<void> {
	return apiRequest<void>(`/api/v1/due/overrides/${enc(itemId)}`, {
		method: 'DELETE'
	});
}

/** `POST /api/v1/due/migrate-local`. */
export function migrateLocalIgnored(itemIds: string[]): Promise<{ imported: number }> {
	return apiRequest<{ imported: number }>('/api/v1/due/migrate-local', {
		method: 'POST',
		body: { item_ids: itemIds.slice(0, 500) }
	});
}
