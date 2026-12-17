import { apiRequest } from './client';

export interface GradeChangeItem {
	id: string;
	course_id: string | null;
	course_gu: string;
	class_name: string;
	assignment_name: string;
	score_text: string | null;
	category_name: string | null;
	category_weight: number | null;
	old_percent: number | null;
	new_percent: number | null;
	created_at: string | null;
	read_at: string | null;
	unread: boolean;
}

export interface NotificationsResponse {
	items: GradeChangeItem[];
	unread_count: number;
}

export function getNotifications(signal?: AbortSignal): Promise<NotificationsResponse> {
	return apiRequest<NotificationsResponse>('/api/v1/notifications', { signal });
}

export function markAllNotificationsRead(): Promise<void> {
	return apiRequest<void>('/api/v1/notifications/mark-read', { method: 'POST' });
}

export function deleteNotification(id: string): Promise<void> {
	return apiRequest<void>(`/api/v1/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
