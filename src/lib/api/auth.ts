import { apiRequest } from './client';
import type { Flag } from '$lib/generated/flags';

/** `GET /api/v1/districts` and the `districts` of the signup challenge. */
export interface District {
	id: string;
	name: string;
	/** Portal host, e.g. `ca-pleas-psv.edupoint.com`. */
	host: string;
	/** Students log in with their email (required for signup in v1). */
	uses_email_login: boolean;
}

/** The `user` object of the signup and login responses. */
export interface UserSummary {
	id: string;
	email: string;
	/** `studentvue` or `email`; null if the account was never verified. */
	verified_via: string | null;
	privacy_mode: string;
	/** Set by the server for developer accounts; gates the debugging controls. */
	is_dev?: boolean;
	/** The student finished onboarding (stored on the server, so on every device). */
	onboarding_completed: boolean;
	/** The student dismissed the Classes page's Next steps checklist. */
	next_steps_dismissed: boolean;
	/** Hide grades behind a blur until tapped. Synced across devices; off unless the student turned it on. */
	blur_grades?: boolean;
	/** The student's color pick per class: course id -> curated color id. */
	class_colors?: Record<string, string>;
}

/** `GET /api/v1/auth/me` (a flat object, not wrapped in `user`). */
export interface UserProfile extends UserSummary {
	created_at: string;
	last_login_at: string | null;
	remaining_backup_codes: number;
	/** Background sync had stopped and opening Raven just resumed it (said once). */
	sync_resumed?: boolean;
	/** This session is a "keep me logged in" one. Only `GET /auth/me` says so. */
	session_persistent?: boolean;
	/** Feature flags on for this account. Absent from servers that predate flags. */
	flags?: Flag[];
	/** The variant of each versioned flag that is on. Absent from older servers. */
	flag_variants?: Record<string, string>;
}

/** What the auth store keeps: a profile, or a summary plus the backup-code count. */
export type AuthUser = UserSummary & {
	remaining_backup_codes: number;
	session_persistent?: boolean;
	flags?: Flag[];
	flag_variants?: Record<string, string>;
};

export interface SignupChallengeResponse {
	nonce: string;
	recaptcha_site_key: string | null;
	districts: District[];
}

export interface SignupRequest {
	email: string;
	password: string;
	district_id: string;
	nonce: string;
	recaptcha_token: string;
	try_same_for_studentvue: boolean;
	studentvue_username?: string;
	studentvue_password?: string;
	try_same_for_minga?: boolean;
	keep_logged_in?: boolean;
	device_label?: string;
}

export interface SignupResponse {
	user: UserSummary;
	backup_codes: string[];
	studentvue_connected: boolean;
	minga_connected: boolean;
}

export interface LoginRequest {
	email: string;
	password?: string;
	backup_code?: string;
	keep_logged_in?: boolean;
	device_label?: string;
}

export interface LoginResponse {
	user: UserSummary;
	backup_code_used: boolean;
	remaining_backup_codes: number;
}

export interface SessionInfo {
	id: string;
	device_label: string | null;
	persistent: boolean;
	created_at: string;
	last_seen_at: string;
	expires_at: string;
	is_current: boolean;
}

export function getDistricts(signal?: AbortSignal): Promise<{ districts: District[] }> {
	return apiRequest<{ districts: District[] }>('/api/v1/districts', { signal });
}

export function getSignupChallenge(signal?: AbortSignal): Promise<SignupChallengeResponse> {
	return apiRequest<SignupChallengeResponse>('/api/v1/auth/signup-challenge', { signal });
}

export function signup(payload: SignupRequest): Promise<SignupResponse> {
	return apiRequest<SignupResponse>('/api/v1/auth/signup', {
		method: 'POST',
		body: payload
	});
}

export function login(payload: LoginRequest): Promise<LoginResponse> {
	return apiRequest<LoginResponse>('/api/v1/auth/login', {
		method: 'POST',
		body: payload
	});
}

export function logout(): Promise<void> {
	return apiRequest<void>('/api/v1/auth/logout', { method: 'POST' });
}

