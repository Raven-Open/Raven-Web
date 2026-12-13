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

export function sendClassroomHandoffPush(excludeEndpoint?: string): Promise<{ sent: number }> {
	const body = excludeEndpoint ? { exclude_endpoint: excludeEndpoint } : {};
	return apiRequest('/api/v1/push/handoff', { method: 'POST', body });
}
