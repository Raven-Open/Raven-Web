import { apiRequest } from './client';

export interface PushSubscriptionBody {
	endpoint: string;
	keys: { p256dh: string; auth: string };
}

/** The server's VAPID public key (base64url), or null when it can't send notifications. */
export function getPushKey(): Promise<{ public_key: string | null }> {
	return apiRequest('/api/v1/push/key');
}

export function savePushSubscription(body: PushSubscriptionBody): Promise<void> {
	return apiRequest('/api/v1/push/subscription', { method: 'PUT', body });
}

export function deletePushSubscription(endpoint: string, signal?: AbortSignal): Promise<void> {
	return apiRequest('/api/v1/push/subscription', { method: 'DELETE', body: { endpoint }, signal });
}

export type GradeAlertsMode = 'instant' | 'digest';

export interface PushPreferences {
	grade_alerts_mode: GradeAlertsMode;
	/** Local 24-hour time formatted as HH:MM (e.g. "18:00"). */
	digest_time: string;
}

export function getPushPreferences(): Promise<PushPreferences> {
	return apiRequest('/api/v1/push/preferences');
}

export function updatePushPreferences(patch: Partial<PushPreferences>): Promise<PushPreferences> {
	return apiRequest('/api/v1/push/preferences', { method: 'PUT', body: patch });
}

export function sendClassroomHandoffPush(excludeEndpoint?: string): Promise<{ sent: number }> {
	const body = excludeEndpoint ? { exclude_endpoint: excludeEndpoint } : {};
	return apiRequest('/api/v1/push/handoff', { method: 'POST', body });
}
