import { apiRequest } from './client';
import { isGradeChangeItem } from '../notifications/helpers';

export { isGradeChangeItem };

export interface GradeChangeItem {
	kind?: 'grade_change';
	id: string;
	course_id: string | null;
	course_gu: string;
	period_gu?: string;
	gradebook_id?: string;
	class_name: string;
	assignment_name: string;
	score_text: string | null;
	points_earned?: number | null;
	points_possible?: number | null;
	percent?: number | null;
	notes?: string | null;
	category_name: string | null;
	category_weight: number | null;
	old_percent: number | null;
	new_percent: number | null;
	created_at: string | null;
	read_at: string | null;
	unread: boolean;
}

export type SyncStatusCode =
	| 'worker_restart_paused'
	| 'sv_password_failed'
	| 'minga_inactivity_off'
	| 'minga_restart_paused'
	| 'minga_login_refused'
	| (string & {});

export type SyncStatusService = 'studentvue' | 'minga' | (string & {});

export interface SyncStatusNotificationItem {
	kind: 'sync_status';
	id: string;
	code: SyncStatusCode;
	service: SyncStatusService;
	resolved: boolean;
	created_at: string | null;
	read_at: string | null;
	unread: boolean;
}

export type MingaPreregOutcomeStatus =
	| 'signed_up'
	| 'used_backup'
	| 'unavailable'
	| 'cap_full'
	| 'backup_promoted'
	| 'already_signed_up'
	| (string & {});

export interface MingaPreregStatusNotificationItem {
	kind: 'minga_prereg_status';
	id: string;
	date: string;
	revision: number;
	status: MingaPreregOutcomeStatus;
	signed_up_activity_id: number | null;
	signed_up_name: string | null;
	created_at: string | null;
	read_at: string | null;
	unread: boolean;
}

/** Fallback shape for notification kinds added by a newer server. */
export interface UnknownNotificationItem {
	kind: string;
	id: string;
	created_at: string | null;
	read_at: string | null;
	unread: boolean;
}

export type NotificationItem =
	| GradeChangeItem
	| SyncStatusNotificationItem
	| MingaPreregStatusNotificationItem
	| UnknownNotificationItem;

export interface NotificationsResponse {
	items: NotificationItem[];
	unread_count: number;
}

export function getNotifications(signal?: AbortSignal): Promise<NotificationsResponse> {
	return apiRequest<NotificationsResponse>('/api/v1/notifications?kinds=all', { signal });
}

export function markAllNotificationsRead(): Promise<void> {
	return apiRequest<void>('/api/v1/notifications/mark-read', { method: 'POST' });
}

export function deleteNotification(id: string): Promise<void> {
	return apiRequest<void>(`/api/v1/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
