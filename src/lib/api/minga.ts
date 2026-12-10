import { apiRequest } from './client';

/** `GET /api/v1/minga/status`. */
export interface MingaStatus {
	connected: boolean;
	email: string | null;
	/** The saved login stopped working: auto-signup waits until the student signs in again. */
	needs_relogin: boolean;
}

/** A class the student can sign up for in the next 14 days. */
export interface MingaActivity {
	activity_id: number;
	name: string;
	teacher: string | null;
	location: string | null;
	/** `YYYY-MM-DD` */
	next_date: string;
}

/** A saved auto-signup. The list's order is its priority. */
export interface MingaPick {
	activity_id: number;
	name: string;
	teacher: string | null;
	location: string | null;
	enabled: boolean;
}

export interface MingaRegistration {
	activity_id: number;
	name: string;
	location: string | null;
	locked: boolean;
}

export interface MingaPeriod {
	period_id: number;
	title: string;
	/** `YYYY-MM-DD` */
	date: string;
	/** `HH:MM:SS`, school-local. */
	start_time: string;
	end_time: string;
	registration: MingaRegistration | null;
}

/** The server's cap on saved picks. */
export const MAX_PICKS = 20;

export function getMingaStatus(): Promise<MingaStatus> {
	return apiRequest('/api/v1/minga/status');
}

export function connectMinga(email: string, password: string): Promise<{ connected: boolean }> {
	return apiRequest('/api/v1/minga/connect', { method: 'POST', body: { email, password } });
}

/** Also deletes the picks. */
export function disconnectMinga(): Promise<void> {
	return apiRequest('/api/v1/minga/connection', { method: 'DELETE' });
}

export function getMingaActivities(): Promise<{ activities: MingaActivity[] }> {
	return apiRequest('/api/v1/minga/activities');
}

export function getMingaPicks(): Promise<{ picks: MingaPick[] }> {
	return apiRequest('/api/v1/minga/picks');
}

/** Replaces the whole list. */
export function saveMingaPicks(picks: MingaPick[]): Promise<{ picks: MingaPick[] }> {
	return apiRequest('/api/v1/minga/picks', { method: 'PUT', body: { picks } });
}

export function getMingaUpcoming(): Promise<{ periods: MingaPeriod[] }> {
	return apiRequest('/api/v1/minga/upcoming');
}
