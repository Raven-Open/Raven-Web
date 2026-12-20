import { apiRequest } from './client';

/** `GET /api/v1/minga/status`. */
export interface MingaStatus {
	connected: boolean;
	email: string | null;
	/** Auto-signup is off until the student signs in to Minga again. */
	needs_relogin: boolean;
	/** Off only because Raven wasn't opened for a while: using Raven turns it back on. */
	inactive_off: boolean;
}

/** A class as saved in a default or a pre-registration. */
export interface MingaPick {
	activity_id: number;
	name: string;
	teacher: string | null;
	location: string | null;
	image_url?: string | null;
}

/** How sought after a class is. */
export interface MingaCrowding {
	/** Null when unknown or unlimited. */
	capacity: number | null;
	/** Other students whose default, switched on, has it as first choice. */
	others_default: number;
}

/** A class from Raven's latest list of what can be picked. */
export interface MingaActivity extends MingaPick, MingaCrowding {
	/** `YYYY-MM-DD`; null when it isn't offered on an upcoming date. */
	next_date: string | null;
}

/** What Raven signs the student up for whenever registration opens. */
export interface MingaDefault {
	enabled: boolean;
	/** First choice, then at most two backups. */
	picks: (MingaPick & MingaCrowding)[];
}

export type MingaPreregistrationStatus =
	| 'waiting'
	| 'signed_up'
	| 'used_backup'
	| 'unavailable'
	| 'cap_full'
	| 'already_signed_up';

/** Choices for one date, which come before the default. */
export interface MingaPreregistration {
	/** `YYYY-MM-DD` */
	date: string;
	/** First choice, then at most one backup. */
	picks: MingaPick[];
	status: MingaPreregistrationStatus;
	signed_up_name: string | null;
}

export interface MingaRegistration {
	activity_id: number;
	name: string;
	location: string | null;
	image_url?: string | null;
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
	/** When sign-ups close, `YYYY-MM-DDTHH:MM:SS` school-local; null if Minga sets none. */
	deadline: string | null;
	/** Whether students sign themselves up for this period at all. */
	self_signup: boolean;
	/** Whether it still takes sign-ups. */
	open: boolean;
	registration: MingaRegistration | null;
}

/** A class offered in one period. */
export interface MingaPeriodClass extends MingaPick {
	/** This class on this date. */
	instance_id: number;
	/** Null when unlimited. */
	capacity: number | null;
	registered: number;
	full: boolean;
	/** This student can't sign up for it. */
	restricted: boolean;
}

export function getMingaStatus(): Promise<MingaStatus> {
	return apiRequest('/api/v1/minga/status');
}

export function connectMinga(email: string, password: string): Promise<{ connected: boolean }> {
	return apiRequest('/api/v1/minga/connect', { method: 'POST', body: { email, password } });
}

/** Also deletes the default and the pre-registrations. */
export function disconnectMinga(): Promise<void> {
	return apiRequest('/api/v1/minga/connection', { method: 'DELETE' });
}

export function getMingaActivities(): Promise<{ activities: MingaActivity[] }> {
	return apiRequest('/api/v1/minga/activities');
}

export function getMingaDefault(): Promise<MingaDefault> {
	return apiRequest('/api/v1/minga/default');
}

export function saveMingaDefault(value: { enabled: boolean; picks: MingaPick[] }): Promise<MingaDefault> {
	return apiRequest('/api/v1/minga/default', { method: 'PUT', body: value });
}

/** Today onwards, in date order. */
export function getMingaPreregistrations(): Promise<{ preregistrations: MingaPreregistration[] }> {
	return apiRequest('/api/v1/minga/preregistrations');
}

/** Creates or replaces the choices for a date. */
export function saveMingaPreregistration(date: string, picks: MingaPick[]): Promise<MingaPreregistration> {
	return apiRequest(`/api/v1/minga/preregistrations/${encodeURIComponent(date)}`, {
		method: 'PUT',
		body: { picks }
	});
}

export function deleteMingaPreregistration(date: string): Promise<void> {
	return apiRequest(`/api/v1/minga/preregistrations/${encodeURIComponent(date)}`, { method: 'DELETE' });
}

export function getMingaUpcoming(): Promise<{ periods: MingaPeriod[] }> {
	return apiRequest('/api/v1/minga/upcoming');
}

export function getMingaPeriodClasses(periodId: number): Promise<{ classes: MingaPeriodClass[] }> {
	return apiRequest(`/api/v1/minga/periods/${periodId}/classes`);
}

/** Signs up for a class in a period, or switches to it. */
export function registerMingaClass(periodId: number, instanceId: number): Promise<void> {
	return apiRequest(`/api/v1/minga/periods/${periodId}/registration`, {
		method: 'PUT',
		body: { instance_id: instanceId }
	});
}