export function logoutAll(): Promise<void> {
	return apiRequest<void>('/api/v1/auth/logout-all', { method: 'POST' });
}

/** Permanently deletes the account. Fails with `wrong_password` if the password is off. */
export function deleteAccount(password: string): Promise<void> {
	return apiRequest<void>('/api/v1/auth/delete-account', { method: 'POST', body: { password } });
}

export function getSessions(signal?: AbortSignal): Promise<{ sessions: SessionInfo[] }> {
	return apiRequest<{ sessions: SessionInfo[] }>('/api/v1/auth/sessions', { signal });
}

export function revokeSession(id: string): Promise<void> {
	return apiRequest<void>(`/api/v1/auth/sessions/${encodeURIComponent(id)}`, {
		method: 'DELETE'
	});
}

export function getMe(signal?: AbortSignal): Promise<UserProfile> {
	return apiRequest<UserProfile>('/api/v1/auth/me', { signal });
}

/** What `PUT /api/v1/auth/preferences` takes (any subset) and returns (the saved values). */
export interface PreferencesPatch {
	blur_grades?: boolean;
	/** Replaces the whole map. */
	class_colors?: Record<string, string>;
}

export interface Preferences {
	blur_grades: boolean;
	class_colors: Record<string, string>;
}

/** `PUT /api/v1/auth/preferences`: saves display preferences on the account. */
export function updatePreferences(patch: PreferencesPatch): Promise<Preferences> {
	return apiRequest<Preferences>('/api/v1/auth/preferences', { method: 'PUT', body: patch });
}

/** The signed-in student's flags in the auth store. Imported lazily: the store imports this file. */
async function patchUser(flags: Partial<Pick<UserSummary, 'onboarding_completed' | 'next_steps_dismissed'>>): Promise<void> {
	const { authStore } = await import('$lib/stores/auth.svelte');
	authStore.patchUser(flags);
}

/** `POST /api/v1/auth/onboarding/complete` (idempotent), then updates `authStore.user`. */
export async function completeOnboarding(): Promise<void> {
	await apiRequest<void>('/api/v1/auth/onboarding/complete', { method: 'POST' });
	await patchUser({ onboarding_completed: true });
}

/** `POST /api/v1/auth/next-steps/dismiss` (idempotent), then updates `authStore.user`. */
export async function dismissNextSteps(): Promise<void> {
	await apiRequest<void>('/api/v1/auth/next-steps/dismiss', { method: 'POST' });
	await patchUser({ next_steps_dismissed: true });
}

/** `POST /api/v1/auth/next-steps/reset` (dev accounts only): brings the checklist back. */
export async function resetNextSteps(): Promise<void> {
	await apiRequest<void>('/api/v1/auth/next-steps/reset', { method: 'POST' });
	await patchUser({ next_steps_dismissed: false });
}

export interface VerifyEmailRequest {
	email?: string;
	code: string;
}

/** Verifies an account's email with a 6-digit code (backend endpoint pending). */
export function verifyEmail(payload: VerifyEmailRequest): Promise<void> {
	return apiRequest<void>('/api/v1/auth/verify-email', {
		method: 'POST',
		body: payload
	});
}

/** Requests another verification email/code (backend endpoint pending). */
export function resendVerificationEmail(email?: string): Promise<void> {
	return apiRequest<void>('/api/v1/auth/resend-verification', {
		method: 'POST',
		body: email ? { email } : {}
	});
}

export function detectDeviceLabel(): string {
	if (typeof navigator === 'undefined') return 'Web browser';
	const ua = navigator.userAgent;
	if (/iPhone/i.test(ua)) return 'iPhone';
	if (/iPad/i.test(ua)) return 'iPad';
	if (/Android/i.test(ua)) return 'Android device';
	if (/Mac/i.test(ua)) return 'Mac browser';
	if (/Windows/i.test(ua)) return 'Windows browser';
	if (/Linux/i.test(ua)) return 'Linux browser';
	return 'Web browser';
}
